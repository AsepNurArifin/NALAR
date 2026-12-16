import fs from "node:fs";
import path from "node:path";

import { NalarError } from "./errors.js";
import type { NalarPaths } from "./paths.js";
import { fileKind, type FileKind } from "./security.js";

export interface WorkspaceFile {
  name: string;
  path: string;
  dir: "outputs" | "projects" | "uploads" | "root";
  size: number;
  mtime: number;
  kind: FileKind;
}

export interface WorkspaceFilesResult {
  files: WorkspaceFile[];
  truncated: boolean;
}

const MAX_VISITED = 8000;
const SKIP_DIRS = new Set(["node_modules", "__pycache__", ".git", ".venv", "venv", ".next"]);

export interface ListFilesOptions {
  since?: number;
  limit?: number;
}

/** Mendaftar berkas di folder kerja (outputs, projects, uploads, dan berkas root). */
export function listWorkspaceFiles(
  paths: NalarPaths,
  options: ListFilesOptions = {},
): WorkspaceFilesResult {
  const workspace = paths.workspaceDir;
  const since = typeof options.since === "number" && options.since > 0 ? options.since : 0;
  const rawLimit = options.limit ?? 30;
  const limit = Math.max(1, Math.min(200, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 30));
  const collected: WorkspaceFile[] = [];
  let visited = 0;
  let hitVisitLimit = false;

  const consider = (absolute: string, relative: string, dir: WorkspaceFile["dir"]) => {
    let stat: fs.Stats;
    try {
      stat = fs.lstatSync(absolute);
    } catch {
      return;
    }
    if (!stat.isFile() || stat.isSymbolicLink()) return;
    const name = path.basename(absolute);
    if (stat.size <= 0 && dir === "uploads") return;
    const mtime = Math.round(stat.mtimeMs);
    if (since > 0 && mtime < since) return;
    collected.push({
      name,
      path: relative,
      dir,
      size: stat.size,
      mtime,
      kind: fileKind(name),
    });
  };

  const walk = (absoluteDir: string, relativeDir: string, top: WorkspaceFile["dir"]) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(absoluteDir, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (visited >= MAX_VISITED) {
        hitVisitLimit = true;
        return;
      }
      visited += 1;
      if (entry.name.startsWith(".") || entry.name.startsWith("~$")) continue;
      if (entry.isSymbolicLink()) continue;
      const absolute = path.join(absoluteDir, entry.name);
      const relative = `${relativeDir}/${entry.name}`;
      if (entry.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        walk(absolute, relative, top);
      } else if (entry.isFile()) {
        consider(absolute, relative, top);
      }
    }
  };

  for (const top of ["outputs", "projects", "uploads"] as const) {
    const absoluteDir = path.join(workspace, top);
    if (fs.existsSync(absoluteDir)) walk(absoluteDir, top, top);
  }

  // Berkas di akar folder kerja (misalnya PANDUAN.txt) tidak masuk folder hasil,
  // tetapi tetap dilaporkan dengan dir "root".
  try {
    for (const entry of fs.readdirSync(workspace, { withFileTypes: true })) {
      if (visited >= MAX_VISITED) break;
      if (!entry.isFile() || entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
      visited += 1;
      consider(path.join(workspace, entry.name), entry.name, "root");
    }
  } catch {
    // folder kerja mungkin belum ada
  }

  collected.sort((a, b) => b.mtime - a.mtime || a.name.localeCompare(b.name));
  const files = collected.slice(0, limit);
  return { files, truncated: collected.length > limit || hitVisitLimit };
}

