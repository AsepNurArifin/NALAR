"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangleIcon,
  ArrowLeftIcon,
  CheckCircle2Icon,
  CircleIcon,
  CircleXIcon,
  KeyRoundIcon,
  LoaderCircleIcon,
  PlayIcon,
  RefreshCwIcon,
  StethoscopeIcon,
  TerminalIcon,
} from "lucide-react";

import { CopyButton } from "@/components/nalar/copy-button";
import { Wordmark } from "@/components/brand/logo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DEFAULT_HELPER_URL,
  HelperError,
  discoverHelper,
  getHelperStatus,
  normalizeHelperUrl,
  probeHelper,
} from "@/lib/helper";
import {
  OpenCodeClient,
  OpenCodeError,
  basicAuthHeader,
  normalizeOpenCodeUrl,
} from "@/lib/opencode/client";
import { describeSessionError } from "@/lib/opencode/errors";
import { freeModels, selectFreeModel, type SelectedModel } from "@/lib/opencode/models";
import type { HelperHealth, HelperStatus, TextPart } from "@/lib/opencode/types";
import { loadConnection } from "@/lib/storage";
import { cn } from "@/lib/utils";

type CheckStatus = "pending" | "running" | "pass" | "warn" | "fail" | "skip";
type CheckGroup = "browser" | "helper" | "opencode" | "model" | "prompt";

interface CheckResult {
  id: string;
  group: CheckGroup;
  label: string;
  status: CheckStatus;
  detail?: string;
  hint?: string;
  ms?: number;
}

interface CheckDefinition {
  id: string;
  group: CheckGroup;
  label: string;
  initial?: CheckStatus;
  initialDetail?: string;
}

const CHECK_DEFINITIONS: CheckDefinition[] = [
  { id: "browser-env", group: "browser", label: "Browser & konteks aman" },
  { id: "lna", group: "browser", label: "Izin Local Network Access" },
  { id: "helper-health", group: "helper", label: "Helper menjawab di laptop" },
  { id: "helper-auth", group: "helper", label: "Password & CORS helper" },
  { id: "opencode-url", group: "opencode", label: "Alamat OpenCode" },
  { id: "opencode-auth", group: "opencode", label: "Tanpa password harus ditolak" },
  { id: "opencode-health", group: "opencode", label: "Kesehatan OpenCode" },
  { id: "opencode-agents", group: "opencode", label: "Empat mode Nalar terdaftar" },
  { id: "opencode-stream", group: "opencode", label: "Stream peristiwa (/event)" },
  { id: "opencode-providers", group: "model", label: "Model gratis tersedia" },
  {
    id: "prompt-test",
    group: "prompt",
    label: "Satu prompt ke model gratis",
    initial: "skip",
    initialDetail: "Tekan “Uji satu prompt” untuk mengirim pertanyaan percobaan ke model gratis.",
  },
];

const GROUP_META: Record<CheckGroup, { title: string; description: string }> = {
  browser: {
    title: "Browser & izin",
    description: "Memastikan halaman berjalan di konteks yang aman dan browser mendukung akses ke laptop.",
  },
  helper: {
    title: "Helper",
    description: "Helper adalah jembatan kecil di laptop yang menyalakan OpenCode dan menerima lampiran.",
  },
  opencode: {
    title: "OpenCode 1.19.6",
    description: "Koneksi langsung dari browser ke OpenCode di 127.0.0.1 dengan password dasar.",
  },
  model: {
    title: "Model gratis",
    description: "Nalar hanya memilih model gratis dari penyedia bawaan OpenCode.",
  },
  prompt: {
    title: "Uji satu prompt",
    description: "Membuat percakapan percobaan, mengirim satu pertanyaan, lalu menghapusnya kembali.",
  },
};

const TEST_PROMPT = "Jawab sangat singkat dalam bahasa Indonesia: apa itu fotosintesis?";
const NALAR_MODES = ["chat-umum", "tanya-dokumen", "olah-data", "buat-web"];

function initialChecks(): CheckResult[] {
  return CHECK_DEFINITIONS.map((definition) => ({
    id: definition.id,
    group: definition.group,
    label: definition.label,
    status: definition.initial ?? "pending",
    detail: definition.initialDetail,
  }));
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function timedFetch(url: string, init: RequestInit, timeoutMs = 8000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal, cache: "no-store" });
  } finally {
    clearTimeout(timer);
  }
}

function describeBrowser(userAgent: string): string {
  let name = "Browser tidak dikenal";
  const edge = userAgent.match(/Edg\/([\d.]+)/);
  const chrome = userAgent.match(/Chrome\/([\d.]+)/);
  const firefox = userAgent.match(/Firefox\/([\d.]+)/);
  const safari = userAgent.match(/Version\/([\d.]+).*Safari/);
  if (edge) name = `Microsoft Edge ${edge[1].split(".")[0]}`;
  else if (chrome) name = `Google Chrome ${chrome[1].split(".")[0]}`;
  else if (firefox) name = `Mozilla Firefox ${firefox[1].split(".")[0]}`;
  else if (safari) name = `Safari ${safari[1].split(".")[0]}`;
  const os = /Windows NT 10\.0/.test(userAgent)
    ? "Windows 10/11"
    : /Windows/.test(userAgent)
      ? "Windows"
      : /Mac OS X/.test(userAgent)
        ? "macOS"
        : /Android/.test(userAgent)
          ? "Android"
          : /Linux/.test(userAgent)
            ? "Linux"
            : "";
  return os ? `${name} · ${os}` : name;
}

