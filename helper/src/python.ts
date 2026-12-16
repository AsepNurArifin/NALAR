import { execFile, execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

import {
  PYTHON_PACKAGES,
  PYTHON_SERIES,
  UV_VERSION,
} from "./constants.js";
import { downloadFile, extractArchive, findFileRecursive } from "./download.js";
import { NalarError, errorMessage } from "./errors.js";
import type { Logger } from "./logger.js";
import { ensureDataDirs, type NalarPaths } from "./paths.js";

const execFileAsync = promisify(execFile);

export interface PythonStatus {
  available: boolean;
  version: string | null;
  detail?: string;
  packages?: Record<string, string>;
}

export function uvAssetCandidates(
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
): string[] {
  if (platform === "win32") {
    return arch === "arm64"
      ? ["uv-aarch64-pc-windows-msvc.zip"]
      : ["uv-x86_64-pc-windows-msvc.zip"];
  }
  if (platform === "darwin") {
    return arch === "arm64"
      ? ["uv-aarch64-apple-darwin.tar.gz"]
      : ["uv-x86_64-apple-darwin.tar.gz"];
  }
  if (platform === "linux") {
    return arch === "arm64"
      ? ["uv-aarch64-unknown-linux-gnu.tar.gz"]
      : ["uv-x86_64-unknown-linux-gnu.tar.gz"];
  }
  throw new NalarError(`Platform ${platform}/${arch} belum didukung untuk pemasangan uv.`);
}

function uvReleaseUrl(asset: string): string {
  return `https://github.com/astral-sh/uv/releases/download/${UV_VERSION}/${asset}`;
}

function cleanUvEnv(paths: NalarPaths, baseEnv: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...baseEnv };
  delete env.VIRTUAL_ENV;
  delete env.PYTHONHOME;
  delete env.PYTHONPATH;
  env.UV_PYTHON_INSTALL_DIR = paths.pythonInstallDir;
  env.UV_CACHE_DIR = paths.uvCacheDir;
  env.UV_TOOL_DIR = path.join(paths.pythonDir, "uv-tools");
  env.UV_TOOL_BIN_DIR = path.join(paths.pythonDir, "uv-tools", "bin");
  env.UV_NO_MODIFY_PATH = "1";
  env.UV_LINK_MODE = "copy";
  env.UV_NO_PROGRESS = "1";
  env.PYTHONIOENCODING = "utf-8";
  env.PYTHONUTF8 = "1";
  return env;
}

