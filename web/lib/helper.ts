import type {
  HelperHealth,
  HelperStatus,
  UploadedFile,
  WorkspaceFilesResponse,
} from "@/lib/opencode/types";
import { basicAuthHeader, isLoopbackHost } from "@/lib/opencode/client";

export const DEFAULT_HELPER_URL = "http://127.0.0.1:4097";
export const HELPER_PORTS = [4097, 4098, 4099, 4100, 4101, 4102, 4103, 4104, 4105, 4106];

export class HelperError extends Error {
  readonly kind: "offline" | "unauthorized" | "rejected" | "server" | "invalid";
  readonly status?: number;

  constructor(
    kind: "offline" | "unauthorized" | "rejected" | "server" | "invalid",
    message: string,
    status?: number,
  ) {
    super(message);
    this.name = "HelperError";
    this.kind = kind;
    this.status = status;
  }
}

export function normalizeHelperUrl(input: string): string {
  let value = input.trim();
  if (!value) throw new HelperError("invalid", "Alamat helper kosong.");
  if (!/^https?:\/\//i.test(value)) value = `http://${value}`;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new HelperError("invalid", "Alamat helper tidak valid.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new HelperError("invalid", "Alamat helper harus http:// atau https://.");
  }
  if (!isLoopbackHost(url.hostname)) {
    throw new HelperError("invalid", "Helper hanya boleh diakses lewat 127.0.0.1 atau localhost.");
  }
  if (url.pathname !== "/" || url.search || url.hash) {
    throw new HelperError("invalid", "Alamat helper tidak boleh memuat path.");
  }

  // Helper selalu bind ke IPv4 loopback. Samakan localhost agar tidak
  // mencoba ::1 lebih dulu.
  const hostname = url.hostname === "localhost" || url.hostname === "[::1]" || url.hostname === "::1"
    ? "127.0.0.1"
    : url.hostname;
  return `${url.protocol}//${hostname}${url.port ? `:${url.port}` : ""}`;
}

async function fetchWithTimeout(
  input: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal, cache: "no-store" });
  } finally {
    clearTimeout(timer);
  }
}

export async function probeHelper(url: string): Promise<HelperHealth | null> {
  try {
    const origin = normalizeHelperUrl(url);
    const response = await fetchWithTimeout(`${origin}/health`, { method: "GET" }, 900);
    if (!response.ok) return null;
    const data = (await response.json()) as Partial<HelperHealth>;
    if (data?.ok === true && data?.service === "web-opencode-helper") {
      return {
        ok: true,
        service: "web-opencode-helper",
        version: typeof data.version === "string" ? data.version : "unknown",
      };
    }
    return null;
  } catch {
    return null;
  }
}

export interface DiscoveredHelper {
  url: string;
  health: HelperHealth;
}

/**
 * Mencari helper tanpa password. Port bawaan diperiksa lebih dulu supaya
 * kasus normal hanya butuh satu permintaan; port cadangan dipindai paralel.
 */
export async function discoverHelper(): Promise<DiscoveredHelper | null> {
  const [first, ...rest] = HELPER_PORTS;
  const firstUrl = `http://127.0.0.1:${first}`;
  const firstHealth = await probeHelper(firstUrl);
  if (firstHealth) return { url: firstUrl, health: firstHealth };

  const results = await Promise.all(
    rest.map(async (port) => {
      const url = `http://127.0.0.1:${port}`;
      const health = await probeHelper(url);
      return health ? { url, health } : null;
    }),
  );
  return results.find((result): result is DiscoveredHelper => result !== null) ?? null;
}

async function helperRequest(
  baseUrl: string,
  password: string,
  path: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<Response> {
  const { timeoutMs = 30000, ...rest } = init;
  const origin = normalizeHelperUrl(baseUrl);
  const headers = new Headers(rest.headers);
  headers.set("Authorization", basicAuthHeader("opencode", password));

  let response: Response;
  try {
    response = await fetchWithTimeout(`${origin}${path}`, { ...rest, headers }, timeoutMs);
  } catch {
    throw new HelperError("offline", "Helper tidak bisa dihubungi.");
  }

  if (response.status === 401) {
    throw new HelperError("unauthorized", "Password ditolak helper.", 401);
  }
  if (!response.ok) {
    let message = `Helper membalas ${response.status}.`;
    try {
      const body = (await response.json()) as { error?: string; message?: string };
      message = body.error ?? body.message ?? message;
    } catch {
      // body bukan JSON
    }
    throw new HelperError(response.status >= 500 ? "server" : "rejected", message, response.status);
  }
  return response;
}

export async function getHelperStatus(
  baseUrl: string,
  password: string,
): Promise<HelperStatus> {
  const response = await helperRequest(baseUrl, password, "/status", { timeoutMs: 8000 });
  return (await response.json()) as HelperStatus;
}

export async function uploadFile(
  baseUrl: string,
  password: string,
  file: File,
  onProgress?: (loaded: number, total: number) => void,
): Promise<UploadedFile> {
  const form = new FormData();
  form.append("file", file, file.name);

  // XHR dipakai agar progres upload bisa ditampilkan. File tetap lokal.
  return new Promise<UploadedFile>((resolve, reject) => {
    const origin = normalizeHelperUrl(baseUrl);
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${origin}/upload`);
    xhr.setRequestHeader("Authorization", basicAuthHeader("opencode", password));
    xhr.responseType = "text";
    xhr.timeout = 120000;

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded, event.total);
    };
    xhr.onerror = () => reject(new HelperError("offline", "Upload gagal; helper tidak bisa dihubungi."));
    xhr.ontimeout = () => reject(new HelperError("offline", "Upload terlalu lama."));
    xhr.onload = () => {
      if (xhr.status === 401) {
        reject(new HelperError("unauthorized", "Password ditolak helper.", 401));
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        let message = `Upload ditolak helper (${xhr.status}).`;
        try {
          const body = JSON.parse(xhr.responseText) as { error?: string; message?: string };
          message = body.error ?? body.message ?? message;
        } catch {
          // body bukan JSON
        }
        reject(new HelperError(xhr.status >= 500 ? "server" : "rejected", message, xhr.status));
        return;
      }
      try {
        resolve(JSON.parse(xhr.responseText) as UploadedFile);
      } catch {
        reject(new HelperError("server", "Jawaban upload tidak valid."));
      }
    };
    xhr.send(form);
  });
}

export async function listWorkspaceFiles(
  baseUrl: string,
  password: string,
  options: { since?: number; limit?: number } = {},
): Promise<WorkspaceFilesResponse> {
  const params = new URLSearchParams();
  if (options.since) params.set("since", String(options.since));
  params.set("limit", String(options.limit ?? 30));
  const response = await helperRequest(baseUrl, password, `/files?${params.toString()}`, {
    timeoutMs: 10000,
  });
  return (await response.json()) as WorkspaceFilesResponse;
}

export async function downloadWorkspaceFile(
  baseUrl: string,
  password: string,
  path: string,
): Promise<Blob> {
  const response = await helperRequest(
    baseUrl,
    password,
    `/download?path=${encodeURIComponent(path)}`,
    { timeoutMs: 60000 },
  );
  return await response.blob();
}
