import fs from "node:fs";

import { checkPython, readUvVersion } from "../python.js";
import {
  HELPER_PORT_RANGE,
  NALAR_AGENT_NAMES,
  OPENCODE_VERSION,
} from "../constants.js";
import { inspectOpencodeConfig, loadHelperConfig, pickBestWebUrl, type HelperConfig } from "../config.js";
import { fetchHelperStatus, findRunningHelper } from "../cli-utils.js";
import { installedEngineVersion, isEngineInstalled, fetchFreeModel } from "../engine.js";
import { NalarError, errorMessage } from "../errors.js";
import { resolvePaths, type NalarPaths } from "../paths.js";

type CheckStatus = "ok" | "warn" | "fail";

interface CheckResult {
  status: CheckStatus;
  label: string;
  detail: string;
  hint?: string;
}

const SYMBOL: Record<CheckStatus, string> = { ok: "✔", warn: "!", fail: "✖" };

function nodeMajor(version: string): number {
  const match = /^v?(\d+)/.exec(version);
  return match ? Number(match[1]) : 0;
}

function isWritableDir(dir: string): boolean {
  try {
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export interface DoctorReport {
  checks: CheckResult[];
  ok: boolean;
  config: HelperConfig | null;
}

/**
 * Memeriksa kesehatan pemasangan Nalar di laptop ini. Mengembalikan daftar
 * pemeriksaan agar bisa dicetak oleh CLI maupun diuji.
 */
export async function collectDoctorChecks(paths: NalarPaths = resolvePaths()): Promise<DoctorReport> {
  const checks: CheckResult[] = [];
  const add = (status: CheckStatus, label: string, detail: string, hint?: string) => {
    checks.push({ status, label, detail, hint });
  };

  // 1. Node.js
  const major = nodeMajor(process.version);
  if (major >= 20) {
    add("ok", "Node.js", `${process.version} (didukung)`);
  } else {
    add(
      "fail",
      "Node.js",
      `${process.version} terlalu lama`,
      "Pasang Node.js 20 atau lebih baru dari https://nodejs.org lalu buka Command Prompt baru.",
    );
  }

  // 2. Folder data
  if (fs.existsSync(paths.dataDir)) {
    if (isWritableDir(paths.dataDir)) {
      add("ok", "Folder data", paths.dataDir);
    } else {
      add("fail", "Folder data", `${paths.dataDir} tidak bisa ditulis`, "Periksa izin folder atau jalankan sebagai pengguna biasa.");
    }
  } else {
    add(
      "fail",
      "Folder data",
      `${paths.dataDir} belum ada`,
      "Jalankan “nalar-helper setup” untuk membuat folder dan memasang komponen.",
    );
  }

  // 3. helper.json + password
  let config: HelperConfig | null = null;
  try {
    config = loadHelperConfig(paths);
    if (!config) {
      add("fail", "Pengaturan helper", "helper.json belum ada", "Jalankan “nalar-helper setup”.");
    } else {
      add("ok", "Pengaturan helper", `helper.json valid (${config.allowedOrigins.length} alamat situs diizinkan)`);
      add("ok", "Password Nalar", config.password);
    }
  } catch (cause) {
    add(
      "fail",
      "Pengaturan helper",
      errorMessage(cause),
      "Jalankan “nalar-helper setup” untuk memperbaiki berkas pengaturan.",
    );
  }

  // 4. Konfigurasi OpenCode dan keempat mode
  const opencodeConfig = inspectOpencodeConfig(paths);
  if (!opencodeConfig.exists) {
    add(
      "fail",
      "Konfigurasi mode OpenCode",
      "opencode.json belum ada",
      "Jalankan “nalar-helper setup” (atau “nalar-helper start”) untuk menulis konfigurasi empat mode.",
    );
  } else if (opencodeConfig.missing.length > 0) {
    add(
      "fail",
      "Konfigurasi mode OpenCode",
      `Mode belum lengkap: ${opencodeConfig.missing.join(", ")}`,
      "Jalankan “nalar-helper setup” untuk menulis ulang konfigurasi empat mode.",
    );
  } else {
    add(
      "ok",
      "Konfigurasi mode OpenCode",
      `Empat mode tersedia: ${NALAR_AGENT_NAMES.join(", ")}`,
    );
  }

  // 5. Engine OpenCode 1.19.6
  if (!isEngineInstalled(paths)) {
    add(
      "fail",
      `OpenCode ${OPENCODE_VERSION}`,
      `Belum terpasang di ${paths.engineBinary}`,
      "Jalankan “nalar-helper setup”. Semua data Nalar terpisah dari instalasi OpenCode lain di laptop.",
    );
  } else {
    const version = installedEngineVersion(paths);
    if (version === OPENCODE_VERSION) {
      add("ok", `OpenCode ${OPENCODE_VERSION}`, paths.engineBinary);
    } else {
      add(
        "fail",
        `OpenCode ${OPENCODE_VERSION}`,
        `Berkas OpenCode melaporkan versi ${version ?? "tidak diketahui"}`,
        "Jalankan “nalar-helper setup --force” untuk memasang ulang OpenCode 1.19.6.",
      );
    }
  }

  // 6. Folder kerja
  const missingDirs = ["uploads", "outputs", "projects"].filter(
    (name) => !fs.existsSync(`${paths.workspaceDir}/${name}`),
  );
  if (!fs.existsSync(paths.workspaceDir)) {
    add(
      "warn",
      "Folder kerja",
      `${paths.workspaceDir} belum ada`,
      "Jalankan “nalar-helper setup” untuk membuat folder kerja.",
    );
  } else if (missingDirs.length > 0) {
    add(
      "warn",
      "Folder kerja",
      `${paths.workspaceDir} (folder belum ada: ${missingDirs.join(", ")})`,
      "Folder akan dibuat otomatis saat “nalar-helper start”.",
    );
  } else if (!isWritableDir(paths.workspaceDir)) {
    add(
      "fail",
      "Folder kerja",
      `${paths.workspaceDir} tidak bisa ditulis`,
      "Periksa izin folder Dokumen atau atur NALAR_WORKSPACE ke folder lain yang bisa ditulis.",
    );
  } else {
    add("ok", "Folder kerja", paths.workspaceDir);
  }

  // 7. Python portabel + uv
  const uvVersion = readUvVersion(paths);
  if (uvVersion) {
    add("ok", "uv portabel", `uv ${uvVersion} di ${paths.uvBinary}`);
  } else {
    add(
      "warn",
      "uv portabel",
      "Belum terpasang",
      "Jalankan “nalar-helper setup” agar Python portabel bisa dipasang.",
    );
  }

  const python = await checkPython(paths);
  if (python.available) {
    add("ok", "Python portabel", `${python.version ?? "Python"} · ${python.detail ?? ""}`);
  } else {
    add(
      "warn",
      "Python portabel",
      python.detail ?? "Belum siap",
      "Mode Olah Data membutuhkan Python portabel. Jalankan “nalar-helper setup” saat ada koneksi internet.",
    );
  }

  // 8. Alamat situs yang diizinkan
  if (config) {
    if (config.allowedOrigins.length === 0) {
      add(
        "warn",
        "Alamat situs diizinkan",
        "Belum ada alamat situs",
        "Jalankan “nalar-helper allow https://alamat-nalar.vercel.app” agar browser boleh menghubungi helper.",
      );
    } else {
      add("ok", "Alamat situs diizinkan", config.allowedOrigins.join(", "));
      const webUrl = pickBestWebUrl(config);
      if (webUrl) add("ok", "Alamat web Nalar", webUrl);
    }
  }

  // 9. Helper & OpenCode yang sedang berjalan
  const running = await findRunningHelper();
  if (!running) {
    add(
      "warn",
      "Helper sedang berjalan",
      `Tidak terdeteksi di port ${HELPER_PORT_RANGE[0]}–${HELPER_PORT_RANGE[HELPER_PORT_RANGE.length - 1]}`,
      "Ini normal bila helper belum dinyalakan. Klik dua kali mulai.bat atau jalankan “nalar-helper start”.",
    );
  } else if (!config) {
    add("warn", "Helper sedang berjalan", `Helper aktif di ${running.url}, tetapi password tidak bisa dibaca`);
  } else {
    const status = await fetchHelperStatus(running.url, config.password);
    if (!status) {
      add(
        "fail",
        "Helper sedang berjalan",
        `Helper di ${running.url} menolak password dari helper.json`,
        "Tutup jendela helper lama lalu jalankan ulang “nalar-helper start” agar memakai password terbaru.",
      );
    } else {
      add("ok", "Helper sedang berjalan", `${running.url} (helper ${running.version})`);
      if (status.opencode.running) {
        add(
          "ok",
          "OpenCode sedang berjalan",
          `${status.opencode.url} (versi ${status.opencode.version ?? "tidak diketahui"})`,
        );
        if (status.opencode.version && status.opencode.version !== OPENCODE_VERSION) {
          add(
            "warn",
            "Versi OpenCode berjalan",
            `OpenCode melaporkan ${status.opencode.version}, seharusnya ${OPENCODE_VERSION}`,
            "Tutup helper lalu jalankan “nalar-helper setup --force” dan mulai ulang.",
          );
        }
        const model =
          status.model ?? (await fetchFreeModel(status.opencode.url, config.password));
        if (model) {
          add(
            "ok",
            "Model gratis",
            `${model.name ?? model.modelID} (${model.providerID}/${model.modelID})`,
          );
        } else {
          add(
            "warn",
            "Model gratis",
            "Belum terdeteksi",
            "Periksa koneksi internet. Bila perlu jalankan “nalar-helper login --auth”, lalu mulai ulang helper.",
          );
        }
      } else {
        add(
          "warn",
          "OpenCode sedang berjalan",
          "Helper aktif tetapi OpenCode belum siap",
          "Tunggu beberapa detik lalu jalankan doctor lagi. Bila tetap gagal, periksa log OpenCode di folder log.",
        );
      }
    }
  }

  const logHint = `Log: ${paths.logsDir}`;
  if (checks.some((check) => check.status === "fail")) {
    add("warn", "Log", logHint);
  }

  return { checks, ok: checks.every((check) => check.status !== "fail"), config };
}

export interface DoctorOptions {
  json?: boolean;
}

export async function runDoctor(options: DoctorOptions = {}): Promise<number> {
  const paths = resolvePaths();
  const report = await collectDoctorChecks(paths);

  if (options.json) {
    console.log(
      JSON.stringify(
        {
          ok: report.ok,
          checks: report.checks,
          dataDir: paths.dataDir,
          workspaceDir: paths.workspaceDir,
          logsDir: paths.logsDir,
        },
        null,
        2,
      ),
    );
    return report.ok ? 0 : 1;
  }

  console.log("");
  console.log("Nalar — pemeriksaan kesehatan");
  console.log("==============================");
  console.log(`Folder data   : ${paths.dataDir}`);
  console.log(`Folder kerja  : ${paths.workspaceDir}`);
  console.log("");

  const width = Math.max(...report.checks.map((check) => check.label.length), 10);
  for (const check of report.checks) {
    console.log(`${SYMBOL[check.status]} ${check.label.padEnd(width)}  ${check.detail}`);
    if (check.hint) console.log(`${" ".repeat(width + 4)}→ ${check.hint}`);
  }

  const failures = report.checks.filter((check) => check.status === "fail").length;
  const warnings = report.checks.filter((check) => check.status === "warn").length;
  console.log("");
  if (report.ok) {
    if (warnings > 0) {
      console.log(`Pemeriksaan selesai: tidak ada masalah fatal, ${warnings} peringatan.`);
    } else {
      console.log("Pemeriksaan selesai: semua baik.");
    }
  } else {
    console.log(
      `Pemeriksaan selesai: ${failures} masalah perlu diperbaiki${warnings > 0 ? `, ${warnings} peringatan` : ""}.`,
    );
    console.log("Ikuti petunjuk “→” di atas, lalu jalankan “nalar-helper doctor” lagi.");
  }
  console.log(`Log helper  : ${paths.logsDir}`);
  console.log("");
  return report.ok ? 0 : 1;
}

export function doctorFailure(error: unknown): number {
  if (error instanceof NalarError) {
    console.error(`✖ ${error.message}`);
  } else {
    console.error(`✖ Pemeriksaan gagal: ${errorMessage(error)}`);
  }
  return 1;
}
