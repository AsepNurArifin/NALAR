import { spawn } from "node:child_process";

import {
  buildOpencodeEnv,
  fetchFreeModel,
  installedEngineVersion,
  isEngineInstalled,
  type EngineModel,
} from "../engine.js";
import { fetchHelperStatus, findRunningHelper } from "../cli-utils.js";
import { loadHelperConfig, type HelperConfig } from "../config.js";
import { OPENCODE_VERSION } from "../constants.js";
import { NalarError, errorMessage } from "../errors.js";
import { resolvePaths, type NalarPaths } from "../paths.js";

export interface LoginOptions {
  /** Langsung jalankan `opencode auth login` interaktif. */
  auth?: boolean;
  /** Hanya tampilkan password dan status, jangan pernah menjalankan login. */
  show?: boolean;
}

interface RunningSnapshot {
  url: string;
  opencodeUrl: string | null;
  opencodeRunning: boolean;
  opencodeVersion: string | null;
  model: EngineModel | null;
  allowedOrigins: string[];
}

async function inspectRunning(
  paths: NalarPaths,
  config: HelperConfig,
): Promise<RunningSnapshot | null> {
  const found = await findRunningHelper();
  if (!found) return null;
  const status = await fetchHelperStatus(found.url, config.password);
  if (!status) {
    return {
      url: found.url,
      opencodeUrl: null,
      opencodeRunning: false,
      opencodeVersion: null,
      model: null,
      allowedOrigins: [],
    };
  }
  let model: EngineModel | null = status.model;
  if (status.opencode.running && !model) {
    model = await fetchFreeModel(status.opencode.url, config.password);
  }
  return {
    url: found.url,
    opencodeUrl: status.opencode.url,
    opencodeRunning: status.opencode.running,
    opencodeVersion: status.opencode.version,
    model,
    allowedOrigins: status.allowedOrigins,
  };
}

function runOpencodeAuthLogin(paths: NalarPaths, config: HelperConfig): Promise<number> {
  if (!isEngineInstalled(paths)) {
    throw new NalarError(
      `OpenCode ${OPENCODE_VERSION} belum terpasang. Jalankan “nalar-helper setup” terlebih dahulu, lalu coba “nalar-helper login --auth”.`,
    );
  }
  const env = buildOpencodeEnv(paths, config);
  // Pastikan auth tersimpan di data Nalar, bukan di instalasi OpenCode lain.
  env.XDG_DATA_HOME = paths.xdgDataDir;
  env.XDG_CONFIG_HOME = paths.xdgConfigDir;
  env.XDG_STATE_HOME = paths.xdgStateDir;
  env.XDG_CACHE_HOME = paths.xdgCacheDir;
  env.OPENCODE_CONFIG_DIR = paths.configDir;
  env.OPENCODE_CONFIG = paths.opencodeConfigPath;
  env.OPENCODE_DISABLE_PROJECT_CONFIG = "true";
  env.OPENCODE_DISABLE_AUTOUPDATE = "true";

  return new Promise<number>((resolve, reject) => {
    const child = spawn(paths.engineBinary, ["auth", "login"], {
      cwd: paths.workspaceDir,
      env,
      stdio: "inherit",
      windowsHide: false,
    });
    child.once("error", (error) => {
      reject(new NalarError(`Tidak bisa menjalankan login OpenCode: ${error.message}`));
    });
    child.once("exit", (code, signal) => {
      if (signal) {
        resolve(1);
        return;
      }
      resolve(code ?? 1);
    });
  });
}

