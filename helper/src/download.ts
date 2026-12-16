import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import spawn from "cross-spawn";
import extractZip from "extract-zip";

import { NalarError, errorMessage } from "./errors.js";
import type { Logger } from "./logger.js";

export interface DownloadOptions {
  connections?: number;
  chunkSize?: number;
  log?: Logger;
  label?: string;
  onProgress?: (received: number, total: number) => void;
}

const USER_AGENT = "nalar-helper/0.1.0 (+https://github.com/anomalyco/opencode)";

function formatMegabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function probe(url: string): Promise<{
  finalUrl: string;
  total: number | null;
  supportsRange: boolean;
}> {
  const response = await fetch(url, {
    headers: {
      Range: "bytes=0-0",
      "User-Agent": USER_AGENT,
      "Accept-Encoding": "identity",
    },
    redirect: "follow",
    signal: AbortSignal.timeout(30_000),
  });

  if (response.status === 206) {
    const contentRange = response.headers.get("content-range") ?? "";
    const total = Number(contentRange.split("/").pop());
    await response.body?.cancel().catch(() => undefined);
    if (!Number.isFinite(total) || total <= 0) {
      throw new NalarError("Server unduhan tidak memberi ukuran berkas.");
    }
    return { finalUrl: response.url || url, total, supportsRange: true };
  }

  if (response.ok) {
    const length = Number(response.headers.get("content-length") ?? "");
    await response.body?.cancel().catch(() => undefined);
    return {
      finalUrl: response.url || url,
      total: Number.isFinite(length) && length > 0 ? length : null,
      supportsRange: false,
    };
  }

  await response.body?.cancel().catch(() => undefined);
  throw new NalarError(`Server unduhan membalas HTTP ${response.status}.`);
}

/**
 * Mengunduh berkas besar dengan banyak koneksi Range paralel.
 * Jika server tidak mendukung Range, otomatis kembali ke unduhan aliran tunggal.
 */
export async function downloadFile(
  url: string,
  destination: string,
  options: DownloadOptions = {},
): Promise<void> {
  const label = options.label ?? path.basename(destination);
  const log = options.log;
  const connections = Math.max(1, Math.min(24, options.connections ?? 14));
  const chunkSize = Math.max(256 * 1024, options.chunkSize ?? 2 * 1024 * 1024);

  fs.mkdirSync(path.dirname(destination), { recursive: true });

  let info: Awaited<ReturnType<typeof probe>>;
  try {
    info = await probe(url);
  } catch (cause) {
    if (cause instanceof NalarError) throw cause;
    throw new NalarError(
      `Tidak bisa menghubungi server unduhan untuk ${label}: ${errorMessage(cause)}`,
    );
  }

  if (!info.supportsRange || info.total === null) {
    await downloadSingle(url, destination, info.total, label, log, options.onProgress);
    return;
  }

  const total = info.total;
  let finalUrl = info.finalUrl;
  let lastRefresh = Date.now();
  const chunkCount = Math.ceil(total / chunkSize);
  const workerCount = Math.min(connections, chunkCount);
  const started = Date.now();
  let done = 0;
  let lastReport = 0;
  log?.info(
    `Mengunduh ${label} (${formatMegabytes(total)}) dengan ${workerCount} koneksi paralel…`,
  );

  const fd = fs.openSync(destination, "w+");
  try {
    fs.ftruncateSync(fd, total);
    let nextChunk = 0;
    let firstError: unknown = null;

    const report = (force = false) => {
      const now = Date.now();
      const sinceLast = now - lastReport;
      if (!force && sinceLast < 2500) return;
      lastReport = now;
      const seconds = Math.max(0.001, (now - started) / 1000);
      const speed = done / 1024 / seconds;
      options.onProgress?.(done, total);
      if (!options.onProgress && log && (force || sinceLast >= 2500)) {
        log.info(
          `  ${label}: ${formatMegabytes(done)} / ${formatMegabytes(total)} · ${speed.toFixed(0)} KB/s`,
        );
      }
    };

    const refreshUrl = async () => {
      if (Date.now() - lastRefresh < 10 * 60 * 1000) return;
      const fresh = await probe(url);
      if (fresh.finalUrl) finalUrl = fresh.finalUrl;
      lastRefresh = Date.now();
    };

    const fetchChunk = async (index: number): Promise<void> => {
      const start = index * chunkSize;
      const end = Math.min(start + chunkSize - 1, total - 1);
      const expected = end - start + 1;
      let lastFailure: unknown = null;

      for (let attempt = 0; attempt < 8; attempt += 1) {
        try {
          await refreshUrl();
          const response = await fetch(finalUrl, {
            headers: {
              Range: `bytes=${start}-${end}`,
              "User-Agent": USER_AGENT,
              "Accept-Encoding": "identity",
            },
            redirect: "follow",
            signal: AbortSignal.timeout(90_000),
          });
          if (response.status === 403 || response.status === 410) {
            // URL bertanda tangan kedaluwarsa: ambil ulang alamat final.
            const fresh = await probe(url);
            if (fresh.finalUrl) finalUrl = fresh.finalUrl;
            lastRefresh = Date.now();
            await response.body?.cancel().catch(() => undefined);
            throw new Error(`HTTP ${response.status}`);
          }
          if (response.status !== 206) {
            await response.body?.cancel().catch(() => undefined);
            throw new Error(`HTTP ${response.status}`);
          }
          const buffer = Buffer.from(await response.arrayBuffer());
          if (buffer.length !== expected) {
            throw new Error(`panjang potongan tidak cocok (${buffer.length} vs ${expected})`);
          }
          fs.writeSync(fd, buffer, 0, buffer.length, start);
          done += buffer.length;
          report();
          return;
        } catch (cause) {
          lastFailure = cause;
          if (attempt < 7) await sleep(600 * (attempt + 1));
        }
      }
      throw lastFailure ?? new Error("potongan gagal diunduh");
    };

    const worker = async () => {
      while (firstError === null) {
        const index = nextChunk;
        nextChunk += 1;
        if (index >= chunkCount) return;
        try {
          await fetchChunk(index);
        } catch (cause) {
          if (firstError === null) firstError = cause;
          return;
        }
      }
    };

    await Promise.all(Array.from({ length: workerCount }, () => worker()));
    if (firstError !== null) throw firstError;

    const finalSize = fs.fstatSync(fd).size;
    if (finalSize !== total) {
      throw new NalarError(`Unduhan ${label} tidak lengkap (${finalSize} dari ${total} bita).`);
    }
    done = total;
    report(true);
    const seconds = Math.max(0.1, (Date.now() - started) / 1000);
    log?.info(`Selesai mengunduh ${label} dalam ${seconds.toFixed(1)} detik.`);
  } catch (cause) {
    try {
      fs.closeSync(fd);
    } catch {
      // sudah ditutup
    }
    fs.rmSync(destination, { force: true });
    if (cause instanceof NalarError) throw cause;
    throw new NalarError(`Gagal mengunduh ${label}: ${errorMessage(cause)}`);
  }

  if (fd !== undefined) {
    try {
      fs.closeSync(fd);
    } catch {
      // sudah ditutup
    }
  }
}

