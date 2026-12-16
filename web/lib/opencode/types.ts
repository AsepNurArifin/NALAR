/**
 * Tipe subset OpenCode 1.19.6 yang dipakai Nalar.
 * Diturunkan dari docs/openapi-1196.json (OpenAPI resmi server 1.19.6).
 * Sengaja hanya memuat bagian yang dipakai UI, dengan bentuk yang sudah
 * diverifikasi terhadap schema.
 */

export type SessionStatus =
  | { type: "idle" }
  | { type: "busy" }
  | {
      type: "retry";
      attempt: number;
      message: string;
      next: number;
      action?: {
        reason: string;
        provider: string;
        title: string;
        message: string;
        label: string;
        link?: string;
      };
    };

export interface SessionTime {
  created: number;
  updated: number;
  compacting?: number;
  archived?: number;
}

export interface Session {
  id: string;
  slug?: string;
  projectID?: string;
  directory?: string;
  path?: string;
  parentID?: string;
  title?: string;
  agent?: string;
  model?: { id: string; providerID: string; variant?: string };
  version?: string;
  time: SessionTime;
  summary?: { additions: number; deletions: number; files: number };
  share?: { url: string };
}

export interface Agent {
  name: string;
  description?: string;
  mode: "subagent" | "primary" | "all";
  native?: boolean;
  hidden?: boolean;
  permission?: unknown;
  model?: { modelID: string; providerID: string };
  prompt?: string;
  steps?: number;
  color?: string;
}

export interface ModelCapabilities {
  temperature: boolean;
  reasoning: boolean;
  attachment: boolean;
  toolcall: boolean;
  input: {
    text: boolean;
    audio: boolean;
    image: boolean;
    video: boolean;
    pdf: boolean;
  };
  output: {
    text: boolean;
    audio: boolean;
    image: boolean;
    video: boolean;
    pdf: boolean;
  };
}

export interface ModelCost {
  input: number;
  output: number;
  cache?: { read: number; write: number };
}

export interface Model {
  id: string;
  providerID: string;
  name: string;
  family?: string;
  capabilities: ModelCapabilities;
  cost: ModelCost;
  limit: { context: number; output: number };
  status: "alpha" | "beta" | "deprecated" | "active";
  release_date?: string;
}

export interface Provider {
  id: string;
  name: string;
  source: "env" | "config" | "custom" | "api";
  models: Record<string, Model>;
}

export interface ProvidersResponse {
  all: Provider[];
  default: Record<string, string>;
  connected: string[];
}

interface PartBase {
  id: string;
  sessionID: string;
  messageID: string;
  type: string;
}

export interface TextPart extends PartBase {
  type: "text";
  text: string;
  synthetic?: boolean;
  ignored?: boolean;
  time?: { start: number; end?: number };
}

export interface ReasoningPart extends PartBase {
  type: "reasoning";
  text: string;
  time: { start: number; end?: number };
}

export interface FilePart extends PartBase {
  type: "file";
  mime: string;
  filename?: string;
  url: string;
  source?: unknown;
}

export type ToolState =
  | { status: "pending"; input: Record<string, unknown>; raw: string }
  | {
      status: "running";
      input: Record<string, unknown>;
      title?: string;
      metadata?: Record<string, unknown>;
      time: { start: number };
    }
  | {
      status: "completed";
      input: Record<string, unknown>;
      output: string;
      title: string;
      metadata: Record<string, unknown>;
      time: { start: number; end: number; compacted?: number };
      attachments?: FilePart[];
    }
  | {
      status: "error";
      input: Record<string, unknown>;
      error: string;
      metadata?: Record<string, unknown>;
      time: { start: number; end: number };
    };

export interface ToolPart extends PartBase {
  type: "tool";
  callID: string;
  tool: string;
  state: ToolState;
  metadata?: Record<string, unknown>;
}

export interface StepStartPart extends PartBase {
  type: "step-start";
  snapshot?: string;
}

export interface StepFinishPart extends PartBase {
  type: "step-finish";
  reason: string;
  snapshot?: string;
  cost: number;
  tokens: TokenUsage;
}

export interface RetryPart extends PartBase {
  type: "retry";
  attempt: number;
  error: { name: string; data: { message: string; statusCode?: number } };
  time: { created: number };
}

export interface OtherPart extends PartBase {
  type: string;
  [key: string]: unknown;
}

export type MessagePart =
  | TextPart
  | ReasoningPart
  | FilePart
  | ToolPart
  | StepStartPart
  | StepFinishPart
  | RetryPart
  | OtherPart;

export interface TokenUsage {
  total?: number;
  input: number;
  output: number;
  reasoning: number;
  cache: { read: number; write: number };
}

export interface MessageError {
  name: string;
  data?: {
    message?: string;
    providerID?: string;
    statusCode?: number;
    isRetryable?: boolean;
  };
}

export interface UserMessage {
  id: string;
  sessionID: string;
  role: "user";
  time: { created: number };
  agent: string;
  model: { providerID: string; modelID: string; variant?: string };
  format?: unknown;
  summary?: { title?: string; body?: string };
  system?: string;
  tools?: Record<string, boolean>;
}

