import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { HELPER_USERNAME, WORKSPACE_SUBDIRS } from "./constants.js";
import { NalarError } from "./errors.js";

export type FileKind = "document" | "spreadsheet" | "image" | "text" | "code" | "other";

const EXTENSION_KINDS: Record<string, FileKind> = {
  pdf: "document",
  doc: "document",
  docx: "document",
  rtf: "document",
  odt: "document",
  xls: "spreadsheet",
  xlsx: "spreadsheet",
  xlsm: "spreadsheet",
  csv: "spreadsheet",
  tsv: "spreadsheet",
  ods: "spreadsheet",
  png: "image",
  jpg: "image",
  jpeg: "image",
  gif: "image",
  webp: "image",
  bmp: "image",
  svg: "image",
  txt: "text",
  md: "text",
  markdown: "text",
  json: "text",
  yaml: "text",
  yml: "text",
  xml: "text",
  html: "code",
  css: "code",
  js: "code",
  jsx: "code",
  ts: "code",
  tsx: "code",
  py: "code",
  sh: "code",
  sql: "code",
  java: "code",
  go: "code",
  rs: "code",
  php: "code",
  rb: "code",
  c: "code",
  cpp: "code",
  h: "code",
};

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xlsm: "application/vnd.ms-excel.sheet.macroEnabled.12",
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  txt: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
  json: "application/json",
  html: "text/html",
  css: "text/css",
  js: "text/javascript",
  ts: "text/plain",
  py: "text/x-python",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  zip: "application/zip",
};

/** Ekstensi yang bisa dijalankan atau dipasang sebagai program: ditolak saat upload. */
export const BLOCKED_EXTENSIONS = new Set([
  "exe",
  "msi",
  "msp",
  "msix",
  "bat",
  "cmd",
  "com",
  "scr",
  "pif",
  "cpl",
  "dll",
  "sys",
  "drv",
  "ps1",
  "vbs",
  "vbe",
  "wsf",
  "wsh",
  "hta",
  "jar",
  "lnk",
  "reg",
  "application",
  "appx",
  "appxbundle",
  "deb",
  "rpm",
  "dmg",
  "pkg",
]);

const WINDOWS_RESERVED = new Set([
  "con",
  "prn",
  "aux",
  "nul",
  "com1",
  "com2",
  "com3",
  "com4",
  "com5",
  "com6",
  "com7",
  "com8",
  "com9",
  "lpt1",
  "lpt2",
  "lpt3",
  "lpt4",
  "lpt5",
  "lpt6",
  "lpt7",
  "lpt8",
  "lpt9",
]);

