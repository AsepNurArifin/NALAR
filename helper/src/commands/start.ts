import net from "node:net";

import {
  DEFAULT_HELPER_PORT,
  HELPER_PORT_RANGE,
  HELPER_SERVICE_ID,
  HELPER_VERSION,
} from "../constants.js";
import {
  loadHelperConfig,
  pickBestWebUrl,
  writeOpencodeConfig,
} from "../config.js";
import { fetchHelperStatus, findRunningHelper, openInBrowser } from "../cli-utils.js";
import {
  fetchFreeModel,
  startOpencode,
  stopEngine,
  type RunningEngine,
} from "../engine.js";
import { NalarError, errorMessage } from "../errors.js";
import { createLogger } from "../logger.js";
import { resolvePaths, runtimeFilePath } from "../paths.js";
import { checkPython } from "../python.js";
import { createHelperApp, type HelperRuntime } from "../server.js";
import {
  removeRuntimeRecord,
  writeRuntimeRecord,
} from "../workspace.js";

export interface StartOptions {
  port?: string;
  opencodePort?: string;
  open?: boolean;
}

function parsePort(value: string | undefined, label: string): number | undefined {
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new NalarError(`${label} tidak valid: “${value}”. Gunakan angka 1–65535.`);
  }
  return parsed;
}

function isPortAvailable(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => {
      server.close(() => resolve(true));
    });
  });
}

async function chooseHelperPort(requested: number | undefined): Promise<number> {
  if (requested !== undefined) {
    if (await isPortAvailable(requested)) return requested;
    throw new NalarError(
      `Port helper ${requested} sedang dipakai program lain. Tutup program itu atau jalankan tanpa --port.`,
    );
  }
  const envPortRaw = process.env.NALAR_HELPER_PORT?.trim();
  const envPort = envPortRaw ? Number(envPortRaw) : undefined;
  const candidates =
    envPort && Number.isInteger(envPort) && envPort > 0 && envPort <= 65535
      ? [envPort, ...HELPER_PORT_RANGE]
      : [...HELPER_PORT_RANGE];
  const unique = [...new Set(candidates)];
  for (const port of unique) {
    if (await isPortAvailable(port)) return port;
  }
  throw new NalarError(
    `Semua port helper (${HELPER_PORT_RANGE[0]}–${HELPER_PORT_RANGE[HELPER_PORT_RANGE.length - 1]}) sedang dipakai. Tutup helper lain yang masih berjalan, lalu coba lagi.`,
  );
}

