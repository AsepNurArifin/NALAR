import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { OPENCODE_VERSION } from "./constants.js";

export interface NalarPaths {
  platform: NodeJS.Platform;
  dataDir: string;
  isolatedHomeDir: string;
  tmpDir: string;
  workspaceDir: string;
  workspaceName: string;
  configDir: string;
  opencodeConfigPath: string;
  helperConfigPath: string;
  xdgDataDir: string;
  xdgConfigDir: string;
  xdgStateDir: string;
  xdgCacheDir: string;
  engineRoot: string;
  engineDir: string;
  engineBinary: string;
  downloadsDir: string;
  logsDir: string;
  runDir: string;
  pythonDir: string;
  uvDir: string;
  uvBinary: string;
  pythonInstallDir: string;
  venvDir: string;
  venvPython: string;
  uvCacheDir: string;
  extractScriptPath: string;
}

export function isWindows(platform: NodeJS.Platform = process.platform): boolean {
  return platform === "win32";
}

function homeDir(env: NodeJS.ProcessEnv): string {
  return env.USERPROFILE || env.HOME || os.homedir();
}

/**
 * Semua data Nalar dipisahkan dari instalasi OpenCode lain di laptop.
 * - Windows: data di %LOCALAPPDATA%\Nalar, folder kerja di Dokumen\Nalar.
 * - macOS/Linux: data di ~/.local/share/nalar (atau XDG_DATA_HOME), folder kerja di ~/Nalar.
 */
export function resolvePaths(env: NodeJS.ProcessEnv = process.env): NalarPaths {
  const platform = process.platform;
  const home = homeDir(env);

  const dataDir = path.resolve(
    env.NALAR_HOME?.trim() ||
      (isWindows(platform)
        ? path.join(env.LOCALAPPDATA || path.join(home, "AppData", "Local"), "Nalar")
        : path.join(env.XDG_DATA_HOME || path.join(home, ".local", "share"), "nalar")),
  );

  const workspaceDir = path.resolve(
    env.NALAR_WORKSPACE?.trim() ||
      (isWindows(platform) ? path.join(home, "Documents", "Nalar") : path.join(home, "Nalar")),
  );

  const configDir = path.join(dataDir, "config");
  const engineRoot = path.join(dataDir, "engine");
  const engineDir = path.join(engineRoot, "opencode", OPENCODE_VERSION);
  const downloadsDir = path.join(engineRoot, "downloads");
  const pythonDir = path.join(dataDir, "python");
  const uvDir = path.join(pythonDir, "uv");
  const venvDir = path.join(pythonDir, "venv");
  const win = isWindows(platform);

  return {
    platform,
    dataDir,
    // OPENCODE_TEST_HOME milik OpenCode 1.19.6: mengarahkan scan folder
    // ~/.opencode dan skill global ke folder kosong milik Nalar, bukan folder
    // pengguna. Lihat ConfigPaths.directories & Skill.discoverSkills.
    isolatedHomeDir: path.join(dataDir, "home"),
    // Dipakai sebagai TEMP/TMP proses OpenCode agar Global.Path.tmp
    // (folder tool-output) juga berada di dalam data Nalar.
    tmpDir: path.join(dataDir, "tmp"),
    workspaceDir,
    workspaceName: path.basename(workspaceDir) || "Nalar",
    configDir,
    opencodeConfigPath: path.join(configDir, "opencode.json"),
    helperConfigPath: path.join(dataDir, "helper.json"),
    xdgDataDir: path.join(dataDir, "xdg", "data"),
    xdgConfigDir: path.join(dataDir, "xdg", "config"),
    xdgStateDir: path.join(dataDir, "xdg", "state"),
    xdgCacheDir: path.join(dataDir, "xdg", "cache"),
    engineRoot,
    engineDir,
    engineBinary: path.join(engineDir, win ? "opencode.exe" : "opencode"),
    downloadsDir,
    logsDir: path.join(dataDir, "logs"),
    runDir: path.join(dataDir, "run"),
    pythonDir,
    uvDir,
    uvBinary: path.join(uvDir, win ? "uv.exe" : "uv"),
    pythonInstallDir: path.join(pythonDir, "interpreters"),
    venvDir,
    venvPython: path.join(venvDir, win ? "Scripts" : "bin", win ? "python.exe" : "python"),
    uvCacheDir: path.join(pythonDir, "uv-cache"),
    extractScriptPath: path.join(pythonDir, "extract_docs.py"),
  };
}

export function ensureDataDirs(paths: NalarPaths): void {
  const dirs = [
    paths.dataDir,
    paths.isolatedHomeDir,
    paths.tmpDir,
    paths.configDir,
    paths.downloadsDir,
    paths.logsDir,
    paths.runDir,
    paths.xdgDataDir,
    paths.xdgConfigDir,
    paths.xdgStateDir,
    paths.xdgCacheDir,
    paths.pythonDir,
    paths.engineRoot,
  ];
  for (const dir of dirs) fs.mkdirSync(dir, { recursive: true });
}

export function ensureWorkspaceDirs(paths: NalarPaths): void {
  for (const dir of [paths.workspaceDir, "uploads", "outputs", "projects"]) {
    fs.mkdirSync(dir === paths.workspaceDir ? dir : path.join(paths.workspaceDir, dir), {
      recursive: true,
    });
  }
}

export function runtimeFilePath(paths: NalarPaths): string {
  return path.join(paths.runDir, "runtime.json");
}

export function engineLogPath(paths: NalarPaths): string {
  return path.join(paths.logsDir, "opencode.log");
}

export function helperLogPath(paths: NalarPaths): string {
  return path.join(paths.logsDir, "helper.log");
}
