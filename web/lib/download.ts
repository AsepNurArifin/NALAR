import { downloadBlob, extensionOf, sanitizeDownloadName } from "@/lib/files";
import { downloadWorkspaceFile } from "@/lib/helper";
import type { OpenCodeClient } from "@/lib/opencode/client";

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  csv: "text/csv;charset=utf-8",
  tsv: "text/tab-separated-values;charset=utf-8",
  txt: "text/plain;charset=utf-8",
  md: "text/markdown;charset=utf-8",
  json: "application/json",
  html: "text/html;charset=utf-8",
  css: "text/css;charset=utf-8",
  js: "text/javascript;charset=utf-8",
  ts: "text/plain;charset=utf-8",
  py: "text/x-python;charset=utf-8",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  zip: "application/zip",
};

export function mimeFromName(name: string): string {
  return MIME_BY_EXTENSION[extensionOf(name)] ?? "application/octet-stream";
}

export function base64ToBlob(base64: string, mime: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mime });
}

export interface LoadBlobOptions {
  helperUrl?: string | null;
  password?: string | null;
  client?: OpenCodeClient | null;
}

export async function loadWorkspaceBlob(
  path: string,
  options: LoadBlobOptions,
): Promise<Blob> {
  if (options.helperUrl && options.password) {
    try {
      return await downloadWorkspaceFile(options.helperUrl, options.password, path);
    } catch {
      // Helper bisa saja berhenti; coba jalur OpenCode di bawah.
    }
  }

  if (options.client) {
    const content = await options.client.fileContent(path);
    const mime = content.mimeType ?? mimeFromName(path);
    if (content.type === "binary" || content.encoding === "base64") {
      return base64ToBlob(content.content, mime);
    }
    return new Blob([content.content], { type: mime });
  }

  throw new Error("Tidak ada jalur akses file. Pastikan helper atau OpenCode masih berjalan.");
}

export async function downloadWorkspacePath(
  path: string,
  name: string | undefined,
  options: LoadBlobOptions,
): Promise<void> {
  const blob = await loadWorkspaceBlob(path, options);
  const filename = name || path.split("/").pop() || "berkas-nalar";
  downloadBlob(blob, sanitizeDownloadName(filename));
}