export async function runLogin(options: LoginOptions = {}): Promise<number> {
  const paths = resolvePaths();
  const config = loadHelperConfig(paths);
  if (!config) {
    throw new NalarError(
      "Nalar belum disiapkan di laptop ini. Jalankan “nalar-helper setup” terlebih dahulu.",
    );
  }

  console.log("");
  console.log("Nalar — password & status");
  console.log("=========================");
  console.log(`Password Nalar : ${config.password}`);
  console.log("  (username: opencode — sama untuk web, helper, dan OpenCode)");
  console.log(`Folder kerja   : ${paths.workspaceDir}`);
  if (config.allowedOrigins.length > 0) {
    console.log("Situs diizinkan:");
    for (const origin of config.allowedOrigins) console.log(`  - ${origin}`);
  } else {
    console.log(
      "Situs diizinkan: (belum ada) → jalankan: nalar-helper allow https://alamat-nalar.vercel.app",
    );
  }
  console.log("");

  const running = await inspectRunning(paths, config);
  let modelMissing = false;
  if (!running) {
    console.log("Helper belum berjalan. Klik dua kali mulai.bat atau jalankan: nalar-helper start");
  } else if (!running.opencodeUrl) {
    console.log(
      `Helper berjalan di ${running.url}, tetapi menolak password di helper.json. Tutup helper lama lalu mulai ulang.`,
    );
  } else if (!running.opencodeRunning) {
    console.log(`Helper berjalan di ${running.url}, tetapi OpenCode belum siap. Tunggu sebentar lalu cek lagi.`);
  } else {
    console.log(`Helper : ${running.url}`);
    console.log(
      `OpenCode: ${running.opencodeUrl} (versi ${running.opencodeVersion ?? "tidak diketahui"})`,
    );
    if (running.model) {
      console.log(
        `Model gratis: ${running.model.name ?? running.model.modelID} (${running.model.providerID}/${running.model.modelID})`,
      );
    } else {
      modelMissing = true;
      console.log("Model gratis: belum terdeteksi.");
    }
  }
  console.log("");

  if (options.show) {
    return 0;
  }

  const engineVersion = isEngineInstalled(paths) ? installedEngineVersion(paths) : null;
  const canAuth = engineVersion === OPENCODE_VERSION;
  const interactive = Boolean(process.stdin.isTTY) && !process.env.CI;

  const shouldAuth = options.auth === true || (modelMissing && interactive);
  if (!shouldAuth) {
    if (!running) {
      console.log("Model gratis OpenCode biasanya langsung aktif setelah helper dinyalakan.");
    } else if (modelMissing) {
      console.log(
        "Jika model gratis tetap tidak muncul, jalankan dari terminal: nalar-helper login --auth",
      );
      console.log("lalu ikuti proses login di browser dan mulai ulang helper.");
    } else {
      console.log("Model gratis sudah aktif; tidak perlu login tambahan.");
    }
    console.log("Untuk menambah akun penyedia model lain (opsional): nalar-helper login --auth");
    console.log("");
    return 0;
  }

  if (!canAuth) {
    console.log(
      `Login provider membutuhkan OpenCode ${OPENCODE_VERSION}. Jalankan “nalar-helper setup” terlebih dahulu.`,
    );
    console.log("");
    return 1;
  }

  console.log("Membuka login provider OpenCode (opsional; model gratis tidak membutuhkan ini).");
  console.log("Tekan Ctrl+C untuk membatalkan.");
  console.log("");
  const code = await runOpencodeAuthLogin(paths, config);
  console.log("");
  if (code === 0) {
    console.log("Login OpenCode selesai. Kredensial tersimpan terisolasi di folder data Nalar.");
    if (running) {
      console.log(
        "Penting: tutup jendela helper yang sedang berjalan lalu mulai ulang (mulai.bat) agar sesi login baru terpakai.",
      );
    }
  } else {
    console.log("Login OpenCode tidak selesai. Tidak ada perubahan yang perlu dilakukan.");
  }
  console.log("");
  return code;
}

export function loginFailure(error: unknown): void {
  if (error instanceof NalarError) {
    console.error(`✖ ${error.message}`);
  } else {
    console.error(`✖ Login gagal: ${errorMessage(error)}`);
  }
}
