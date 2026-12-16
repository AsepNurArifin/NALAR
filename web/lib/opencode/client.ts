import { createSseParser } from "@/lib/opencode/sse";
import type {
  Agent,
  FileContent,
  FileNode,
  MessageWithParts,
  OpenCodeEvent,
  PathInfo,
  PermissionReply,
  PermissionRequest,
  PromptInput,
  ProvidersResponse,
  QuestionAnswer,
  QuestionRequest,
  Session,
  SnapshotFileDiff,
} from "@/lib/opencode/types";

export type OpenCodeErrorKind =
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "busy"
  | "network"
  | "server"
  | "timeout"
  | "invalid"
  | "unknown";

export class OpenCodeError extends Error {
  readonly kind: OpenCodeErrorKind;
  readonly status?: number;
  readonly body?: string;

  constructor(kind: OpenCodeErrorKind, message: string, options?: { status?: number; body?: string }) {
    super(message);
    this.name = "OpenCodeError";
    this.kind = kind;
    this.status = options?.status;
    this.body = options?.body;
  }
}

export function base64Utf8(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function basicAuthHeader(username: string, password: string): string {
  return `Basic ${base64Utf8(`${username}:${password}`)}`;
}

export function normalizeOpenCodeUrl(input: string): string {
  let value = input.trim();
  if (!value) throw new OpenCodeError("invalid", "Alamat OpenCode kosong.");
  if (!/^https?:\/\//i.test(value)) value = `http://${value}`;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new OpenCodeError("invalid", "Alamat OpenCode tidak valid.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new OpenCodeError("invalid", "Alamat harus diawali http:// atau https://.");
  }
  if (url.username || url.password) {
    throw new OpenCodeError("invalid", "Jangan menaruh password di dalam alamat.");
  }
  if (url.pathname !== "/" || url.search || url.hash) {
    throw new OpenCodeError("invalid", "Alamat OpenCode tidak boleh memuat path atau query.");
  }
  if (!isLoopbackHost(url.hostname)) {
    throw new OpenCodeError(
      "invalid",
      "Nalar hanya boleh terhubung ke OpenCode di laptop ini (127.0.0.1 atau localhost).",
    );
  }
  return url.origin;
}

export function isLoopbackHost(hostname: string): boolean {
  return (
    hostname === "127.0.0.1" ||
    hostname === "localhost" ||
    hostname === "[::1]" ||
    hostname === "::1"
  );
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

function classifyStatus(status: number): OpenCodeErrorKind {
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 409) return "busy";
  if (status >= 500) return "server";
  return "invalid";
}

function errorMessageFromBody(body: string): string | undefined {
  if (!body.trim()) return undefined;
  try {
    const parsed = JSON.parse(body) as Record<string, unknown>;
    const data = parsed.data as Record<string, unknown> | undefined;
    for (const candidate of [parsed.message, parsed.error, data?.message]) {
      if (typeof candidate === "string" && candidate.trim()) return candidate;
    }
    if (typeof parsed.name === "string") return parsed.name;
  } catch {
    // body bukan JSON
  }
  return body.slice(0, 400);
}

export class OpenCodeClient {
  readonly baseUrl: string;
  private readonly authorization: string;

  constructor(baseUrl: string, password: string) {
    this.baseUrl = normalizeOpenCodeUrl(baseUrl);
    this.authorization = basicAuthHeader("opencode", password);
  }

  private headers(extra?: HeadersInit): Headers {
    const headers = new Headers(extra);
    headers.set("Authorization", this.authorization);
    headers.set("Accept", "application/json");
    return headers;
  }

  private async request<T>(
    path: string,
    init?: RequestInit & { timeoutMs?: number },
  ): Promise<T> {
    const { timeoutMs = 20000, ...rest } = init ?? {};
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const external = rest.signal;
    const onAbort = () => controller.abort();
    external?.addEventListener("abort", onAbort, { once: true });

    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        ...rest,
        cache: "no-store",
        signal: controller.signal,
        headers: this.headers(rest.headers),
      });

      if (!response.ok) {
        const body = await response.text().catch(() => "");
        throw new OpenCodeError(
          classifyStatus(response.status),
          errorMessageFromBody(body) ?? `OpenCode membalas ${response.status}.`,
          { status: response.status, body },
        );
      }

      if (response.status === 204) return undefined as T;
      const text = await response.text();
      if (!text) return undefined as T;
      try {
        return JSON.parse(text) as T;
      } catch {
        return text as T;
      }
    } catch (error) {
      if (error instanceof OpenCodeError) throw error;
      if (isAbortError(error)) {
        throw new OpenCodeError("timeout", "OpenCode tidak menjawab tepat waktu.");
      }
      throw new OpenCodeError(
        "network",
        "Tidak bisa menghubungi OpenCode. Pastikan helper masih berjalan.",
      );
    } finally {
      clearTimeout(timeout);
      external?.removeEventListener("abort", onAbort);
    }
  }

  health(): Promise<{ healthy: true; version: string }> {
    return this.request("/global/health", { timeoutMs: 6000 });
  }

  path(): Promise<PathInfo> {
    return this.request("/path", { timeoutMs: 6000 });
  }

  agents(): Promise<Agent[]> {
    return this.request("/agent", { timeoutMs: 10000 });
  }

  providers(): Promise<ProvidersResponse> {
    return this.request("/provider", { timeoutMs: 15000 });
  }

  async sessions(): Promise<Session[]> {
    const sessions = await this.request<Session[] | { data?: Session[] }>(
      "/session?roots=true",
      { timeoutMs: 15000 },
    );
    const list = Array.isArray(sessions) ? sessions : Array.isArray(sessions?.data) ? sessions.data : [];
    return list.filter((session) => !session.parentID);
  }

  session(sessionID: string): Promise<Session> {
    return this.request(`/session/${encodeURIComponent(sessionID)}`);
  }

  statuses(): Promise<Record<string, import("@/lib/opencode/types").SessionStatus>> {
    return this.request("/session/status", { timeoutMs: 10000 });
  }

  createSession(input: { title?: string; agent?: string } = {}): Promise<Session> {
    return this.request("/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      timeoutMs: 20000,
    });
  }

  updateSession(sessionID: string, patch: { title?: string }): Promise<Session> {
    return this.request(`/session/${encodeURIComponent(sessionID)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
  }

  deleteSession(sessionID: string): Promise<boolean> {
    return this.request(`/session/${encodeURIComponent(sessionID)}`, {
      method: "DELETE",
    });
  }

  messages(sessionID: string): Promise<MessageWithParts[]> {
    return this.request(
      `/session/${encodeURIComponent(sessionID)}/message?limit=500`,
      { timeoutMs: 30000 },
    );
  }

  promptAsync(sessionID: string, input: PromptInput): Promise<void> {
    return this.request(`/session/${encodeURIComponent(sessionID)}/prompt_async`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      timeoutMs: 30000,
    });
  }

  abort(sessionID: string): Promise<boolean> {
    return this.request(`/session/${encodeURIComponent(sessionID)}/abort`, {
      method: "POST",
      timeoutMs: 15000,
    });
  }

  diff(sessionID: string, messageID?: string): Promise<SnapshotFileDiff[]> {
    const query = messageID ? `?messageID=${encodeURIComponent(messageID)}` : "";
    return this.request(`/session/${encodeURIComponent(sessionID)}/diff${query}`, {
      timeoutMs: 15000,
    });
  }

  permissions(): Promise<PermissionRequest[]> {
    return this.request("/permission", { timeoutMs: 10000 });
  }

  replyPermission(
    requestID: string,
    reply: PermissionReply,
    message?: string,
  ): Promise<boolean> {
    return this.request(`/permission/${encodeURIComponent(requestID)}/reply`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(message ? { reply, message } : { reply }),
      timeoutMs: 15000,
    });
  }

  questions(): Promise<QuestionRequest[]> {
    return this.request("/question", { timeoutMs: 10000 });
  }

  replyQuestion(requestID: string, answers: QuestionAnswer[]): Promise<boolean> {
    return this.request(`/question/${encodeURIComponent(requestID)}/reply`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ answers }),
      timeoutMs: 15000,
    });
  }

  rejectQuestion(requestID: string): Promise<boolean> {
    return this.request(`/question/${encodeURIComponent(requestID)}/reject`, {
      method: "POST",
      timeoutMs: 15000,
    });
  }

  files(path: string): Promise<FileNode[]> {
    return this.request(`/file?path=${encodeURIComponent(path)}`, { timeoutMs: 10000 });
  }

  fileContent(path: string): Promise<FileContent> {
    return this.request(`/file/content?path=${encodeURIComponent(path)}`, {
      timeoutMs: 30000,
    });
  }

  async streamEvents(
    onEvent: (event: OpenCodeEvent) => void,
    signal: AbortSignal,
    onOpen?: () => void,
  ): Promise<void> {
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/event`, {
        headers: this.headers({ Accept: "text/event-stream", "Cache-Control": "no-cache" }),
        cache: "no-store",
        signal,
      });
    } catch (error) {
      if (isAbortError(error)) return;
      throw new OpenCodeError(
        "network",
        "Stream peristiwa OpenCode tidak bisa dibuka. Periksa CORS dan izin Local Network Access.",
      );
    }

    if (!response.ok) {
      throw new OpenCodeError(
        classifyStatus(response.status),
        `Stream OpenCode ditolak (${response.status}).`,
        { status: response.status },
      );
    }
    if (!response.body) {
      throw new OpenCodeError("network", "OpenCode tidak mengirim stream.");
    }

    onOpen?.();

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    const parser = createSseParser((message) => {
      if (!message.data || message.data === "[DONE]") return;
      try {
        const parsed = JSON.parse(message.data) as OpenCodeEvent;
        if (parsed && typeof parsed === "object" && typeof parsed.type === "string") {
          onEvent(parsed);
        }
      } catch {
        // Abaikan frame yang bukan JSON; server boleh mengirim keep-alive.
      }
    });

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        parser.push(decoder.decode(value, { stream: true }));
      }
      parser.flush();
    } catch (error) {
      if (isAbortError(error)) return;
      throw new OpenCodeError("network", "Koneksi stream terputus.");
    } finally {
      reader.releaseLock();
    }
  }
}