const GUIDE_LINES = [
  "NALAR — RUANG BERPIKIR DI LAPTOPMU",
  "===================================",
  "",
  "Folder ini adalah folder kerja Nalar. Semua file yang kamu lampirkan dan",
  "semua hasil karya Nalar tersimpan di sini, di laptopmu sendiri.",
  "",
  "Folder:",
  "  uploads   Berkas yang kamu lampirkan lewat web (berkas asli tidak diubah).",
  "  outputs   Laporan, tabel Excel, CSV, atau ringkasan hasil olah data.",
  "  projects  Halaman web dan script yang dibuat Nalar.",
  "",
  "Pemakaian sehari-hari:",
  "  1. Klik dua kali mulai.bat (Windows) atau jalankan: nalar-helper start",
  "  2. Buka alamat web Nalar di Chrome atau Edge.",
  "  3. Masukkan password Nalar. Lihat password kapan saja dengan:",
  "       nalar-helper login",
  "  4. Jika browser meminta izin akses jaringan lokal, pilih Izinkan.",
  "",
  "Jika alamat web Nalar berubah (misalnya setelah deploy ke Vercel):",
  "  nalar-helper allow https://alamat-baru.vercel.app",
  "  lalu tutup jendela helper dan klik dua kali mulai.bat lagi.",
  "",
  "Jangan tutup jendela helper selama memakai Nalar.",
  "Password dan data Nalar tidak pernah dikirim ke Vercel.",
  "",
];

export function writeWorkspaceGuide(paths: NalarPaths): string {
  fs.mkdirSync(paths.workspaceDir, { recursive: true });
  const filePath = path.join(paths.workspaceDir, "PANDUAN.txt");
  const eol = process.platform === "win32" ? "\r\n" : "\n";
  fs.writeFileSync(filePath, GUIDE_LINES.join(eol), "utf8");
  return filePath;
}

const MULAI_BAT = [
  "@echo off",
  "chcp 65001 >nul",
  "title Nalar",
  "echo.",
  "echo  Nalar - ruang berpikir di laptopmu",
  "echo  Menyiapkan helper... jangan tutup jendela ini.",
  "echo.",
  "where nalar-helper >nul 2>nul",
  "if errorlevel 1 (",
  "  echo  Perintah \"nalar-helper\" belum ditemukan.",
  "  echo  Pasang dulu di Command Prompt:  npm install -g web-opencode-helper",
  "  echo.",
  "  pause",
  "  exit /b 1",
  ")",
  "call nalar-helper start",
  "if errorlevel 1 (",
  "  echo.",
  "  echo  Nalar berhenti dengan kesalahan. Lihat pesan di atas.",
  "  echo.",
  "  pause",
  ")",
  "",
].join("\r\n");

/** Membuat pintasan mulai.bat di folder kerja (khusus Windows). */
export function writeMulaiBat(paths: NalarPaths): string | null {
  if (process.platform !== "win32") return null;
  fs.mkdirSync(paths.workspaceDir, { recursive: true });
  const filePath = path.join(paths.workspaceDir, "mulai.bat");
  fs.writeFileSync(filePath, MULAI_BAT, "utf8");
  return filePath;
}

export interface RuntimeRecord {
  helperPort: number;
  helperUrl: string;
  opencodePort: number;
  opencodeUrl: string;
  pid: number;
  startedAt: string;
  webUrl: string | null;
}

export function writeRuntimeRecord(runFilePath: string, record: RuntimeRecord): void {
  fs.mkdirSync(path.dirname(runFilePath), { recursive: true });
  fs.writeFileSync(runFilePath, `${JSON.stringify(record, null, 2)}\n`, "utf8");
}

export function readRuntimeRecord(runFilePath: string): RuntimeRecord | null {
  try {
    const parsed = JSON.parse(fs.readFileSync(runFilePath, "utf8")) as RuntimeRecord;
    if (!parsed || typeof parsed.helperUrl !== "string") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function removeRuntimeRecord(runFilePath: string): void {
  try {
    fs.rmSync(runFilePath, { force: true });
  } catch {
    // abaikan
  }
}

export function assertWorkspaceSubdir(paths: NalarPaths, subdir: string): string {
  const safe = subdir.replace(/[^a-z0-9-]/gi, "");
  if (!safe) throw new NalarError("Nama folder tidak valid.");
  const dir = path.join(paths.workspaceDir, safe);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}