async function downloadSingle(
  url: string,
  destination: string,
  expectedTotal: number | null,
  label: string,
  log?: Logger,
  onProgress?: (received: number, total: number) => void,
): Promise<void> {
  log?.info(`Mengunduh ${label}…`);
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, "Accept-Encoding": "identity" },
      redirect: "follow",
      signal: AbortSignal.timeout(10 * 60 * 1000),
    });
  } catch (cause) {
    throw new NalarError(`Tidak bisa mengunduh ${label}: ${errorMessage(cause)}`);
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    throw new NalarError(`Server unduhan membalas HTTP ${response.status} untuk ${label}.`);
  }

  const total = expectedTotal ?? Number(response.headers.get("content-length") ?? 0) ?? 0;
  let received = 0;
  let lastReport = 0;
  const source = Readable.fromWeb(response.body as Parameters<typeof Readable.fromWeb>[0]);
  source.on("data", (chunk: Buffer) => {
    received += chunk.length;
    const now = Date.now();
    if (onProgress) onProgress(received, total || received);
    else if (log && now - lastReport > 2500) {
      lastReport = now;
      log.info(`  ${label}: ${formatMegabytes(received)}${total ? ` / ${formatMegabytes(total)}` : ""}`);
    }
  });
  try {
    await pipeline(source, fs.createWriteStream(destination));
  } catch (cause) {
    fs.rmSync(destination, { force: true });
    throw new NalarError(`Gagal mengunduh ${label}: ${errorMessage(cause)}`);
  }
  if (total > 0 && received !== total) {
    fs.rmSync(destination, { force: true });
    throw new NalarError(`Unduhan ${label} tidak lengkap (${received} dari ${total} bita).`);
  }
}

/** Mengekstrak .zip (lewat extract-zip) atau .tar.gz (lewat tar sistem di macOS/Linux). */
export async function extractArchive(
  archivePath: string,
  destinationDir: string,
): Promise<void> {
  fs.mkdirSync(destinationDir, { recursive: true });
  const lower = archivePath.toLowerCase();
  if (lower.endsWith(".zip")) {
    await extractZip(path.resolve(archivePath), { dir: path.resolve(destinationDir) });
    return;
  }
  if (lower.endsWith(".tar.gz") || lower.endsWith(".tgz")) {
    const result = spawn.sync("tar", ["-xzf", archivePath, "-C", destinationDir], {
      stdio: "pipe",
      encoding: "utf8",
    });
    if (result.error) {
      throw new NalarError(`Gagal mengekstrak arsip: ${errorMessage(result.error)}`);
    }
    if (result.status !== 0) {
      throw new NalarError(
        `Gagal mengekstrak arsip: ${(result.stderr || "").trim() || `tar keluar dengan kode ${result.status}`}`,
      );
    }
    return;
  }
  throw new NalarError(`Format arsip tidak dikenal: ${path.basename(archivePath)}`);
}

/** Mencari berkas dengan nama tertentu di dalam folder (maksimal kedalaman tertentu). */
export function findFileRecursive(
  rootDir: string,
  names: string[],
  maxDepth = 3,
): string | null {
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  let found: string | null = null;

  const walk = (dir: string, depth: number) => {
    if (found || depth > maxDepth) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isFile() && wanted.has(entry.name.toLowerCase())) {
        found = full;
        return;
      }
      if (entry.isDirectory() && !entry.isSymbolicLink()) {
        walk(full, depth + 1);
        if (found) return;
      }
    }
  };
  walk(rootDir, 0);
  return found;
}