export async function runStart(options: StartOptions = {}): Promise<void> {
  const paths = resolvePaths();
  const log = createLogger(paths, { console: true, file: true });

  const config = loadHelperConfig(paths);
  if (!config) {
    throw new NalarError(
      "Nalar belum disiapkan di laptop ini. Jalankan “nalar-helper setup” terlebih dahulu (cukup sekali).",
    );
  }

  // Pastikan konfigurasi OpenCode selalu sesuai versi helper saat ini.
  writeOpencodeConfig(paths);

  const requestedHelperPort =
    parsePort(options.port, "Port helper") ??
    (process.env.NALAR_HELPER_PORT ? parsePort(process.env.NALAR_HELPER_PORT, "NALAR_HELPER_PORT") : undefined);
  const requestedOpencodePort = parsePort(options.opencodePort, "Port OpenCode");

  const existing = await findRunningHelper();
  if (existing) {
    const snapshot = await fetchHelperStatus(existing.url, config.password);
    if (snapshot?.opencode.running) {
      console.log(`Nalar sudah berjalan di ${existing.url} (OpenCode: ${snapshot.opencode.url}).`);
      console.log("Buka alamat web Nalar di browser, atau tutup helper yang lama lalu mulai lagi.");
      const webUrl = pickBestWebUrl(config);
      if (webUrl && options.open !== false && process.env.NALAR_NO_OPEN !== "1") {
        openInBrowser(webUrl);
      }
      return;
    }
    throw new NalarError(
      `Helper lain masih berjalan di ${existing.url}, tetapi OpenCode-nya belum siap. Tutup jendela helper lama lalu coba lagi.`,
    );
  }

  console.log("");
  console.log("Nalar — menyalakan ruang berpikirmu");
  console.log("====================================");
  if (config.allowedOrigins.length === 0) {
    log.warn(
      "Belum ada alamat situs yang diizinkan. Browser akan ditolak sampai kamu menjalankan: nalar-helper allow https://alamat-nalar.vercel.app",
    );
  }

  const helperPort = await chooseHelperPort(requestedHelperPort);
  let engine: RunningEngine | null = null;
  let app: Awaited<ReturnType<typeof createHelperApp>> | null = null;
  let shuttingDown = false;

  try {
    engine = await startOpencode(paths, config, {
      port: requestedOpencodePort,
      log,
    });

    const model = await fetchFreeModel(engine.url, config.password);
    if (model) {
      log.info(
        `Model gratis aktif: ${model.name ?? model.modelID} (${model.providerID}/${model.modelID}).`,
      );
    } else {
      log.warn(
        "Model gratis belum terdeteksi. Nalar tetap menyala; periksa koneksi internet atau jalankan “nalar-helper login”.",
      );
    }

    const python = await checkPython(paths);
    if (python.available) {
      log.info(`Python portabel siap: ${python.version} (${python.detail}).`);
    } else {
      log.warn(
        `Python portabel belum siap (${python.detail ?? "tidak diketahui"}). Mode Olah Data butuh “nalar-helper setup”.`,
      );
    }

    const startedAt = new Date().toISOString();
    const runtime: HelperRuntime = {
      paths,
      config,
      version: HELPER_VERSION,
      startedAt,
      opencode: {
        url: engine.url,
        running: true,
        version: engine.version,
        healthCheck: async () => {
          const activeEngine = engine;
          if (!activeEngine) return { running: false, version: null };
          if (activeEngine.exited) return { running: false, version: null };
          try {
            const response = await fetch(`${activeEngine.url}/global/health`, {
              headers: {
                Authorization: `Basic ${Buffer.from(`opencode:${config.password}`, "utf8").toString("base64")}`,
              },
              signal: AbortSignal.timeout(1800),
              cache: "no-store",
            });
            if (!response.ok) return { running: false, version: activeEngine.version };
            const data = (await response.json()) as { version?: string };
            if (typeof data.version === "string") activeEngine.version = data.version;
            return { running: true, version: activeEngine.version };
          } catch {
            return { running: false, version: null };
          }
        },
      },
      python: { available: python.available, version: python.version },
      model,
      log,
    };

    app = await createHelperApp(runtime);
    await app.listen({ port: helperPort, host: "127.0.0.1" });

    const helperUrl = `http://127.0.0.1:${helperPort}`;
    const webUrl = pickBestWebUrl(config);
    writeRuntimeRecord(runtimeFilePath(paths), {
      helperPort,
      helperUrl,
      opencodePort: engine.port,
      opencodeUrl: engine.url,
      pid: process.pid,
      startedAt,
      webUrl,
    });

    console.log("");
    console.log("Nalar siap dipakai.");
    console.log("-------------------");
    console.log(`Helper        : ${helperUrl}`);
    console.log(`OpenCode      : ${engine.url} (versi ${engine.version})`);
    console.log(`Folder kerja  : ${paths.workspaceDir}`);
    console.log(`Password      : ${config.password}`);
    if (config.allowedOrigins.length > 0) {
      console.log("Situs diizinkan:");
      for (const origin of config.allowedOrigins) console.log(`  - ${origin}`);
    } else {
      console.log("Situs diizinkan: (belum ada)");
      console.log("  Jalankan di jendela lain: nalar-helper allow https://alamat-nalar.vercel.app");
      console.log("  lalu tutup dan mulai ulang helper ini.");
    }
    console.log("");
    console.log("Jangan tutup jendela ini selama memakai Nalar.");
    console.log("Tekan Ctrl+C untuk menghentikan Nalar dengan aman.");
    console.log("");

    const shutdown = async (code: number) => {
      if (shuttingDown) return;
      shuttingDown = true;
      log.info("Menghentikan Nalar…");
      removeRuntimeRecord(runtimeFilePath(paths));
      try {
        await app?.close();
      } catch {
        // server mungkin sudah tertutup
      }
      await stopEngine(engine);
      process.exit(code);
    };

    process.once("SIGINT", () => void shutdown(0));
    process.once("SIGTERM", () => void shutdown(0));
    if (process.platform === "win32") {
      process.once("SIGBREAK", () => void shutdown(0));
    }

    void engine.waitForExit.then(() => {
      if (!shuttingDown) {
        log.error("OpenCode berhenti tak terduga. Nalar ikut dihentikan.");
        void shutdown(1);
      }
    });

    if (webUrl) {
      log.info(`Situs Nalar: ${webUrl}`);
      if (options.open !== false && process.env.NALAR_NO_OPEN !== "1") {
        setTimeout(() => {
          if (!shuttingDown) openInBrowser(webUrl);
        }, 500).unref();
      }
    } else {
      log.info("Buka alamat web Nalar di Chrome/Edge (setelah menjalankan nalar-helper allow).");
    }

    // Tetap hidup sampai sinyal berhenti atau OpenCode berhenti.
    await new Promise<void>(() => {});
  } catch (cause) {
    if (!shuttingDown) {
      removeRuntimeRecord(runtimeFilePath(paths));
      try {
        await app?.close();
      } catch {
        // abaikan
      }
      await stopEngine(engine);
    }
    if (cause instanceof NalarError) throw cause;
    throw new NalarError(`Nalar gagal dimulai: ${errorMessage(cause)}`);
  }
}

export const DEFAULT_START_PORT = DEFAULT_HELPER_PORT;
export const HELPER_SERVICE = HELPER_SERVICE_ID;
