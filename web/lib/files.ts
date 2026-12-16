export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
export const MAX_FILES_PER_MESSAGE = 5;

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

const BLOCKED_EXTENSIONS = new Set([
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

export function extensionOf(filename: string): string {
  const clean = filename.toLowerCase().split(/[?#]/)[0];
  const index = clean.lastIndexOf(".");
  return index === -1 ? "" : clean.slice(index + 1);
}

export function fileKind(filename: string, mime?: string): FileKind {
  const ext = extensionOf(filename);
  if (EXTENSION_KINDS[ext]) return EXTENSION_KINDS[ext];
  if (mime?.startsWith("image/")) return "image";
  if (mime?.startsWith("text/")) return "text";
  if (mime === "application/pdf") return "document";
  return "other";
}

export function validateUpload(file: File): string | null {
  if (file.size <= 0) return `“${file.name}” kosong.`;
  if (file.size > MAX_UPLOAD_BYTES) {
    return `“${file.name}” lebih dari 20 MB. Kecilkan dulu filenya.`;
  }
  const ext = extensionOf(file.name);
  if (BLOCKED_EXTENSIONS.has(ext)) {
    return `File .${ext} tidak diizinkan karena termasuk program yang bisa dijalankan.`;
  }
  if (!file.name.trim()) return "Nama file tidak valid.";
  return null;
}

export function fileKindLabel(kind: FileKind): string {
  switch (kind) {
    case "document":
      return "Dokumen";
    case "spreadsheet":
      return "Data";
    case "image":
      return "Gambar";
    case "text":
      return "Teks";
    case "code":
      return "Kode";
    default:
      return "File";
  }
}

export function encodePathForQuery(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}

export function sanitizeDownloadName(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[.\s]+/, "")
    .slice(0, 120)
    .replace(/[.\s]+$/, "");
  return cleaned || "berkas-nalar";
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = sanitizeDownloadName(filename);
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/**
 * Mengubah path workspace di markdown menjadi path relatif yang aman.
 * Hanya file di folder kerja yang boleh diambil lewat helper.
 */
export function workspacePathFromUrl(raw: string): string | null {
  if (!raw) return null;
  let value = raw.trim();
  if (/^(https?:|data:|blob:|mailto:|#)/i.test(value)) return null;
  if (/^file:\/\//i.test(value)) {
    try {
      const pathname = decodeURIComponent(new URL(value).pathname).replace(/\\/g, "/");
      // Model kadang menulis tautan absolut, mis.
      // file:///C:/Users/.../Nalar/outputs/laporan.xlsx. Ambil bagian
      // setelah folder induk yang dikenal; helper tetap memvalidasi lokasi.
      const match = pathname.match(/\/(uploads|outputs|projects)\/(.+)$/);
      if (!match || match[2].split("/").includes("..")) return null;
      return `${match[1]}/${match[2]}`;
    } catch {
      return null;
    }
  }
  value = value.replace(/^\.\//, "").replace(/^\/+/, "");
  try {
    value = decodeURIComponent(value);
  } catch {
    // biarkan apa adanya
  }
  const normalized = value.replace(/\\/g, "/");
  if (normalized.includes("..")) return null;
  if (!/^(uploads|outputs|projects)\//.test(normalized)) return null;
  return normalized;
}

export function isWorkspaceImage(src: string): boolean {
  const path = workspacePathFromUrl(src);
  if (!path) return false;
  return ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"].includes(extensionOf(path));
}