function isAbort(cause: unknown): boolean {
  return cause instanceof DOMException && cause.name === "AbortError";
}

function StatusIcon({ status }: { status: CheckStatus }) {
  switch (status) {
    case "pass":
      return <CheckCircle2Icon className="size-[18px] text-nalar" />;
    case "fail":
      return <CircleXIcon className="size-[18px] text-danger" />;
    case "warn":
      return <AlertTriangleIcon className="size-[18px] text-amber" />;
    case "running":
      return <LoaderCircleIcon className="size-[18px] animate-spin text-nalar" />;
    case "skip":
      return <CircleIcon className="size-[18px] text-line-strong" />;
    default:
      return <CircleIcon className="size-[18px] text-line-strong/70" />;
  }
}

function StatusBadge({ status }: { status: CheckStatus }) {
  switch (status) {
    case "pass":
      return <Badge variant="default">Lolos</Badge>;
    case "fail":
      return <Badge variant="danger">Gagal</Badge>;
    case "warn":
      return <Badge variant="amber">Perhatian</Badge>;
    case "running":
      return <Badge variant="secondary">Memeriksa…</Badge>;
    case "skip":
      return <Badge variant="outline">Belum diuji</Badge>;
    default:
      return <Badge variant="outline">Menunggu</Badge>;
  }
}

function CheckRow({ check }: { check: CheckResult }) {
  return (
    <li className="flex items-start gap-3 px-4 py-3.5 sm:px-5">
      <span className="mt-0.5 shrink-0">
        <StatusIcon status={check.status} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <p className="text-[13.5px] font-semibold text-ink">{check.label}</p>
          <StatusBadge status={check.status} />
          {typeof check.ms === "number" && check.status !== "skip" ? (
            <span className="font-mono text-[10.5px] text-ink-muted">{check.ms} ms</span>
          ) : null}
        </div>
        {check.detail ? (
          <p className="mt-1 text-[12.5px] leading-relaxed break-words whitespace-pre-wrap text-ink-soft">
            {check.detail}
          </p>
        ) : null}
        {check.hint ? (
          <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber/25 bg-amber-soft/45 px-2.5 py-2 text-[12px] leading-relaxed text-ink-soft">
            <TerminalIcon className="mt-0.5 size-3.5 shrink-0 text-amber" />
            <span className="min-w-0 break-words whitespace-pre-wrap">{check.hint}</span>
          </div>
        ) : null}
      </div>
    </li>
  );
}

