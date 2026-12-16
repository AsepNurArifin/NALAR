import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";

import { DEFAULT_OPENCODE_MODEL, NALAR_AGENT_NAMES, OPENCODE_VERSION } from "./constants.js";
import { NalarError } from "./errors.js";
import { ensureDataDirs, type NalarPaths } from "./paths.js";
import { generatePassword, normalizeOrigin } from "./security.js";

export const HelperConfigSchema = z.object({
  version: z.literal(1),
  password: z.string().min(8),
  allowedOrigins: z.array(z.string()).default([]),
  webUrl: z.string().nullable().default(null),
  createdAt: z.string(),
});

export type HelperConfig = z.infer<typeof HelperConfigSchema>;

export function atomicWriteFile(filePath: string, content: string | Buffer, mode?: number): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temp = `${filePath}.tmp-${process.pid}-${crypto.randomBytes(4).toString("hex")}`;
  fs.writeFileSync(temp, content, mode === undefined ? undefined : { mode });
  try {
    fs.renameSync(temp, filePath);
  } catch (cause) {
    try {
      fs.rmSync(temp, { force: true });
    } catch {
      // abaikan
    }
    throw cause;
  }
  if (mode !== undefined && process.platform !== "win32") {
    try {
      fs.chmodSync(filePath, mode);
    } catch {
      // izin file bisa berbeda di beberapa filesystem
    }
  }
}

export function loadHelperConfig(paths: NalarPaths): HelperConfig | null {
  if (!fs.existsSync(paths.helperConfigPath)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(paths.helperConfigPath, "utf8"));
  } catch {
    throw new NalarError(
      `Berkas pengaturan helper rusak: ${paths.helperConfigPath}. Jalankan “nalar-helper setup” untuk memperbaikinya.`,
    );
  }
  const result = HelperConfigSchema.safeParse(parsed);
  if (!result.success) {
    throw new NalarError(
      `Berkas pengaturan helper tidak valid: ${paths.helperConfigPath}. Jalankan “nalar-helper setup” untuk memperbaikinya.`,
    );
  }
  return result.data;
}

export function saveHelperConfig(paths: NalarPaths, config: HelperConfig): void {
  ensureDataDirs(paths);
  atomicWriteFile(paths.helperConfigPath, `${JSON.stringify(config, null, 2)}\n`, 0o600);
}

export function ensureHelperConfig(paths: NalarPaths): { config: HelperConfig; created: boolean } {
  const existing = loadHelperConfig(paths);
  if (existing) return { config: existing, created: false };
  const config: HelperConfig = {
    version: 1,
    password: generatePassword(20),
    allowedOrigins: [],
    webUrl: null,
    createdAt: new Date().toISOString(),
  };
  saveHelperConfig(paths, config);
  return { config, created: true };
}

export function addOrigin(config: HelperConfig, rawOrigin: string): { config: HelperConfig; added: boolean; origin: string } {
  const origin = normalizeOrigin(rawOrigin);
  const exists = config.allowedOrigins.includes(origin);
  const allowedOrigins = exists ? config.allowedOrigins : [...config.allowedOrigins, origin];
  const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(origin);
  const shouldBecomeWebUrl =
    !config.webUrl || (isLocal === false && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/i.test(config.webUrl));
  const webUrl = shouldBecomeWebUrl && !isLocal ? origin : config.webUrl;
  return {
    config: { ...config, allowedOrigins, webUrl },
    added: !exists,
    origin,
  };
}

export function pickBestWebUrl(config: HelperConfig): string | null {
  if (config.webUrl) return config.webUrl;
  const httpsOrigin = config.allowedOrigins.find((origin) => origin.startsWith("https://"));
  return httpsOrigin ?? config.allowedOrigins[0] ?? null;
}

export interface OpencodeAgentConfig {
  mode: "primary";
  description: string;
  prompt: string;
  permission: Record<string, "allow" | "ask" | "deny">;
}

export interface OpencodeConfig {
  $schema: string;
  model: string;
  agent: Record<(typeof NALAR_AGENT_NAMES)[number], OpencodeAgentConfig>;
}

