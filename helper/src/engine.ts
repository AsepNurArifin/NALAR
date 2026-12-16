import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";

import {
  HELPER_USERNAME,
  OPENCODE_VERSION,
  PREFERRED_FREE_MODELS,
} from "./constants.js";
import { downloadFile, extractArchive, findFileRecursive } from "./download.js";
import { NalarError, errorMessage } from "./errors.js";
import type { Logger } from "./logger.js";
import { engineLogPath, ensureDataDirs, ensureWorkspaceDirs, type NalarPaths } from "./paths.js";
import type { HelperConfig } from "./config.js";

export interface EngineModel {
  providerID: string;
  modelID: string;
  name?: string;
}

export interface RunningEngine {
  child: ChildProcess;
  port: number;
  url: string;
  version: string;
  startedAt: string;
  exited: boolean;
  exitCode: number | null;
  exitSignal: NodeJS.Signals | null;
  recentLines: string[];
  logStream: fs.WriteStream;
  waitForExit: Promise<void>;
}

export function engineReleaseUrl(asset: string): string {
  return `https://github.com/anomalyco/opencode/releases/download/v${OPENCODE_VERSION}/${asset}`;
}

export function engineAssetCandidates(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
): string[] {
  if (platform === "win32") {
    if (arch === "arm64") return ["opencode-windows-arm64.zip"];
    return ["opencode-windows-x64.zip", "opencode-windows-x64-baseline.zip"];
  }
  if (platform === "darwin") {
    if (arch === "arm64") return ["opencode-darwin-arm64.zip"];
    return ["opencode-darwin-x64.zip", "opencode-darwin-x64-baseline.zip"];
  }
  if (platform === "linux") {
    if (arch === "arm64") return ["opencode-linux-arm64.tar.gz"];
    return ["opencode-linux-x64.tar.gz", "opencode-linux-x64-baseline.tar.gz"];
  }
  throw new NalarError(
    `Platform ${platform}/${arch} belum didukung oleh Nalar. Nalar saat ini mendukung Windows, macOS, dan Linux (x64/arm64).`,
  );
}