export interface AssistantMessage {
  id: string;
  sessionID: string;
  role: "assistant";
  time: { created: number; completed?: number };
  parentID: string;
  modelID: string;
  providerID: string;
  mode: string;
  agent: string;
  path: { cwd: string; root: string };
  cost: number;
  tokens: TokenUsage;
  error?: MessageError;
  summary?: boolean;
  finish?: string;
}

export type MessageInfo = UserMessage | AssistantMessage;

export interface MessageWithParts {
  info: MessageInfo;
  parts: MessagePart[];
}

export interface PromptInput {
  messageID?: string;
  model?: { providerID: string; modelID: string };
  agent?: string;
  noReply?: boolean;
  tools?: Record<string, boolean>;
  parts: Array<
    | { type: "text"; text: string; synthetic?: boolean; ignored?: boolean }
    | { type: "file"; mime: string; url: string; filename?: string }
  >;
}

export interface PermissionRequest {
  id: string;
  sessionID: string;
  permission: string;
  patterns: string[];
  metadata: Record<string, unknown>;
  always: string[];
  tool?: { messageID: string; callID: string };
}

export type PermissionReply = "once" | "always" | "reject";

export interface QuestionOption {
  label: string;
  description: string;
}

export interface QuestionInfo {
  question: string;
  header: string;
  options: QuestionOption[];
  multiple?: boolean;
  custom?: boolean;
}

export interface QuestionRequest {
  id: string;
  sessionID: string;
  questions: QuestionInfo[];
  tool?: unknown;
}

export type QuestionAnswer = string[];

export interface SnapshotFileDiff {
  file?: string;
  patch?: string;
  additions: number;
  deletions: number;
  status?: "added" | "deleted" | "modified";
}

export interface FileNode {
  name: string;
  path: string;
  absolute: string;
  type: "file" | "directory";
  ignored: boolean;
}

export interface FileContent {
  type: "text" | "binary";
  content: string;
  encoding?: "base64";
  mimeType?: string;
}

export interface PathInfo {
  cwd: string;
  root: string;
  directory?: string;
}

/* ------------------------------------------------------------------ */
/* SSE events                                                          */
/* ------------------------------------------------------------------ */

interface EventBase<T extends string, P> {
  id: string;
  type: T;
  properties: P;
}

export type OpenCodeEvent =
  | EventBase<"server.connected", Record<string, never>>
  | EventBase<"session.created", { sessionID: string; info: Session }>
  | EventBase<"session.updated", { sessionID: string; info: Session }>
  | EventBase<"session.deleted", { sessionID: string; info: Session }>
  | EventBase<"session.idle", { sessionID: string }>
  | EventBase<"session.status", { sessionID: string; status: SessionStatus }>
  | EventBase<"session.error", { sessionID?: string; error: MessageError }>
  | EventBase<"message.updated", { sessionID: string; info: MessageInfo }>
  | EventBase<"message.removed", { sessionID: string; messageID: string }>
  | EventBase<"message.part.updated", { sessionID: string; part: MessagePart; time: number }>
  | EventBase<"message.part.removed", { sessionID: string; messageID: string; partID: string }>
  | EventBase<
      "message.part.delta",
      { sessionID: string; messageID: string; partID: string; field: string; delta: string }
    >
  | EventBase<"permission.asked", PermissionRequest>
  | EventBase<
      "permission.replied",
      { sessionID: string; requestID: string; reply: PermissionReply }
    >
  | EventBase<"question.asked", QuestionRequest>
  | EventBase<"question.replied", { sessionID: string; requestID: string; answers: QuestionAnswer[] }>
  | EventBase<"question.rejected", { sessionID: string; requestID: string }>
  | EventBase<string, Record<string, unknown>>;

/* ------------------------------------------------------------------ */
/* Helper                                                              */
/* ------------------------------------------------------------------ */

export interface HelperHealth {
  ok: true;
  service: "web-opencode-helper";
  version: string;
}

export interface HelperStatus extends HelperHealth {
  opencode: {
    url: string;
    running: boolean;
    version: string | null;
  };
  workspace: string;
  workspaceName: string;
  python: {
    available: boolean;
    version: string | null;
  };
  model: { providerID: string; modelID: string; name?: string } | null;
  limits: { maxUploadBytes: number; maxFilesPerMessage: number };
  allowedOrigins: string[];
  startedAt: string;
}

export interface UploadedFile {
  name: string;
  path: string;
  size: number;
  mime: string;
  kind: "document" | "spreadsheet" | "image" | "text" | "code" | "other";
  extracted?: boolean;
  textPath?: string;
  warning?: string;
}

export interface WorkspaceFile {
  name: string;
  path: string;
  dir: "outputs" | "projects" | "uploads" | "root";
  size: number;
  mtime: number;
  kind: UploadedFile["kind"];
}

export interface WorkspaceFilesResponse {
  files: WorkspaceFile[];
  truncated: boolean;
}