export function extensionOf(filename: string): string {
  const clean = filename.toLowerCase().split(/[?#]/)[0] ?? "";
  const base = clean.replace(/\\/g, "/").split("/").pop() ?? "";
  const index = base.lastIndexOf(".");
  return index <= 0 ? "" : base.slice(index + 1);
}

export function fileKind(filename: string, mime?: string): FileKind {
  const ext = extensionOf(filename);
  const known = EXTENSION_KINDS[ext];
  if (known) return known;
  if (mime?.startsWith("image/")) return "image";
  if (mime?.startsWith("text/")) return "text";
  if (mime === "application/pdf") return "document";
  return "other";
}

export function mimeFor(filename: string, provided?: string | null): string {
  const cleaned = (provided ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (cleaned && cleaned !== "application/octet-stream") return cleaned;
  return MIME_BY_EXTENSION[extensionOf(filename)] ?? "application/octet-stream";
}

export function isBlockedFilename(filename: string): boolean {
  return BLOCKED_EXTENSIONS.has(extensionOf(filename));
}

export function blockedExtensionMessage(filename: string): string {
  const ext = extensionOf(filename);
  return `File .${ext} tidak diizinkan karena termasuk program yang bisa dijalankan.`;
}

/** Membersihkan nama file dari path, karakter kontrol, dan nama terlarang Windows. */
export function sanitizeFilename(raw: string): string {
  let name = (raw ?? "").replace(/\\/g, "/").split("/").pop() ?? "";
  name = name
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[<>:"|?*]/g, "-")
    .replace(/\s+/g, " ")
    .replace(/^[.\s]+/, "")
    .replace(/[.\s]+$/, "")
    .trim();
  if (!name) return "berkas";

  let stem = name;
  let ext = "";
  const dot = name.lastIndexOf(".");
  if (dot > 0) {
    stem = name.slice(0, dot);
    ext = name.slice(dot);
  }
  if (WINDOWS_RESERVED.has(stem.toLowerCase())) stem = `${stem}_`;
  stem = stem.slice(0, Math.max(1, 100 - ext.length)).trim() || "berkas";
  const result = `${stem}${ext.slice(0, 20)}`;
  return result || "berkas";
}

export function uniqueFilename(dir: string, filename: string): string {
  const safe = sanitizeFilename(filename);
  const dot = safe.lastIndexOf(".");
  const stem = dot > 0 ? safe.slice(0, dot) : safe;
  const ext = dot > 0 ? safe.slice(dot) : "";
  let candidate = safe;
  let counter = 2;
  while (fs.existsSync(path.join(dir, candidate))) {
    candidate = `${stem}-${counter}${ext}`;
    counter += 1;
  }
  return candidate;
}

/**
 * Mengubah origin situs menjadi bentuk kanonik.
 * Hanya HTTPS yang diterima, kecuali loopback (untuk pengembangan lokal).
 */
export function normalizeOrigin(input: string): string {
  const raw = (input ?? "").trim();
  if (!raw) throw new NalarError("Alamat situs kosong.");
  if (raw === "*" || raw.toLowerCase() === "null") {
    throw new NalarError("Origin wildcard (*) tidak diizinkan. Sebutkan alamat situs secara persis.");
  }

  let value = raw;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
    const looksLocal = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:[/?#]|$)/i.test(value);
    value = `${looksLocal ? "http" : "https"}://${value}`;
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new NalarError(`Alamat situs tidak valid: “${raw}”. Contoh: https://nalar-anda.vercel.app`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new NalarError("Alamat situs harus memakai https:// (atau http:// untuk localhost).");
  }
  if (url.username || url.password) {
    throw new NalarError("Alamat situs tidak boleh memuat nama pengguna atau password.");
  }
  const loopback = isLoopbackHostname(url.hostname);
  if (url.protocol === "http:" && !loopback) {
    throw new NalarError(
      "Alamat situs harus memakai https://. Hanya localhost/127.0.0.1 yang boleh memakai http://.",
    );
  }
  if (url.search || url.hash) {
    throw new NalarError("Alamat situs tidak boleh memuat tanda tanya (?) atau pagar (#).");
  }
  return url.origin;
}

export function isLoopbackHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

export function isOriginAllowed(origin: string | undefined, allowedOrigins: string[]): boolean {
  if (!origin) return false;
  let normalized: string;
  try {
    normalized = normalizeOrigin(origin);
  } catch {
    return false;
  }
  return allowedOrigins.some((allowed) => {
    try {
      return normalizeOrigin(allowed) === normalized;
    } catch {
      return allowed === origin;
    }
  });
}

function sha256(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

export function secureEquals(a: string, b: string): boolean {
  return crypto.timingSafeEqual(sha256(a), sha256(b));
}

export function verifyBasicAuth(
  header: string | undefined,
  password: string,
  username: string = HELPER_USERNAME,
): boolean {
  if (!header) return false;
  const match = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(header.trim());
  if (!match) return false;
  let decoded: string;
  try {
    decoded = Buffer.from(match[1] ?? "", "base64").toString("utf8");
  } catch {
    return false;
  }
  const separator = decoded.indexOf(":");
  if (separator < 0) return false;
  const givenUser = decoded.slice(0, separator);
  const givenPassword = decoded.slice(separator + 1);
  return secureEquals(givenUser, username) && secureEquals(givenPassword, password);
}

/**
 * Validasi path relatif yang boleh diunduh. Mengembalikan path dengan pemisah "/".
 * Melempar NalarError untuk path absolut, traversal, drive letter, atau folder terlarang.
 */
export function normalizeWorkspaceRelativePath(input: string): string {
  const raw = (input ?? "").trim();
  if (!raw) throw new NalarError("Path file kosong.");
  if (raw.includes("\u0000")) throw new NalarError("Path file tidak valid.");

  const normalized = raw.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/+/g, "/");
  if (normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized) || normalized.startsWith("~")) {
    throw new NalarError("Path file harus relatif terhadap folder kerja.");
  }
  const segments = normalized.split("/");
  if (segments.some((segment) => segment === ".." || segment === "." || segment === "")) {
    throw new NalarError("Path file tidak boleh memuat “..” atau segmen kosong.");
  }
  if (
    segments.some(
      (segment) =>
        segment.includes(":") ||
        /[\u0000-\u001f]/.test(segment) ||
        // Windows membuang titik/spasi di ujung nama folder; tolak agar tidak
        // bisa dipakai untuk menyelinap keluar folder kerja.
        /[. ]$/.test(segment),
    )
  ) {
    throw new NalarError("Path file tidak valid.");
  }
  if (segments.length < 2) {
    throw new NalarError("File harus berada di folder uploads, outputs, atau projects.");
  }
  const top = segments[0];
  if (!WORKSPACE_SUBDIRS.includes(top as (typeof WORKSPACE_SUBDIRS)[number])) {
    throw new NalarError("Hanya file di folder uploads, outputs, atau projects yang boleh diakses.");
  }
  if (segments.some((segment) => segment.startsWith("."))) {
    throw new NalarError("File tersembunyi tidak boleh diakses.");
  }
  return segments.join("/");
}

/** Mengembalikan path absolut file dan memastikan tidak keluar dari folder kerja. */
export function resolveWorkspaceFile(
  workspaceDir: string,
  relativePath: string,
): { relative: string; absolute: string } {
  const relative = normalizeWorkspaceRelativePath(relativePath);
  const workspaceRoot = path.resolve(workspaceDir);
  const absolute = path.resolve(workspaceRoot, ...relative.split("/"));
  const relativeToRoot = path.relative(workspaceRoot, absolute);
  if (
    !relativeToRoot ||
    relativeToRoot.startsWith("..") ||
    path.isAbsolute(relativeToRoot)
  ) {
    throw new NalarError("Path file keluar dari folder kerja.");
  }
  const top = relative.split("/")[0] ?? "";
  const allowedTop = path.resolve(workspaceRoot, top);
  const topRelative = path.relative(allowedTop, absolute);
  if (!topRelative || topRelative.startsWith("..") || path.isAbsolute(topRelative)) {
    throw new NalarError("Path file keluar dari folder yang diizinkan.");
  }
  return { relative, absolute };
}

/** Pastikan file nyata (setelah symlink) tetap berada di folder kerja. */
export function assertRealPathInsideWorkspace(workspaceDir: string, absolutePath: string): string {
  const realWorkspace = fs.realpathSync(workspaceDir);
  const realFile = fs.realpathSync(absolutePath);
  const relative = path.relative(realWorkspace, realFile);
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new NalarError("Path file keluar dari folder kerja.");
  }
  return realFile;
}

export function generatePassword(length = 20): string {
  // Tanpa karakter yang mudah tertukar (0/O, 1/l/I).
  const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let result = "";
  for (let index = 0; index < length; index += 1) {
    result += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return result;
}

export function contentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_") || "berkas";
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