export function readUvVersion(paths: NalarPaths): string | null {
  if (!fs.existsSync(paths.uvBinary)) return null;
  try {
    const result = spawnSyncText(paths.uvBinary, ["--version"], cleanUvEnv(paths));
    const match = `${result}\n`.match(/uv\s+(\d+\.\d+\.\d+)/i);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

function spawnSyncText(command: string, args: string[], env: NodeJS.ProcessEnv): string {
  // execFileSync sinkron hanya untuk pemeriksaan versi yang sangat cepat.
  return execFileSync(command, args, {
    encoding: "utf8",
    env,
    timeout: 15_000,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function runCommand(
  command: string,
  args: string[],
  options: {
    env: NodeJS.ProcessEnv;
    cwd?: string;
    log?: Logger;
    label: string;
    timeoutMs?: number;
  },
): Promise<void> {
  const timeoutMs = options.timeoutMs ?? 15 * 60 * 1000;
  return new Promise((resolve, reject) => {
    options.log?.info(`${options.label}…`);
    const child = spawn(command, args, {
      env: options.env,
      cwd: options.cwd,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    const lines: string[] = [];
    const collect = (chunk: Buffer | string) => {
      const text = chunk.toString();
      for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim();
        if (!line) continue;
        lines.push(line);
        if (lines.length > 120) lines.shift();
        options.log?.debug(`  [uv] ${line}`);
      }
    };
    child.stdout?.on("data", collect);
    child.stderr?.on("data", collect);

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill("SIGKILL");
      } catch {
        // abaikan
      }
    }, timeoutMs);

    child.once("error", (error) => {
      clearTimeout(timer);
      reject(new NalarError(`${options.label} gagal: ${error.message}`));
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      if (timedOut) {
        reject(new NalarError(`${options.label} melebihi batas waktu ${Math.round(timeoutMs / 60000)} menit.`));
        return;
      }
      if (code !== 0) {
        reject(
          new NalarError(
            `${options.label} gagal (kode ${code ?? "-"}).\n${lines.slice(-10).join("\n")}`,
          ),
        );
        return;
      }
      resolve();
    });
  });
}

async function ensureUv(paths: NalarPaths, log?: Logger, force = false): Promise<void> {
  if (!force) {
    const version = readUvVersion(paths);
    if (version === UV_VERSION) return;
  }

  fs.mkdirSync(paths.uvDir, { recursive: true });
  const errors: string[] = [];
  for (const asset of uvAssetCandidates()) {
    const archivePath = path.join(paths.downloadsDir, asset);
    const tempDir = path.join(
      paths.pythonDir,
      `.uv-tmp-${crypto.randomBytes(4).toString("hex")}`,
    );
    try {
      fs.rmSync(tempDir, { recursive: true, force: true });
      fs.mkdirSync(tempDir, { recursive: true });
      log?.info(`Mengunduh uv ${UV_VERSION} (pengelola Python portabel)…`);
      await downloadFile(uvReleaseUrl(asset), archivePath, { log, label: `uv ${UV_VERSION}` });
      await extractArchive(archivePath, tempDir);
      const found = findFileRecursive(tempDir, [
        process.platform === "win32" ? "uv.exe" : "uv",
        "uv",
      ]);
      if (!found) throw new NalarError("Berkas uv tidak ditemukan di dalam arsip.");
      fs.copyFileSync(found, paths.uvBinary);
      if (process.platform !== "win32") fs.chmodSync(paths.uvBinary, 0o755);
      fs.rmSync(archivePath, { force: true });
      fs.rmSync(tempDir, { recursive: true, force: true });
      const version = readUvVersion(paths);
      if (version !== UV_VERSION) {
        throw new NalarError(`uv yang terpasang melaporkan versi ${version ?? "tidak diketahui"}.`);
      }
      log?.info(`uv ${UV_VERSION} siap di ${paths.uvBinary}`);
      return;
    } catch (cause) {
      errors.push(`${asset}: ${errorMessage(cause)}`);
      try {
        fs.rmSync(tempDir, { recursive: true, force: true });
        fs.rmSync(archivePath, { force: true });
      } catch {
        // abaikan
      }
    }
  }
  throw new NalarError(
    `Gagal memasang uv ${UV_VERSION}.\n${errors.join("\n")}`,
  );
}

export const EXTRACT_SCRIPT = `# Nalar document text extractor (dibuat otomatis oleh web-opencode-helper)
import csv
import json
import os
import sys

def write_output(output_path, text):
    parent = os.path.dirname(os.path.abspath(output_path))
    if parent:
        os.makedirs(parent, exist_ok=True)
    with open(output_path, "w", encoding="utf-8", newline="\\n") as handle:
        handle.write(text)

def truncate(text, limit):
    text = text.replace("\\x00", "")
    if len(text) > limit:
        return text[:limit] + "\\n\\n[Terpotong: hanya %d karakter pertama yang disimpan.]\\n" % limit
    return text

def extract_pdf(path, limit):
    from pypdf import PdfReader
    reader = PdfReader(path)
    if reader.is_encrypted:
        try:
            reader.decrypt("")
        except Exception:
            raise RuntimeError("PDF terkunci password sehingga teksnya tidak bisa dibaca")
    total_pages = len(reader.pages)
    parts = []
    used = 0
    max_pages = min(total_pages, 150)
    for index in range(max_pages):
        try:
            page_text = reader.pages[index].extract_text() or ""
        except Exception as exc:
            page_text = "[Halaman %d gagal dibaca: %s]" % (index + 1, exc)
        page_text = page_text.strip()
        if page_text:
            block = "--- Halaman %d ---\\n%s" % (index + 1, page_text)
            parts.append(block)
            used += len(block)
            if used > limit:
                break
    header = "Dokumen PDF: %s (%d halaman)\\n\\n" % (os.path.basename(path), total_pages)
    if max_pages < total_pages:
        header += "[Hanya %d halaman pertama yang dibaca.]\\n\\n" % max_pages
    return header + "\\n\\n".join(parts)

def extract_docx(path, limit):
    from docx import Document
    document = Document(path)
    blocks = []
    for paragraph in document.paragraphs:
        text = paragraph.text.strip()
        if text:
            blocks.append(text)
    for table_index, table in enumerate(document.tables, start=1):
        rows = []
        for row in table.rows:
            cells = [" ".join(cell.text.split()) for cell in row.cells]
            if any(cells):
                rows.append(" | ".join(cells))
        if rows:
            blocks.append("\\n[Tabel %d]\\n%s" % (table_index, "\\n".join(rows)))
        if sum(len(item) for item in blocks) > limit:
            break
    return "Dokumen Word: %s\\n\\n%s" % (os.path.basename(path), "\\n\\n".join(blocks))

def extract_xlsx(path, limit):
    import openpyxl
    workbook = openpyxl.load_workbook(path, read_only=True, data_only=True)
    blocks = []
    sheet_names = workbook.sheetnames
    for sheet_name in sheet_names[:15]:
        sheet = workbook[sheet_name]
        rows = []
        max_row = sheet.max_row or 0
        max_column = sheet.max_column or 0
        for row_index, row in enumerate(sheet.iter_rows(values_only=True)):
            if row_index >= 40:
                break
            values = []
            for value in row[:30]:
                if value is None:
                    values.append("")
                else:
                    values.append(str(value).replace("\\n", " ").strip())
            if any(values):
                rows.append("\\t".join(values))
        blocks.append("## Lembar: %s (%d baris x %d kolom)\\n%s" % (sheet_name, max_row, max_column, "\\n".join(rows) if rows else "(kosong)"))
        if sum(len(item) for item in blocks) > limit:
            break
    try:
        workbook.close()
    except Exception:
        pass
    header = "Buku kerja Excel: %s\\nLembar: %s\\n[Ringkasan: maksimal 40 baris pertama per lembar. Gunakan pandas untuk analisis lengkap.]\\n\\n" % (
        os.path.basename(path), ", ".join(sheet_names)
    )
    return header + "\\n\\n".join(blocks)

def extract_csv(path, limit, tsv=False):
    raw = open(path, "rb").read(131072)
    if raw.startswith(b"\\xef\\xbb\\xbf"):
        raw = raw[3:]
    try:
        sample = raw.decode("utf-8")
        encoding = "utf-8-sig"
    except UnicodeDecodeError:
        sample = raw.decode("latin-1", errors="replace")
        encoding = "latin-1"
    delimiter = "\\t" if tsv else ","
    if not tsv:
        try:
            delimiter = csv.Sniffer().sniff(sample, delimiters=",;\\t|").delimiter
        except Exception:
            delimiter = ","
    rows = []
    with open(path, "r", encoding=encoding, errors="replace", newline="") as handle:
        reader = csv.reader(handle, delimiter=delimiter)
        for index, row in enumerate(reader):
            if index >= 120:
                break
            values = [cell.replace("\\n", " ").strip() for cell in row[:40]]
            if any(values):
                rows.append("\\t".join(values))
    header = "Data CSV: %s (pemisah: %s)\\n[Contoh: maksimal 120 baris pertama dan 40 kolom pertama. Gunakan pandas untuk analisis lengkap.]\\n\\n" % (
        os.path.basename(path), "tab" if delimiter == "\\t" else delimiter
    )
    return header + "\\n".join(rows)

def main():
    if len(sys.argv) < 3:
        sys.stderr.write("pemakaian: extract_docs.py <input> <output> [batas_karakter]\\n")
        sys.exit(2)
    input_path = sys.argv[1]
    output_path = sys.argv[2]
    limit = int(sys.argv[3]) if len(sys.argv) > 3 else 120000
    ext = os.path.splitext(input_path)[1].lower()
    try:
        if ext == ".pdf":
            text = extract_pdf(input_path, limit)
        elif ext == ".docx":
            text = extract_docx(input_path, limit)
        elif ext in (".xlsx", ".xlsm"):
            text = extract_xlsx(input_path, limit)
        elif ext == ".csv":
            text = extract_csv(input_path, limit, tsv=False)
        elif ext == ".tsv":
            text = extract_csv(input_path, limit, tsv=True)
        else:
            sys.stderr.write("format tidak didukung: %s\\n" % ext)
            sys.exit(4)
        text = truncate(text.strip(), limit)
        if not text.strip():
            sys.stderr.write("tidak ada teks yang bisa diambil dari berkas\\n")
            sys.exit(3)
        write_output(output_path, text + "\\n")
        print(json.dumps({"ok": True, "chars": len(text)}))
    except SystemExit:
        raise
    except Exception as exc:
        sys.stderr.write("%s: %s\\n" % (type(exc).__name__, exc))
        sys.exit(1)

if __name__ == "__main__":
    main()
`;

export function writeExtractScript(paths: NalarPaths): void {
  fs.mkdirSync(path.dirname(paths.extractScriptPath), { recursive: true });
  fs.writeFileSync(paths.extractScriptPath, EXTRACT_SCRIPT, "utf8");
}

export async function checkPython(paths: NalarPaths): Promise<PythonStatus> {
  if (!fs.existsSync(paths.venvPython)) {
    return { available: false, version: null, detail: "Python portabel belum terpasang." };
  }
  const script = [
    "import json, platform",
    "info = {'version': platform.python_version()}",
    "import pandas, openpyxl, pypdf, docx",
    "info['pandas'] = getattr(pandas, '__version__', '?')",
    "info['openpyxl'] = getattr(openpyxl, '__version__', '?')",
    "info['pypdf'] = getattr(pypdf, '__version__', '?')",
    "print(json.dumps(info))",
  ].join("\n");
  try {
    const { stdout } = await execFileAsync(paths.venvPython, ["-X", "utf8", "-c", script], {
      encoding: "utf8",
      timeout: 20_000,
      windowsHide: true,
      env: {
        ...process.env,
        PYTHONIOENCODING: "utf-8",
        PYTHONUTF8: "1",
        VIRTUAL_ENV: paths.venvDir,
      },
      maxBuffer: 1024 * 1024,
    });
    const line = stdout
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean)
      .pop();
    if (!line) throw new Error("tidak ada keluaran");
    const info = JSON.parse(line) as {
      version: string;
      pandas: string;
      openpyxl: string;
      pypdf: string;
    };
    return {
      available: true,
      version: `Python ${info.version}`,
      detail: `pandas ${info.pandas} · openpyxl ${info.openpyxl} · pypdf ${info.pypdf} · python-docx`,
      packages: { pandas: info.pandas, openpyxl: info.openpyxl, pypdf: info.pypdf },
    };
  } catch (cause) {
    const message =
      (cause as { stderr?: string }).stderr?.toString().trim() ||
      errorMessage(cause).split(/\r?\n/).pop() ||
      "gagal menjalankan Python";
    return { available: false, version: null, detail: message };
  }
}

export interface InstallPythonOptions {
  force?: boolean;
  log?: Logger;
}

/** Memasang uv portabel, Python 3.13 terkelola, dan paket pandas/openpyxl/pypdf/python-docx. */
export async function installPython(
  paths: NalarPaths,
  options: InstallPythonOptions = {},
): Promise<PythonStatus> {
  ensureDataDirs(paths);
  writeExtractScript(paths);

  if (!options.force) {
    const existing = await checkPython(paths);
    if (existing.available) {
      options.log?.info(
        `Python portabel sudah siap (${existing.version}; ${existing.detail ?? ""}).`,
      );
      return existing;
    }
  }

  await ensureUv(paths, options.log, options.force);
  const env = cleanUvEnv(paths);
  const uv = paths.uvBinary;

  await runCommand(
    uv,
    [
      "--no-config",
      "python",
      "install",
      PYTHON_SERIES,
      "--install-dir",
      paths.pythonInstallDir,
      "--cache-dir",
      paths.uvCacheDir,
      "--no-bin",
      "--no-registry",
    ],
    {
      env,
      log: options.log,
      label: `Memasang Python ${PYTHON_SERIES} portabel`,
    },
  );

  if (fs.existsSync(paths.venvDir)) {
    fs.rmSync(paths.venvDir, { recursive: true, force: true });
  }

  await runCommand(
    uv,
    [
      "--no-config",
      "venv",
      paths.venvDir,
      "--python",
      PYTHON_SERIES,
      "--managed-python",
      "--clear",
    ],
    {
      env,
      log: options.log,
      label: "Membuat lingkungan Python Nalar",
    },
  );

  await runCommand(
    uv,
    [
      "--no-config",
      "pip",
      "install",
      "--python",
      paths.venvPython,
      "--cache-dir",
      paths.uvCacheDir,
      ...PYTHON_PACKAGES,
    ],
    {
      env,
      log: options.log,
      label: "Memasang pandas, openpyxl, pypdf, dan python-docx",
      timeoutMs: 20 * 60 * 1000,
    },
  );

  const status = await checkPython(paths);
  if (!status.available) {
    throw new NalarError(
      `Python portabel selesai dipasang tetapi gagal diperiksa: ${status.detail ?? "tidak diketahui"}`,
    );
  }
  options.log?.info(`Python portabel siap: ${status.version} (${status.detail ?? ""}).`);
  return status;
}

const EXTRACTABLE_EXTENSIONS = new Set(["pdf", "docx", "xlsx", "xlsm", "csv", "tsv"]);

export function needsTextExtraction(filename: string): boolean {
  const ext = filename.toLowerCase().split(".").pop() ?? "";
  return EXTRACTABLE_EXTENSIONS.has(ext);
}

export interface ExtractionResult {
  ok: boolean;
  empty?: boolean;
  warning?: string;
}

/** Mengambil teks dari PDF/DOCX/XLSX/CSV memakai Python portabel Nalar. */
export async function extractDocumentText(
  paths: NalarPaths,
  inputPath: string,
  outputPath: string,
  maxChars = 120_000,
): Promise<ExtractionResult> {
  if (!fs.existsSync(paths.venvPython)) {
    return {
      ok: false,
      warning:
        "Python portabel belum terpasang, jadi teks berkas belum diekstrak. Jalankan “nalar-helper setup”.",
    };
  }
  if (!fs.existsSync(paths.extractScriptPath)) writeExtractScript(paths);
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  try {
    await execFileAsync(
      paths.venvPython,
      ["-X", "utf8", paths.extractScriptPath, inputPath, outputPath, String(maxChars)],
      {
        encoding: "utf8",
        timeout: 90_000,
        windowsHide: true,
        maxBuffer: 2 * 1024 * 1024,
        env: {
          ...process.env,
          PYTHONIOENCODING: "utf-8",
          PYTHONUTF8: "1",
          VIRTUAL_ENV: paths.venvDir,
        },
      },
    );
    if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
      return { ok: false, empty: true, warning: "Tidak ada teks yang bisa diambil dari berkas ini." };
    }
    return { ok: true };
  } catch (cause) {
    const exitCode = (cause as { code?: number | string }).code;
    const stderr =
      (cause as { stderr?: string }).stderr?.toString().trim().split(/\r?\n/).filter(Boolean).pop() ??
      "";
    if (exitCode === 3) {
      return {
        ok: false,
        empty: true,
        warning: "Tidak ada teks yang bisa diambil (kemungkinan PDF hasil pindai atau berkas kosong).",
      };
    }
    return {
      ok: false,
      warning: `Teks belum bisa diekstrak otomatis (${stderr || errorMessage(cause)}). Berkas asli tetap tersimpan dan bisa dibaca langsung.`,
    };
  }
}