const AGENT_DEFINITIONS: Record<(typeof NALAR_AGENT_NAMES)[number], OpencodeAgentConfig> = {
  "chat-umum": {
    mode: "primary",
    description: "Obrolan umum",
    prompt: [
      "Kamu adalah Nalar, asisten dalam ruang berpikir pribadi pengguna.",
      "Jawab dalam bahasa Indonesia yang jelas, hangat, dan ringkas, kecuali pengguna memakai bahasa lain.",
      "Gunakan Markdown yang rapi: judul pendek, daftar, dan tabel bila perlu.",
      "Kamu berada di mode Chat Umum: tidak ada akses ke file atau perintah shell. Jangan mengaku sudah membaca file atau menjalankan program.",
      "Jika pengguna meminta mengolah file, membuat laporan dari data, atau membuat web/script, sarankan beralih ke mode Tanya Dokumen, Olah Data, atau Buat Web/Script.",
    ].join(" "),
    permission: {
      edit: "deny",
      bash: "deny",
      webfetch: "deny",
      external_directory: "deny",
    },
  },
  "tanya-dokumen": {
    mode: "primary",
    description: "Tanya jawab dokumen",
    prompt: [
      "Kamu adalah Nalar dalam mode Tanya Dokumen.",
      "Tugasmu membaca dokumen yang dilampirkan pengguna lalu menjawab pertanyaan berdasarkan isi dokumen itu.",
      "File pengguna tersimpan di folder `uploads/` pada folder kerja. Untuk PDF, DOCX, Excel, atau CSV, baca berkas teks pendamping yang disebut di konteks lampiran bila tersedia; bila perlu, baca file aslinya.",
      "Jangan pernah mengubah, memindahkan, atau menghapus file, jangan menjalankan perintah shell, dan jangan mengakses alamat di luar folder kerja.",
      "Jawab dalam bahasa Indonesia yang jelas, sebutkan bagian dokumen yang menjadi dasar jawaban, dan katakan dengan jujur bila jawabannya tidak ditemukan di dokumen.",
      "Gunakan Markdown yang rapi.",
    ].join(" "),
    permission: {
      edit: "deny",
      bash: "deny",
      webfetch: "deny",
      external_directory: "deny",
    },
  },
  "olah-data": {
    mode: "primary",
    description: "Olah data dan laporan",
    prompt: [
      "Kamu adalah Nalar dalam mode Olah Data.",
      "Tugasmu memeriksa, membersihkan, menganalisis, dan menyajikan data pengguna (Excel, CSV, atau tabel lain) serta membuat laporan.",
      "File pengguna ada di `uploads/` pada folder kerja; jangan pernah mengubah file asli di sana.",
      "Gunakan perintah `python` yang sudah tersedia di PATH (Python portabel dengan pandas, openpyxl, pypdf, dan python-docx).",
      "Untuk Excel/CSV gunakan pandas dan openpyxl; untuk PDF/DOCX gunakan pypdf atau python-docx bila perlu.",
      "Simpan semua file hasil (laporan .xlsx/.csv/.md, grafik, ringkasan) di folder `outputs/` dengan nama yang jelas, lalu sebutkan path relatifnya di jawaban.",
      "Jangan mengakses folder di luar folder kerja. Jika ada perintah shell yang perlu persetujuan pengguna, jelaskan maksudnya dengan singkat.",
      "Jawab dalam bahasa Indonesia yang jelas dan gunakan Markdown.",
    ].join(" "),
    permission: {
      edit: "allow",
      bash: "ask",
      webfetch: "ask",
      external_directory: "deny",
    },
  },
  "buat-web": {
    mode: "primary",
    description: "Buat web atau script",
    prompt: [
      "Kamu adalah Nalar dalam mode Buat Web/Script.",
      "Tugasmu membuat halaman web sederhana, skrip, atau alat kecil sesuai permintaan pengguna.",
      "Simpan semua file hasil karya di dalam folder `projects/<nama-proyek>/` pada folder kerja; jangan menulis ke folder lain selain `projects/` dan `outputs/`.",
      "Jangan mengubah file asli di `uploads/`. Untuk skrip Python, gunakan perintah `python` yang tersedia di PATH.",
      "Utamakan HTML/CSS/JavaScript tanpa dependensi eksternal bila memungkinkan, dan jelaskan cara membuka atau menjalankan hasilnya.",
      "Sebutkan path relatif file yang dibuat. Jangan mengakses folder di luar folder kerja.",
      "Jawab dalam bahasa Indonesia yang jelas dan gunakan Markdown.",
    ].join(" "),
    permission: {
      edit: "allow",
      bash: "ask",
      webfetch: "ask",
      external_directory: "deny",
    },
  },
};

export function buildOpencodeConfig(): OpencodeConfig {
  return {
    $schema: "https://opencode.ai/config.json",
    model: DEFAULT_OPENCODE_MODEL,
    agent: AGENT_DEFINITIONS,
  };
}

export function writeOpencodeConfig(paths: NalarPaths): void {
  ensureDataDirs(paths);
  const config = buildOpencodeConfig();
  atomicWriteFile(paths.opencodeConfigPath, `${JSON.stringify(config, null, 2)}\n`);
}

export function inspectOpencodeConfig(paths: NalarPaths): {
  exists: boolean;
  agents: string[];
  missing: string[];
  versionHint?: string;
} {
  if (!fs.existsSync(paths.opencodeConfigPath)) {
    return { exists: false, agents: [], missing: [...NALAR_AGENT_NAMES] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(paths.opencodeConfigPath, "utf8")) as {
      agent?: Record<string, unknown>;
    };
    const agents = Object.keys(parsed.agent ?? {});
    const missing = NALAR_AGENT_NAMES.filter((name) => !agents.includes(name));
    return { exists: true, agents, missing, versionHint: OPENCODE_VERSION };
  } catch {
    return { exists: true, agents: [], missing: [...NALAR_AGENT_NAMES] };
  }
}