export function readBinaryVersion(
  binary: string,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  if (!fs.existsSync(binary)) return null;
  const result = spawnSync(binary, ["--version"], {
    encoding: "utf8",
    timeout: 20_000,
    windowsHide: true,
    env,
  });
  if (result.error || result.status !== 0) return null;
  const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`;
  const match = output.match(/(\d+\.\d+\.\d+)/);
  return match ? match[1] : null;
}

export function isEngineInstalled(paths: NalarPaths): boolean {
  return fs.existsSync(paths.engineBinary);
}

export function installedEngineVersion(paths: NalarPaths): string | null {
  return readBinaryVersion(paths.engineBinary);
}

export interface InstallEngineOptions {
  force?: boolean;
  log?: Logger;
}

/** Memasang OpenCode 1.19.6 ke folder data Nalar, tanpa menyentuh instalasi OpenCode lain. */
export async function installEngine(
  paths: NalarPaths,
  options: InstallEngineOptions = {},
): Promise<{ version: string; binary: string; downloaded: boolean }> {
  ensureDataDirs(paths);

  if (!options.force && fs.existsSync(paths.engineBinary)) {
    const existing = installedEngineVersion(paths);
    if (existing === OPENCODE_VERSION) {
      return { version: existing, binary: paths.engineBinary, downloaded: false };
    }
  }

  const candidates = engineAssetCandidates();
  const errors: string[] = [];
  const log = options.log;

  for (const asset of candidates) {
    const archivePath = path.join(paths.downloadsDir, asset);
    const tempDir = path.join(
      paths.engineRoot,
      "opencode",
      `.tmp-${OPENCODE_VERSION}-${crypto.randomBytes(4).toString("hex")}`,
    );
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
      fs.mkdirSync(tempDir, { recursive: true });

      let archiveReady = false;
      if (!options.force && fs.existsSync(archivePath)) {
        const size = fs.statSync(archivePath).size;
        if (size > 10 * 1024 * 1024) {
          log?.info(`Memakai arsip OpenCode yang sudah terunduh: ${archivePath}`);
          archiveReady = true;
        }
      }
      if (!archiveReady) {
        await downloadFile(engineReleaseUrl(asset), archivePath, {
          log,
          label: `OpenCode ${OPENCODE_VERSION}`,
        });
      }

      log?.info("Mengekstrak OpenCode 1.19.6…");
      await extractArchive(archivePath, tempDir);
      const found = findFileRecursive(tempDir, [
        process.platform === "win32" ? "opencode.exe" : "opencode",
        "opencode",
      ]);
      if (!found) throw new NalarError("Berkas opencode tidak ditemukan di dalam arsip.");
      if (process.platform !== "win32") fs.chmodSync(found, 0o755);

      const version = readBinaryVersion(found);
      if (version !== OPENCODE_VERSION) {
        throw new NalarError(
          `Berkas OpenCode yang terunduh melaporkan versi ${version ?? "tidak diketahui"}, bukan ${OPENCODE_VERSION}.`,
        );
      }

      fs.rmSync(paths.engineDir, { recursive: true, force: true });
      fs.mkdirSync(path.dirname(paths.engineDir), { recursive: true });
      fs.renameSync(tempDir, paths.engineDir);
      fs.rmSync(archivePath, { force: true });
      log?.info(`OpenCode ${OPENCODE_VERSION} terpasang di ${paths.engineBinary}`);
      return { version, binary: paths.engineBinary, downloaded: true };
    } catch (cause) {
      errors.push(`${asset}: ${errorMessage(cause)}`);
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // abaikan
      }
      // Jika arsip lama rusak, coba unduh ulang aset yang sama sekali lagi.
      if (fs.existsSync(archivePath)) {
        try {
          fs.rmSync(archivePath, { force: true });
        } catch {
          // abaikan
        }
      }
    }
  }

  throw new NalarError(
    `Gagal memasang OpenCode ${OPENCODE_VERSION}. Periksa koneksi internet lalu jalankan “nalar-helper setup” lagi.\n${errors.join("\n")}`,
  );
}

/** Lingkungan terisolasi untuk proses OpenCode dan perintah turunannya. */
export function buildOpencodeEnv(
  paths: NalarPaths,
  config: HelperConfig,
  baseEnv: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...baseEnv };
  delete env.OPENCODE_CONFIG_CONTENT;

  env.XDG_DATA_HOME = paths.xdgDataDir;
  env.XDG_CONFIG_HOME = paths.xdgConfigDir;
  env.XDG_STATE_HOME = paths.xdgStateDir;
  env.XDG_CACHE_HOME = paths.xdgCacheDir;
  // OpenCode 1.19.6 masih memindai <home>/.opencode (agen, perintah, skill)
  // dan <home>/.claude|.agents (skill) di luar XDG. OPENCODE_TEST_HOME
  // mengarahkan "home" OpenCode ke folder kosong milik Nalar, sementara
  // HOME/USERPROFILE untuk shell pengguna tidak diubah.
  env.OPENCODE_TEST_HOME = paths.isolatedHomeDir;
  env.OPENCODE_DISABLE_EXTERNAL_SKILLS = "true";
  env.OPENCODE_DISABLE_CLAUDE_CODE = "true";
  env.OPENCODE_CONFIG_DIR = paths.configDir;
  env.OPENCODE_CONFIG = paths.opencodeConfigPath;
  env.OPENCODE_DISABLE_PROJECT_CONFIG = "true";
  env.OPENCODE_DISABLE_AUTOUPDATE = "true";
  env.OPENCODE_DISABLE_TERMINAL_TITLE = "true";
  // Folder sementara khusus Nalar (tool-output OpenCode, temp Python, dll.).
  try {
    fs.mkdirSync(paths.tmpDir, { recursive: true });
  } catch {
    // startOpencode akan gagal dengan pesan jelas bila folder data tidak bisa ditulis
  }
  env.TEMP = paths.tmpDir;
  env.TMP = paths.tmpDir;
  env.TMPDIR = paths.tmpDir;
  env.OPENCODE_SERVER_USERNAME = HELPER_USERNAME;
  env.OPENCODE_SERVER_PASSWORD = config.password;
  env.NO_COLOR = "1";
  env.NALAR_HOME = paths.dataDir;
  env.NALAR_WORKSPACE = paths.workspaceDir;
  env.PYTHONIOENCODING = "utf-8";
  env.PYTHONUTF8 = "1";

  const prefixDirs: string[] = [];
  if (fs.existsSync(paths.venvPython)) {
    prefixDirs.push(path.dirname(paths.venvPython));
    env.VIRTUAL_ENV = paths.venvDir;
    env.NALAR_PYTHON = paths.venvPython;
  }
  if (fs.existsSync(paths.uvBinary)) {
    prefixDirs.push(paths.uvDir);
  }
  env.UV_PYTHON_INSTALL_DIR = paths.pythonInstallDir;
  env.UV_CACHE_DIR = paths.uvCacheDir;

  if (prefixDirs.length > 0) {
    const pathKey = Object.keys(env).find((key) => key.toLowerCase() === "path") ?? "PATH";
    const current = env[pathKey] ?? "";
    env[pathKey] = [...prefixDirs, current].filter(Boolean).join(path.delimiter);
  }
  return env;
}

export async function findFreePort(host = "127.0.0.1"): Promise<number> {
  return new Promise<number>((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, host, () => {
      const address = server.address();
      if (typeof address === "object" && address) {
        const port = address.port;
        server.close(() => resolve(port));
      } else {
        server.close(() => reject(new Error("Tidak bisa menentukan port bebas.")));
      }
    });
  });
}

export function basicAuthHeader(password: string, username: string = HELPER_USERNAME): string {
  return `Basic ${Buffer.from(`${username}:${password}`, "utf8").toString("base64")}`;
}

export interface HealthResult {
  ok: boolean;
  version?: string;
  status?: number;
}

export async function checkOpencodeHealth(
  baseUrl: string,
  password: string,
  timeoutMs = 2500,
): Promise<HealthResult> {
  try {
    const response = await fetch(`${baseUrl}/global/health`, {
      headers: { Authorization: basicAuthHeader(password), Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    if (!response.ok) return { ok: false, status: response.status };
    const data = (await response.json()) as { healthy?: boolean; version?: string };
    return {
      ok: data.healthy === true,
      version: typeof data.version === "string" ? data.version : undefined,
      status: response.status,
    };
  } catch {
    return { ok: false };
  }
}

const EXCLUDED_MODEL_PARTS = [
  "embed",
  "embedding",
  "whisper",
  "tts",
  "audio",
  "speech",
  "image",
  "video",
  "moderation",
  "rerank",
];

interface RawProviderModel {
  id?: string;
  name?: string;
  cost?: { input?: number; output?: number };
  capabilities?: { toolcall?: boolean; input?: { text?: boolean }; output?: { text?: boolean } };
  status?: string;
}

interface RawProvidersResponse {
  all?: Array<{ id?: string; models?: Record<string, RawProviderModel> }>;
}

/** Memilih model gratis yang bisa dipakai chat; tidak pernah memilih model berbayar. */
export function pickFreeModel(providers: RawProvidersResponse | null): EngineModel | null {
  if (!providers) return null;
  const provider = (providers.all ?? []).find((item) => item.id === "opencode");
  if (!provider?.models) return null;

  const candidates = Object.entries(provider.models)
    .map(([key, value]) => ({ ...value, id: value.id ?? key }))
    .filter((model) => {
      const id = (model.id ?? "").toLowerCase();
      return (
        model.cost?.input === 0 &&
        model.cost?.output === 0 &&
        model.capabilities?.toolcall === true &&
        model.capabilities?.input?.text === true &&
        model.capabilities?.output?.text === true &&
        model.status !== "deprecated" &&
        !EXCLUDED_MODEL_PARTS.some((part) => id.includes(part))
      );
    });

  if (candidates.length === 0) return null;

  const rank = (model: RawProviderModel & { id: string }) => {
    const id = model.id.toLowerCase();
    const preferred = PREFERRED_FREE_MODELS.findIndex((item) => item.endsWith(`/${id}`));
    if (preferred !== -1) return preferred;
    const freeSuffix = id.endsWith("-free") ? 100 : 200;
    return freeSuffix + (id.includes("flash") ? 0 : 10);
  };

  const chosen = [...candidates].sort((a, b) => rank(a as never) - rank(b as never))[0];
  if (!chosen || !chosen.id) return null;
  return {
    providerID: "opencode",
    modelID: chosen.id,
    name: chosen.name ?? chosen.id,
  };
}

export async function fetchFreeModel(
  baseUrl: string,
  password: string,
  timeoutMs = 8000,
): Promise<EngineModel | null> {
  try {
    const response = await fetch(`${baseUrl}/provider`, {
      headers: { Authorization: basicAuthHeader(password), Accept: "application/json" },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
    if (!response.ok) return null;
    return pickFreeModel((await response.json()) as RawProvidersResponse);
  } catch {
    return null;
  }
}

function trackOutput(
  stream: NodeJS.ReadableStream | null,
  logStream: fs.WriteStream,
  recentLines: string[],
): void {
  if (!stream) return;
  let buffer = "";
  stream.on("data", (chunk: Buffer | string) => {
    const text = chunk.toString();
    logStream.write(text);
    buffer += text;
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      recentLines.push(trimmed);
      if (recentLines.length > 60) recentLines.splice(0, recentLines.length - 60);
    }
  });
}

export interface StartOpencodeOptions {
  port?: number;
  log?: Logger;
  startupTimeoutMs?: number;
}

/**
 * Menyalakan `opencode serve` dengan konfigurasi terisolasi Nalar.
 * Port OpenCode dipilih dinamis dan dilaporkan lewat /status helper.
 */
export async function startOpencode(
  paths: NalarPaths,
  config: HelperConfig,
  options: StartOpencodeOptions = {},
): Promise<RunningEngine> {
  ensureDataDirs(paths);
  ensureWorkspaceDirs(paths);

  if (!fs.existsSync(paths.engineBinary)) {
    throw new NalarError(
      "OpenCode 1.19.6 belum terpasang. Jalankan “nalar-helper setup” terlebih dahulu.",
    );
  }

  const version = installedEngineVersion(paths);
  if (version !== OPENCODE_VERSION) {
    throw new NalarError(
      `Berkas OpenCode di ${paths.engineBinary} bukan versi ${OPENCODE_VERSION} (terbaca: ${version ?? "gagal dijalankan"}). Jalankan “nalar-helper setup --force”.`,
    );
  }

  const port = options.port ?? (await findFreePort());
  const host = "127.0.0.1";
  const baseUrl = `http://${host}:${port}`;
  const logPath = engineLogPath(paths);
  const logStream = fs.createWriteStream(logPath, { flags: "a" });
  logStream.write(
    `\n=== ${new Date().toISOString()} Nalar menyalakan OpenCode ${OPENCODE_VERSION} di ${baseUrl} ===\n`,
  );

  const args = [
    "serve",
    "--port",
    String(port),
    "--hostname",
    host,
    "--print-logs",
    "--log-level",
    "INFO",
  ];
  for (const origin of config.allowedOrigins) {
    args.push("--cors", origin);
  }

  const env = buildOpencodeEnv(paths, config);
  const child = spawn(paths.engineBinary, args, {
    cwd: paths.workspaceDir,
    env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  const recentLines: string[] = [];
  trackOutput(child.stdout, logStream, recentLines);
  trackOutput(child.stderr, logStream, recentLines);

  const engine: RunningEngine = {
    child,
    port,
    url: baseUrl,
    version: OPENCODE_VERSION,
    startedAt: new Date().toISOString(),
    exited: false,
    exitCode: null,
    exitSignal: null,
    recentLines,
    logStream,
    waitForExit: Promise.resolve(),
  };

  let resolveExit!: () => void;
  engine.waitForExit = new Promise<void>((resolve) => {
    resolveExit = resolve;
  });

  child.once("error", (error) => {
    engine.exited = true;
    recentLines.push(`Gagal menjalankan OpenCode: ${error.message}`);
    options.log?.error(`OpenCode gagal dijalankan: ${error.message}`);
    resolveExit();
  });
  child.once("exit", (code, signal) => {
    engine.exited = true;
    engine.exitCode = code;
    engine.exitSignal = signal;
    options.log?.debug(`Proses OpenCode berhenti (kode ${code ?? "-"}, sinyal ${signal ?? "-"}).`);
    resolveExit();
  });

  const timeoutMs = options.startupTimeoutMs ?? 60_000;
  const started = Date.now();
  let lastHealth: HealthResult = { ok: false };
  while (Date.now() - started < timeoutMs) {
    if (engine.exited) {
      throw new NalarError(
        `OpenCode berhenti saat mulai dijalankan (kode ${engine.exitCode ?? "-"}).\n${recentLines.slice(-8).join("\n")}`,
      );
    }
    lastHealth = await checkOpencodeHealth(baseUrl, config.password, 1500);
    if (lastHealth.ok) break;
    await new Promise((resolve) => setTimeout(resolve, 350));
  }

  if (!lastHealth.ok) {
    await stopEngine(engine);
    throw new NalarError(
      `OpenCode tidak siap dalam ${Math.round(timeoutMs / 1000)} detik. Periksa log di ${logPath}.\n${recentLines.slice(-8).join("\n")}`,
    );
  }

  engine.version = lastHealth.version ?? OPENCODE_VERSION;
  const waited = ((Date.now() - started) / 1000).toFixed(1);
  options.log?.info(
    `OpenCode ${engine.version} berjalan di ${baseUrl} (${waited} detik, ${config.allowedOrigins.length} origin CORS).`,
  );
  return engine;
}

/** Menghentikan proses OpenCode beserta anak prosesnya. */
export async function stopEngine(engine: RunningEngine | null | undefined): Promise<void> {
  if (!engine) return;
  const { child } = engine;

  if (!engine.exited && child.pid) {
    if (process.platform === "win32") {
      spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
      });
      await Promise.race([
        engine.waitForExit,
        new Promise<void>((resolve) => setTimeout(resolve, 3000)),
      ]);
    } else {
      try {
        child.kill("SIGTERM");
      } catch {
        // proses mungkin sudah berhenti
      }
      const exitedGracefully = await Promise.race([
        engine.waitForExit.then(() => true),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 2500)),
      ]);
      if (!exitedGracefully) {
        try {
          child.kill("SIGKILL");
        } catch {
          // abaikan
        }
        await Promise.race([
          engine.waitForExit,
          new Promise<void>((resolve) => setTimeout(resolve, 2000)),
        ]);
      }
    }
  }

  await new Promise<void>((resolve) => {
    try {
      engine.logStream.end(() => resolve());
    } catch {
      resolve();
    }
    setTimeout(resolve, 800);
  });
}

export async function refreshEngineHealth(
  engine: RunningEngine,
  password: string,
): Promise<{ running: boolean; version: string | null }> {
  if (engine.exited) return { running: false, version: null };
  const health = await checkOpencodeHealth(engine.url, password, 1800);
  if (health.ok) {
    if (health.version) engine.version = health.version;
    return { running: true, version: engine.version };
  }
  return { running: false, version: engine.exited ? null : engine.version };
}