export default function Stage0Page() {
  const [password, setPassword] = React.useState("");
  const [helperUrl, setHelperUrl] = React.useState(DEFAULT_HELPER_URL);
  const [opencodeUrl, setOpencodeUrl] = React.useState("");
  const [checks, setChecks] = React.useState<CheckResult[]>(() => initialChecks());
  const [running, setRunning] = React.useState(false);
  const [promptBusy, setPromptBusy] = React.useState(false);
  const [promptReply, setPromptReply] = React.useState<string | null>(null);
  const [promptModel, setPromptModel] = React.useState<string | null>(null);
  const [elapsed, setElapsed] = React.useState<number | null>(null);
  const [origin, setOrigin] = React.useState("");

  const runTokenRef = React.useRef(0);
  const promptTokenRef = React.useRef(0);
  const bootedRef = React.useRef(false);
  const resolvedBaseRef = React.useRef<string | null>(null);
  const helperStatusRef = React.useRef<HelperStatus | null>(null);

  const runChecks = React.useCallback(
    async (input: { password: string; helperUrl: string; opencodeUrl: string }) => {
      const token = ++runTokenRef.current;
      const runId = token;
      const cleanPassword = input.password.trim();
      const pageOrigin = window.location.origin;
      const startedAll = performance.now();
      let current = initialChecks();

      setRunning(true);
      setChecks(current);
      setElapsed(null);
      setPromptReply(null);
      resolvedBaseRef.current = null;
      helperStatusRef.current = null;

      const active = () => runTokenRef.current === runId;
      const update = (id: string, patch: Partial<CheckResult>) => {
        current = current.map((item) => (item.id === id ? { ...item, ...patch } : item));
        if (active()) setChecks(current);
      };

      // --- Browser ---
      const tBrowser = performance.now();
      update("browser-env", {
        status: window.isSecureContext ? "pass" : "warn",
        ms: Math.round(performance.now() - tBrowser),
        detail: `${describeBrowser(navigator.userAgent)} · origin ${pageOrigin}`,
        hint: window.isSecureContext
          ? undefined
          : "Halaman tidak berjalan di HTTPS/localhost. Browser bisa memblokir akses ke laptop.",
      });

      update("lna", { status: "running" });
      const tLna = performance.now();
      try {
        const permissions = navigator.permissions as unknown as
          | { query?: (descriptor: { name: string }) => Promise<{ state: string }> }
          | undefined;
        if (permissions?.query) {
          const result = await permissions.query({ name: "local-network-access" });
          const ok = result.state !== "denied";
          update("lna", {
            status: ok ? "pass" : "warn",
            ms: Math.round(performance.now() - tLna),
            detail: `Status izin local-network-access: ${result.state}.`,
            hint: ok
              ? undefined
              : "Izin Local Network Access ditolak untuk situs ini. Buka ikon di kiri bilah alamat, atur “Local network access” menjadi Izinkan, lalu muat ulang halaman.",
          });
        } else {
          update("lna", {
            status: "warn",
            ms: Math.round(performance.now() - tLna),
            detail:
              "Browser ini tidak menyediakan pemeriksaan izin Local Network Access lewat JavaScript.",
            hint: "Gunakan Chrome atau Edge terbaru. Jika browser meminta izin akses jaringan lokal, pilih Izinkan.",
          });
        }
      } catch {
        update("lna", {
          status: "pass",
          ms: Math.round(performance.now() - tLna),
          detail:
            "Tidak bisa dibaca langsung dari halaman; Chrome/Edge akan meminta izin saat koneksi pertama ke laptop.",
        });
      }
      if (!active()) return;

      // --- Helper ---
      update("helper-health", { status: "running" });
      const tHelper = performance.now();
      let helperOrigin: string | null = null;
      let helperHealth: HelperHealth | null = null;
      try {
        let candidate: string | null = null;
        try {
          candidate = normalizeHelperUrl(input.helperUrl || DEFAULT_HELPER_URL);
        } catch {
          candidate = null;
        }
        let found = candidate ? await probeHelper(candidate) : null;
        let foundUrl = candidate;
        if (!found) {
          const discovered = await discoverHelper();
          if (discovered) {
            found = discovered.health;
            foundUrl = discovered.url;
          }
        }
        if (!active()) return;
        if (found && foundUrl) {
          helperOrigin = foundUrl;
          helperHealth = found;
          if (foundUrl !== input.helperUrl) setHelperUrl(foundUrl);
          update("helper-health", {
            status: "pass",
            ms: Math.round(performance.now() - tHelper),
            detail: `Helper v${found.version} menjawab di ${foundUrl} (tanpa password, sesuai rancangan).`,
          });
        } else {
          update("helper-health", {
            status: "fail",
            ms: Math.round(performance.now() - tHelper),
            detail: "Helper tidak ditemukan di laptop ini.",
            hint:
              "Klik dua kali mulai.bat di folder Nalar, tunggu sampai jendela helper menampilkan “Nalar siap”, lalu jalankan ulang pemeriksaan. Jika helper berjalan di port lain, tulis alamatnya di kolom Alamat helper.",
          });
        }
      } catch (cause) {
        update("helper-health", {
          status: "fail",
          ms: Math.round(performance.now() - tHelper),
          detail: cause instanceof Error ? cause.message : "Gagal menghubungi helper.",
        });
      }
      if (!active()) return;

      // --- Helper auth & CORS ---
      if (!helperOrigin) {
        update("helper-auth", { status: "skip", detail: "Helper tidak ditemukan." });
      } else if (!cleanPassword) {
        update("helper-auth", {
          status: "fail",
          detail: "Password belum diisi, jadi status helper tidak bisa diperiksa.",
          hint: "Masukkan password Nalar (sama dengan password OpenCode), lalu tekan “Jalankan semua pemeriksaan”.",
        });
      } else {
        update("helper-auth", { status: "running" });
        const tAuth = performance.now();
        try {
          const status = await getHelperStatus(helperOrigin, cleanPassword);
          if (!active()) return;
          helperStatusRef.current = status;
          update("helper-auth", {
            status: "pass",
            ms: Math.round(performance.now() - tAuth),
            detail: `Password diterima dan origin ${pageOrigin} diizinkan helper.\nFolder kerja: ${status.workspace}\nOpenCode: ${status.opencode.running ? `berjalan di ${status.opencode.url}` : "belum siap"} · Python: ${status.python.available ? (status.python.version ?? "tersedia") : "belum terpasang"}.`,
            hint: status.python.available
              ? undefined
              : "Jalankan nalar-helper setup agar Python portabel (pandas, openpyxl) terpasang untuk mode Olah Data.",
          });
        } catch (cause) {
          if (!active()) return;
          const ms = Math.round(performance.now() - tAuth);
          if (cause instanceof HelperError && cause.kind === "unauthorized") {
            update("helper-auth", {
              status: "fail",
              ms,
              detail: "Helper menolak password ini (HTTP 401).",
              hint: "Gunakan password yang sama dengan saat nalar-helper setup. Lupa password? Jalankan nalar-helper doctor di Command Prompt.",
            });
          } else if (cause instanceof HelperError && cause.kind === "offline") {
            update("helper-auth", {
              status: "fail",
              ms,
              detail:
                "Helper menjawab /health, tetapi /status gagal dihubungi dari halaman ini. Biasanya karena origin situs ini belum diizinkan helper (CORS) atau izin Local Network Access ditolak.",
              hint: `Jalankan di Command Prompt laptop:\nnalar-helper allow ${pageOrigin}\nLalu tutup jendela helper dan klik dua kali mulai.bat. Di Chrome/Edge, izinkan juga “Local network access” lewat ikon di kiri bilah alamat.`,
            });
          } else {
            update("helper-auth", {
              status: "fail",
              ms,
              detail: cause instanceof Error ? cause.message : "Gagal membaca status helper.",
            });
          }
        }
      }
      if (!active()) return;

      // --- OpenCode URL ---
      const status = helperStatusRef.current;
      let base: string | null = null;
      let source = "";
      if (status?.opencode.url) {
        base = status.opencode.url;
        source = "dari helper";
      } else if (input.opencodeUrl.trim()) {
        try {
          base = normalizeOpenCodeUrl(input.opencodeUrl);
          source = "diisi manual (langsung tanpa helper)";
        } catch (cause) {
          update("opencode-url", {
            status: "fail",
            detail: cause instanceof Error ? cause.message : "Alamat OpenCode tidak valid.",
            hint: "Contoh alamat yang benar: http://127.0.0.1:4610",
          });
        }
      }
      resolvedBaseRef.current = base;

      if (!base && current.find((item) => item.id === "opencode-url")?.status !== "fail") {
        update("opencode-url", {
          status: "fail",
          detail: "Alamat OpenCode belum diketahui.",
          hint: "Jalankan helper (mulai.bat) atau isi kolom “Atau langsung ke OpenCode” dengan alamat dari jendela OpenCode.",
        });
      } else if (base) {
        update("opencode-url", { status: "pass", detail: `${base} (${source})` });
      }

      const skipOpenCode = (reason: string, hint?: string) => {
        for (const id of [
          "opencode-auth",
          "opencode-health",
          "opencode-agents",
          "opencode-stream",
          "opencode-providers",
        ]) {
          update(id, { status: "skip", detail: reason, hint });
        }
      };

      if (!base) {
        skipOpenCode("Dilewati karena alamat OpenCode belum tersedia.");
        if (active()) {
          setRunning(false);
          setElapsed(Math.round(performance.now() - startedAll));
        }
        return;
      }

      const baseUrl = base;
      const networkHint = `Kemungkinan CORS atau izin jaringan lokal:\n1) Jalankan: nalar-helper allow ${pageOrigin}\n2) Mulai ulang helper (tutup jendela helper, klik dua kali mulai.bat).\n3) Di Chrome/Edge, buka ikon di kiri bilah alamat → “Local network access” → Izinkan, lalu muat ulang.\n4) Pastikan helper/OpenCode masih berjalan di ${baseUrl}.`;

      // --- Tanpa password harus 401 ---
      update("opencode-auth", { status: "running" });
      let t0 = performance.now();
      try {
        const response = await timedFetch(`${baseUrl}/global/health`, { method: "GET" }, 8000);
        if (!active()) return;
        if (response.status === 401 || response.status === 403) {
          update("opencode-auth", {
            status: "pass",
            ms: Math.round(performance.now() - t0),
            detail: `Permintaan tanpa password ditolak (HTTP ${response.status}) dan tetap bisa dibaca browser — artinya CORS dari ${pageOrigin} diterima OpenCode.`,
          });
        } else if (response.ok) {
          update("opencode-auth", {
            status: "warn",
            ms: Math.round(performance.now() - t0),
            detail: "OpenCode menjawab tanpa password (HTTP 200).",
            hint: "OpenCode seharusnya selalu berpassword. Mulai ulang lewat helper agar OPENCODE_SERVER_PASSWORD diterapkan, dan pastikan hanya mendengarkan di 127.0.0.1.",
          });
        } else {
          update("opencode-auth", {
            status: "warn",
            ms: Math.round(performance.now() - t0),
            detail: `OpenCode membalas HTTP ${response.status} untuk permintaan tanpa password.`,
          });
        }
      } catch (cause) {
        if (!active()) return;
        update("opencode-auth", {
          status: "fail",
          ms: Math.round(performance.now() - t0),
          detail: isAbort(cause)
            ? "Waktu habis saat menghubungi OpenCode."
            : "Permintaan dari browser gagal sebelum mendapat jawaban (diblokir CORS, izin jaringan lokal, atau OpenCode tidak berjalan).",
          hint: networkHint,
        });
        skipOpenCode("Dilewati karena koneksi dasar ke OpenCode gagal.");
        if (active()) {
          setRunning(false);
          setElapsed(Math.round(performance.now() - startedAll));
        }
        return;
      }

      if (!cleanPassword) {
        skipOpenCode(
          "Password belum diisi.",
          "Masukkan password Nalar lalu jalankan ulang pemeriksaan.",
        );
        if (active()) {
          setRunning(false);
          setElapsed(Math.round(performance.now() - startedAll));
        }
        return;
      }

      // --- Kesehatan OpenCode dengan password ---
      update("opencode-health", { status: "running" });
      t0 = performance.now();
      let opencodeOk = false;
      try {
        const response = await timedFetch(
          `${baseUrl}/global/health`,
          { method: "GET", headers: { Authorization: basicAuthHeader("opencode", cleanPassword) } },
          8000,
        );
        if (!active()) return;
        if (response.ok) {
          const data = (await response.json()) as { healthy?: boolean; version?: string };
          const version = data.version ?? "tidak diketahui";
          const supported = version === "1.19.6";
          opencodeOk = true;
          update("opencode-health", {
            status: supported ? "pass" : "warn",
            ms: Math.round(performance.now() - t0),
            detail: `OpenCode ${version} sehat (healthy: ${String(data.healthy)}).`,
            hint: supported
              ? undefined
              : "Nalar diuji dan dikunci untuk OpenCode 1.19.6. Versi lain mungkin memiliki API yang berbeda.",
          });
        } else if (response.status === 401 || response.status === 403) {
          update("opencode-health", {
            status: "fail",
            ms: Math.round(performance.now() - t0),
            detail: `OpenCode menolak password ini (HTTP ${response.status}).`,
            hint: "Password helper dan OpenCode harus sama. Tutup helper, jalankan nalar-helper doctor, lalu mulai ulang helper.",
          });
        } else {
          update("opencode-health", {
            status: "fail",
            ms: Math.round(performance.now() - t0),
            detail: `OpenCode membalas HTTP ${response.status}.`,
          });
        }
      } catch (cause) {
        if (!active()) return;
        update("opencode-health", {
          status: "fail",
          ms: Math.round(performance.now() - t0),
          detail: isAbort(cause)
            ? "Waktu habis saat memeriksa kesehatan OpenCode."
            : cause instanceof Error
              ? cause.message
              : "Gagal memeriksa kesehatan OpenCode.",
          hint: networkHint,
        });
      }

      if (!opencodeOk) {
        skipOpenCode("Dilewati karena OpenCode belum bisa dihubungi dengan password.");
        if (active()) {
          setRunning(false);
          setElapsed(Math.round(performance.now() - startedAll));
        }
        return;
      }

      const client = new OpenCodeClient(baseUrl, cleanPassword);

      // --- Agen / mode ---
      update("opencode-agents", { status: "running" });
      t0 = performance.now();
      try {
        const agents = await client.agents();
        if (!active()) return;
        const names = new Set(agents.map((agent) => agent.name));
        const present = NALAR_MODES.filter((name) => names.has(name));
        const missing = NALAR_MODES.filter((name) => !names.has(name));
        if (missing.length === 0) {
          update("opencode-agents", {
            status: "pass",
            ms: Math.round(performance.now() - t0),
            detail: `Mode terdaftar: ${present.join(", ")}.`,
          });
        } else {
          update("opencode-agents", {
            status: "warn",
            ms: Math.round(performance.now() - t0),
            detail: `Terdaftar ${present.length} dari 4 mode (${present.join(", ") || "tidak ada"}). Belum ada: ${missing.join(", ")}.`,
            hint: "Jalankan nalar-helper start (atau setup ulang) agar konfigurasi mode Nalar ditulis ke folder kerja OpenCode. Tanpa mode khusus, Nalar memakai agen build bawaan.",
          });
        }
      } catch (cause) {
        if (!active()) return;
        update("opencode-agents", {
          status: "fail",
          ms: Math.round(performance.now() - t0),
          detail: cause instanceof OpenCodeError ? cause.message : "Daftar agen tidak bisa dibaca.",
        });
      }

      // --- Stream event ---
      update("opencode-stream", { status: "running" });
      t0 = performance.now();
      let gotEvent = false;
      let firstEvent = "";
      let streamError: unknown = null;
      await new Promise<void>((resolve) => {
        const controller = new AbortController();
        let settled = false;
        const settle = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          controller.abort();
          resolve();
        };
        const timer = setTimeout(settle, 6000);
        client
          .streamEvents(
            (event) => {
              if (!gotEvent) {
                gotEvent = true;
                firstEvent = event.type;
                settle();
              }
            },
            controller.signal,
          )
          .catch((cause) => {
            streamError = cause;
            settle();
          });
      });
      if (!active()) return;
      const streamMs = Math.round(performance.now() - t0);
      if (gotEvent) {
        update("opencode-stream", {
          status: "pass",
          ms: streamMs,
          detail: `Stream terbuka dan event pertama “${firstEvent}” diterima.`,
        });
      } else {
        update("opencode-stream", {
          status: "fail",
          ms: streamMs,
          detail:
            streamError instanceof Error
              ? streamError.message
              : "Tidak ada event yang diterima dalam 6 detik.",
          hint: networkHint,
        });
      }

      // --- Model gratis ---
      update("opencode-providers", { status: "running" });
      t0 = performance.now();
      try {
        const providers = await client.providers();
        if (!active()) return;
        const picked = selectFreeModel(providers);
        const totalFree = freeModels(providers).length;
        if (picked) {
          update("opencode-providers", {
            status: "pass",
            ms: Math.round(performance.now() - t0),
            detail: `Model terpilih: ${picked.name} (${picked.providerID}/${picked.modelID}). ${totalFree} model gratis tersedia; model berbayar tidak dipakai.`,
          });
        } else {
          update("opencode-providers", {
            status: "fail",
            ms: Math.round(performance.now() - t0),
            detail: "Tidak ada model gratis yang bisa dipakai.",
            hint: "Jalankan nalar-helper login di Command Prompt, ikuti proses login di browser, lalu jalankan ulang pemeriksaan.",
          });
        }
      } catch (cause) {
        if (!active()) return;
        update("opencode-providers", {
          status: "fail",
          ms: Math.round(performance.now() - t0),
          detail: cause instanceof Error ? cause.message : "Daftar model tidak bisa dibaca.",
        });
      }

      if (active()) {
        setRunning(false);
        setElapsed(Math.round(performance.now() - startedAll));
      }
    },
    [],
  );

  React.useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    setOrigin(window.location.origin);
    const stored = loadConnection();
    const initialPassword = stored?.password ?? "";
    const initialHelper = stored?.helperUrl ?? DEFAULT_HELPER_URL;
    const initialOpencode = stored?.helperUrl ? "" : (stored?.opencodeUrl ?? "");
    setPassword(initialPassword);
    setHelperUrl(initialHelper);
    setOpencodeUrl(initialOpencode);
    void runChecks({
      password: initialPassword,
      helperUrl: initialHelper,
      opencodeUrl: initialOpencode,
    });
  }, [runChecks]);

  const runPromptTest = async () => {
    if (promptBusy) return;
    const token = ++promptTokenRef.current;
    const cleanPassword = password.trim();
    const pageOrigin = window.location.origin;
    setPromptBusy(true);
    setPromptReply(null);
    setPromptModel(null);

    const update = (patch: Partial<CheckResult>) => {
      setChecks((current) =>
        current.map((item) => (item.id === "prompt-test" ? { ...item, ...patch } : item)),
      );
    };

    update({
      status: "running",
      detail: "Menyiapkan percakapan percobaan…",
      hint: undefined,
      ms: undefined,
    });

    let testClient: OpenCodeClient | null = null;
    let sessionId: string | null = null;

    try {
      if (!cleanPassword) throw new Error("Password belum diisi.");
      let base = resolvedBaseRef.current;
      if (!base) {
        try {
          const status = await getHelperStatus(helperUrl, cleanPassword);
          base = status.opencode.url;
        } catch {
          base = null;
        }
      }
      if (!base && opencodeUrl.trim()) base = normalizeOpenCodeUrl(opencodeUrl);
      if (!base) {
        throw new Error(
          "Alamat OpenCode belum diketahui. Jalankan pemeriksaan koneksi terlebih dahulu.",
        );
      }

      testClient = new OpenCodeClient(base, cleanPassword);
      const providers = await testClient.providers();
      const picked: SelectedModel | null = selectFreeModel(providers);
      if (!picked) {
        throw new Error(
          "Tidak ada model gratis yang aktif. Jalankan nalar-helper login, lalu coba lagi.",
        );
      }
      setPromptModel(picked.name);

      const agents = await testClient.agents().catch(() => []);
      const names = new Set(agents.map((agent) => agent.name));
      const agent = names.has("chat-umum")
        ? "chat-umum"
        : names.has("build")
          ? "build"
          : undefined;

      const session = await testClient.createSession({ title: "Uji Nalar Stage 0" });
      sessionId = session.id;

      const started = performance.now();
      await testClient.promptAsync(session.id, {
        model: { providerID: picked.providerID, modelID: picked.modelID },
        agent,
        parts: [{ type: "text", text: TEST_PROMPT }],
      });

      let reply = "";
      let failure: string | null = null;
      let completed = false;

      for (let attempt = 0; attempt < 50; attempt += 1) {
        await sleep(1500);
        if (promptTokenRef.current !== token) return;
        const messages = await testClient.messages(session.id);
        const assistant = [...messages]
          .reverse()
          .find((message) => message.info.role === "assistant");
        if (!assistant || assistant.info.role !== "assistant") continue;
        if (assistant.info.error) {
          failure = describeSessionError(assistant.info.error) ?? "Model mengembalikan kesalahan.";
          break;
        }
        const text = assistant.parts
          .filter((part): part is TextPart => part.type === "text" && !part.synthetic)
          .map((part) => part.text ?? "")
          .join("")
          .trim();
        if (assistant.info.time.completed) {
          reply = text;
          completed = true;
          break;
        }
      }

      if (promptTokenRef.current !== token) return;

      if (failure) {
        update({
          status: "fail",
          detail: failure,
          hint: "Jalankan nalar-helper login bila model meminta aktivasi, lalu coba lagi.",
          ms: Math.round(performance.now() - started),
        });
      } else if (completed && reply) {
        update({
          status: "pass",
          detail: `Model ${picked.name} menjawab dalam ${(Math.round(performance.now() - started) / 1000).toFixed(1)} detik.`,
          ms: Math.round(performance.now() - started),
        });
        setPromptReply(reply);
      } else if (completed) {
        update({
          status: "warn",
          detail: "Balasan selesai tetapi tidak berisi teks.",
          ms: Math.round(performance.now() - started),
        });
      } else {
        update({
          status: "fail",
          detail: "Tidak ada balasan lengkap dalam 75 detik.",
          hint: `Periksa koneksi internet laptop dan pastikan ${pageOrigin} diizinkan helper (nalar-helper allow ${pageOrigin}).`,
        });
      }
    } catch (cause) {
      if (promptTokenRef.current !== token) return;
      update({
        status: "fail",
        detail: cause instanceof Error ? cause.message : "Uji prompt gagal.",
        hint:
          cause instanceof OpenCodeError && cause.kind === "network"
            ? `Periksa CORS dan izin jaringan lokal untuk ${pageOrigin}.`
            : undefined,
      });
    } finally {
      if (sessionId && testClient) {
        void testClient.deleteSession(sessionId).catch(() => undefined);
      }
      if (promptTokenRef.current === token) setPromptBusy(false);
    }
  };

  const counts = React.useMemo(() => {
    let pass = 0;
    let warn = 0;
    let fail = 0;
    for (const check of checks) {
      if (check.status === "pass") pass += 1;
      else if (check.status === "warn") warn += 1;
      else if (check.status === "fail") fail += 1;
    }
    return { pass, warn, fail };
  }, [checks]);

  const overall = running
    ? { label: "Memeriksa…", variant: "secondary" as const, text: "Sedang memeriksa koneksi ke laptopmu." }
    : counts.fail > 0
      ? {
          label: "Perlu diperbaiki",
          variant: "danger" as const,
          text: "Ada pemeriksaan yang gagal. Ikuti petunjuk di bawah, lalu jalankan ulang.",
        }
      : checks.some((check) => check.id === "prompt-test" && check.status === "pass")
        ? { label: "Siap dipakai", variant: "default" as const, text: "Koneksi dan model gratis bekerja dari browser ini." }
        : { label: "Koneksi dasar siap", variant: "default" as const, text: "Koneksi bekerja. Tekan “Uji satu prompt” untuk memastikan model gratis menjawab." };

  const allowCommand = `nalar-helper allow ${origin || "https://alamat-nalar.vercel.app"}`;

  const report = React.useMemo(
    () =>
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          origin,
          browser: typeof navigator !== "undefined" ? navigator.userAgent : "",
          helperUrl,
          opencodeUrl: resolvedBaseRef.current,
          elapsedMs: elapsed,
          checks,
          promptModel,
          promptReply,
        },
        null,
        2,
      ),
    [origin, helperUrl, elapsed, checks, promptModel, promptReply],
  );

  return (
    <main className="paper-grain min-h-dvh bg-paper">
      <div className="mx-auto w-full max-w-4xl px-5 py-7 sm:px-8 sm:py-10">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Link href="/" aria-label="Kembali ke Nalar">
            <Wordmark showTagline />
          </Link>
          <Button asChild variant="ghost" size="sm">
            <Link href="/">
              <ArrowLeftIcon className="size-3.5" />
              Buka Nalar
            </Link>
          </Button>
        </header>

        <section className="mt-9 animate-fade-up">
          <p className="label-caps flex items-center gap-2 text-amber">
            <StethoscopeIcon className="size-3.5" />
            Tahap 0 · Diagnosis
          </p>
          <h1 className="serif-display mt-3 max-w-[16ch] text-[2.4rem] text-ink sm:text-[3.2rem]">
            Uji koneksi dari browser ke laptopmu.
          </h1>
          <p className="mt-4 max-w-2xl text-[14.5px] leading-relaxed text-ink-soft">
            Halaman ini memeriksa apakah browser ini bisa menghubungi helper dan OpenCode 1.19.6
            di laptop, lalu mencoba satu prompt ke model gratis. Semua pemeriksaan berjalan di
            browser kamu; tidak ada data yang dikirim ke Vercel.
          </p>
        </section>

        {/* Form */}
        <section
          className="animate-fade-up mt-7 rounded-3xl border border-line bg-paper-raised p-5 shadow-[0_24px_60px_-45px_rgba(20,32,26,0.5)] sm:p-6"
          style={{ animationDelay: "60ms" }}
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="stage0-password">Password Nalar</Label>
              <div className="relative">
                <KeyRoundIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted" />
                <Input
                  id="stage0-password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Password yang sama untuk helper dan OpenCode"
                  autoComplete="current-password"
                  className="h-10 pl-9 font-mono text-[13px]"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="stage0-helper">Alamat helper</Label>
              <Input
                id="stage0-helper"
                value={helperUrl}
                onChange={(event) => setHelperUrl(event.target.value)}
                placeholder={DEFAULT_HELPER_URL}
                spellCheck={false}
                className="h-10 font-mono text-[12px]"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="stage0-opencode">Atau langsung ke OpenCode (opsional)</Label>
              <Input
                id="stage0-opencode"
                value={opencodeUrl}
                onChange={(event) => setOpencodeUrl(event.target.value)}
                placeholder="http://127.0.0.1:4610"
                spellCheck={false}
                className="h-10 font-mono text-[12px]"
              />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <Button
              type="button"
              onClick={() => void runChecks({ password, helperUrl, opencodeUrl })}
              disabled={running}
            >
              {running ? (
                <LoaderCircleIcon className="size-4 animate-spin" />
              ) : (
                <RefreshCwIcon className="size-4" />
              )}
              {running ? "Memeriksa…" : "Jalankan semua pemeriksaan"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => void runPromptTest()}
              disabled={promptBusy || running}
            >
              {promptBusy ? (
                <LoaderCircleIcon className="size-4 animate-spin" />
              ) : (
                <PlayIcon className="size-4" />
              )}
              {promptBusy ? "Menguji prompt…" : "Uji satu prompt"}
            </Button>
            <CopyButton value={report} label="Salin laporan" size="sm" className="ml-auto" />
          </div>

          {origin ? (
            <p className="mt-3 text-[11.5px] leading-relaxed text-ink-muted">
              Origin halaman ini:{" "}
              <span className="font-mono text-[11px] text-ink-soft">{origin}</span>. Kalau helper
              menolak origin ini, jalankan{" "}
              <code className="rounded bg-paper-sunk px-1 font-mono text-[10.5px] text-ink-soft">
                {allowCommand}
              </code>{" "}
              di Command Prompt laptop lalu mulai ulang helper.
            </p>
          ) : null}
        </section>

        {/* Ringkasan */}
        <section
          className="animate-fade-up mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-paper-raised/70 px-4 py-3"
          style={{ animationDelay: "100ms" }}
          aria-live="polite"
        >
          <Badge variant={overall.variant}>{overall.label}</Badge>
          <span className="min-w-0 flex-1 text-[13px] text-ink-soft">{overall.text}</span>
          <span className="flex items-center gap-3 text-[12px] text-ink-muted">
            <span className="inline-flex items-center gap-1">
              <CheckCircle2Icon className="size-3.5 text-nalar" />
              {counts.pass} lolos
            </span>
            <span className="inline-flex items-center gap-1">
              <AlertTriangleIcon className="size-3.5 text-amber" />
              {counts.warn} perhatian
            </span>
            <span className="inline-flex items-center gap-1">
              <CircleXIcon className="size-3.5 text-danger" />
              {counts.fail} gagal
            </span>
            {elapsed !== null ? (
              <span className="font-mono text-[10.5px]">{(elapsed / 1000).toFixed(1)} dtk</span>
            ) : null}
          </span>
        </section>

        {/* Hasil per kelompok */}
        <div className="mt-6 space-y-5">
          {(Object.keys(GROUP_META) as CheckGroup[]).map((group) => {
            const meta = GROUP_META[group];
            const items = checks.filter((check) => check.group === group);
            return (
              <section
                key={group}
                className="overflow-hidden rounded-2xl border border-line bg-paper-raised"
              >
                <header className="border-b border-line bg-paper/60 px-4 py-3 sm:px-5">
                  <h2 className="font-serif text-[19px] leading-tight font-medium text-ink">
                    {meta.title}
                  </h2>
                  <p className="mt-0.5 text-[12px] leading-relaxed text-ink-muted">
                    {meta.description}
                  </p>
                </header>
                <ul className="divide-y divide-line/70">
                  {items.map((check) => (
                    <CheckRow key={check.id} check={check} />
                  ))}
                </ul>
                {group === "prompt" && promptReply ? (
                  <div className="border-t border-line bg-paper/50 px-4 py-3.5 sm:px-5">
                    <p className="label-caps text-ink-muted">
                      Balasan model{promptModel ? ` · ${promptModel}` : ""}
                    </p>
                    <p className="mt-1.5 rounded-xl border border-line bg-paper-raised px-3.5 py-3 text-[13.5px] leading-relaxed whitespace-pre-wrap text-ink-soft">
                      {promptReply}
                    </p>
                  </div>
                ) : null}
              </section>
            );
          })}
        </div>

        <footer
          className={cn(
            "mt-8 rounded-2xl border border-line/80 bg-paper-raised/50 px-4 py-3.5",
          )}
        >
          <p className="text-[12px] leading-relaxed text-ink-muted">
            Halaman ini untuk Tahap 0: memastikan koneksi dan satu prompt menembus di Chrome dan
            Edge di Windows. Untuk pemakaian sehari-hari, buka{" "}
            <Link
              href="/"
              className="font-medium text-nalar-deep underline decoration-[#a9c4b5] underline-offset-4"
            >
              halaman utama Nalar
            </Link>
            .
          </p>
        </footer>
      </div>
    </main>
  );
}
