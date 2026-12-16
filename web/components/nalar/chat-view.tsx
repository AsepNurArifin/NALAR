"use client";

import * as React from "react";
import {
  ArrowDownIcon,
  BrainIcon,
  ChevronDownIcon,
  CircleAlertIcon,
  LoaderCircleIcon,
  RefreshCwIcon,
  SparklesIcon,
  XIcon,
} from "lucide-react";

import { LogoGlyph } from "@/components/brand/logo";
import { AuthImage } from "@/components/nalar/auth-image";
import { CopyButton } from "@/components/nalar/copy-button";
import { EmptyState } from "@/components/nalar/empty-state";
import { FileCard, FileKindIcon } from "@/components/nalar/file-card";
import { Markdown } from "@/components/nalar/markdown";
import { ToolActivity } from "@/components/nalar/tool-activity";
import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { PendingUserMessage } from "@/hooks/use-conversation";
import { workspacePathFromUrl } from "@/lib/files";
import { formatBytes, formatTime } from "@/lib/format";
import { describeStatus } from "@/lib/opencode/errors";
import type {
  AssistantMessage as AssistantMessageInfo,
  FilePart,
  MessagePart,
  MessageWithParts,
  ReasoningPart,
  SessionStatus,
  TextPart,
  ToolPart,
} from "@/lib/opencode/types";
import { cn } from "@/lib/utils";

export interface ChatViewProps {
  modeId: string;
  messages: MessageWithParts[];
  pendingUser: PendingUserMessage | null;
  loading: boolean;
  sending: boolean;
  error: string | null;
  status: SessionStatus | undefined;
  modelAvailable: boolean;
  modelName: string | null;
  onRefreshModel: () => Promise<void>;
  onDismissError: () => void;
  onPickExample: (text: string) => void;
  onSelectMode: (modeId: string) => void;
}

function textOf(part: TextPart): string {
  return typeof part.text === "string" ? part.text : "";
}

function isVisibleText(part: MessagePart): part is TextPart {
  if (part.type !== "text") return false;
  const textPart = part as TextPart;
  return !textPart.synthetic && !textPart.ignored && textOf(textPart).trim().length > 0;
}

function isReasoning(part: MessagePart): part is ReasoningPart {
  if (part.type !== "reasoning") return false;
  const reasoning = part as ReasoningPart;
  return typeof reasoning.text === "string" && reasoning.text.trim().length > 0;
}

function isFilePart(part: MessagePart): part is FilePart {
  if (part.type !== "file") return false;
  return typeof (part as FilePart).url === "string";
}

function isToolPart(part: MessagePart): part is ToolPart {
  if (part.type !== "tool") return false;
  const tool = part as ToolPart;
  return typeof tool.tool === "string" && Boolean(tool.state);
}

function ThinkingIndicator({ label }: { label: string }) {
  return (
    <div
      className="flex items-center gap-2.5 py-1.5 text-[13px] text-ink-muted"
      role="status"
      aria-live="polite"
    >
      <span className="flex items-center gap-1">
        {[0, 1, 2].map((index) => (
          <span
            key={index}
            className="thinking-dot size-1.5 rounded-full bg-nalar"
            style={{ animationDelay: `${index * 150}ms` }}
          />
        ))}
      </span>
      <span>{label}</span>
    </div>
  );
}

function ReasoningBlock({ part, streaming }: { part: ReasoningPart; streaming: boolean }) {
  const [open, setOpen] = React.useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="my-2">
      <CollapsibleTrigger asChild>
        <button
          type="button"
          className="group inline-flex items-center gap-1.5 rounded-lg py-1 text-[12px] font-medium text-ink-muted transition-colors hover:text-ink-soft"
        >
          <BrainIcon className="size-3.5 text-amber" />
          {streaming ? "Sedang berpikir…" : "Proses berpikir"}
          <ChevronDownIcon
            className={cn("size-3.5 transition-transform", open && "rotate-180")}
          />
        </button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="mt-1.5 border-l-2 border-line-strong/70 py-0.5 pl-3 text-[12.5px] leading-relaxed whitespace-pre-wrap text-ink-muted italic">
          {part.text}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function AssistantFilePart({ part }: { part: FilePart }) {
  const workspacePath = workspacePathFromUrl(part.url);
  const name = part.filename ?? workspacePath?.split("/").pop() ?? "Lampiran";
  if (workspacePath) {
    if (part.mime.startsWith("image/")) {
      return <AuthImage path={workspacePath} alt={name} />;
    }
    return (
      <div className="my-2 max-w-md">
        <FileCard path={workspacePath} name={name} />
      </div>
    );
  }
  if (part.url.startsWith("data:image/")) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={part.url}
        alt={name}
        className="my-2 max-h-[420px] w-auto rounded-xl border border-line bg-white object-contain"
      />
    );
  }
  return null;
}

function StreamingText({
  text,
  streaming,
}: {
  text: string;
  streaming: boolean;
}) {
  return <Markdown className={cn(streaming && "md-streaming")}>{text}</Markdown>;
}

function AssistantMessage({
  message,
  active,
  sending,
}: {
  message: MessageWithParts;
  active: boolean;
  sending: boolean;
}) {
  const info = message.info as AssistantMessageInfo;
  const parts = message.parts;
  const visible = parts.filter(
    (part) => isVisibleText(part) || isReasoning(part) || isToolPart(part) || isFilePart(part),
  );

  // Part terakhir yang masih relevan untuk penanda caret streaming.
  let streamingPartId: string | null = null;
  if (active && sending) {
    for (let index = parts.length - 1; index >= 0; index -= 1) {
      const part = parts[index];
      if (part.type === "step-start" || part.type === "step-finish") continue;
      if (isVisibleText(part)) streamingPartId = part.id;
      break;
    }
  }

  const answerText = visible
    .filter(isVisibleText)
    .map((part) => textOf(part))
    .join("\n\n");

  return (
    <div className="flex gap-3">
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-[9px] bg-nalar text-paper-raised shadow-[0_4px_10px_-6px_rgba(20,80,58,0.7)]">
        <LogoGlyph className="size-[17px]" />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        {visible.length === 0 && active ? (
          <ThinkingIndicator label="Nalar sedang berpikir…" />
        ) : null}

        {visible.map((part) => {
          if (isVisibleText(part)) {
            return (
              <StreamingText
                key={part.id}
                text={textOf(part)}
                streaming={part.id === streamingPartId}
              />
            );
          }
          if (isReasoning(part)) {
            return (
              <ReasoningBlock
                key={part.id}
                part={part}
                streaming={active && !part.time?.end}
              />
            );
          }
          if (isToolPart(part)) {
            return <ToolActivity key={part.id} part={part} />;
          }
          if (isFilePart(part)) {
            return <AssistantFilePart key={part.id} part={part} />;
          }
          return null;
        })}

        {active && sending && visible.length > 0 && streamingPartId === null ? (
          <ThinkingIndicator
            label={
              visible.some((part) => isToolPart(part) && part.state.status === "running")
                ? "Menjalankan alat…"
                : "Nalar sedang bekerja…"
            }
          />
        ) : null}

        {answerText && !active ? (
          <div className="mt-1.5 flex items-center gap-2">
            <CopyButton value={answerText} label="Salin jawaban" size="sm" />
            <span className="text-[10.5px] text-ink-muted/70">
              {formatTime(info.time.created)}
            </span>
          </div>
        ) : null}

        {info.error ? (
          <p className="mt-2 text-[12px] text-danger">
            Balasan berhenti karena kesalahan. Lihat petunjuk di bawah.
          </p>
        ) : null}
      </div>
    </div>
  );
}

function UserMessage({ message }: { message: MessageWithParts }) {
  const text = message.parts
    .filter(isVisibleText)
    .map((part) => textOf(part))
    .join("\n\n");
  if (!text) return null;

  return (
    <div className="flex justify-end">
      <div className="max-w-[90%] sm:max-w-[82%]">
        <div className="rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-[14.5px] leading-relaxed text-paper-raised shadow-[0_10px_24px_-18px_rgba(20,32,26,0.8)]">
          <p className="break-words whitespace-pre-wrap">{text}</p>
        </div>
        <p className="mt-1 pr-1 text-right text-[10.5px] text-ink-muted/70">
          {formatTime(message.info.time.created)}
        </p>
      </div>
    </div>
  );
}

function PendingUserBubble({ pending }: { pending: PendingUserMessage }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[90%] sm:max-w-[82%]">
        {pending.files.length > 0 ? (
          <div className="mb-1.5 flex flex-wrap justify-end gap-1.5">
            {pending.files.map((file) => (
              <span
                key={file.path}
                className="inline-flex max-w-[220px] items-center gap-1.5 rounded-full border border-line bg-paper-raised px-2.5 py-1 text-[11.5px] text-ink-soft"
              >
                <FileKindIcon kind={file.kind} className="size-3 shrink-0 text-nalar" />
                <span className="truncate">{file.name}</span>
                <span className="shrink-0 text-[10px] text-ink-muted">
                  {formatBytes(file.size)}
                </span>
              </span>
            ))}
          </div>
        ) : null}
        <div className="rounded-2xl rounded-br-md bg-ink/85 px-4 py-2.5 text-[14.5px] leading-relaxed text-paper-raised">
          <p className="break-words whitespace-pre-wrap">{pending.text}</p>
        </div>
        <p className="mt-1 pr-1 text-right text-[10.5px] text-ink-muted/70">Mengirim…</p>
      </div>
    </div>
  );
}

function LoadingConversation() {
  return (
    <div className="space-y-5 py-2" aria-label="Memuat percakapan">
      <div className="flex justify-end">
        <div className="h-11 w-[55%] animate-pulse rounded-2xl rounded-br-md bg-paper-sunk" />
      </div>
      <div className="flex gap-3">
        <div className="size-7 shrink-0 animate-pulse rounded-[9px] bg-paper-sunk" />
        <div className="flex-1 space-y-2.5 pt-1">
          <div className="h-3.5 w-[88%] animate-pulse rounded-full bg-paper-sunk" />
          <div className="h-3.5 w-[72%] animate-pulse rounded-full bg-paper-sunk" />
          <div className="h-3.5 w-[45%] animate-pulse rounded-full bg-paper-sunk" />
        </div>
      </div>
      <div className="flex items-center justify-center gap-2 pt-2 text-[12px] text-ink-muted">
        <LoaderCircleIcon className="size-3.5 animate-spin" />
        Memuat percakapan dari laptopmu…
      </div>
    </div>
  );
}

export function ChatView({
  modeId,
  messages,
  pendingUser,
  loading,
  sending,
  error,
  status,
  modelAvailable,
  modelName,
  onRefreshModel,
  onDismissError,
  onPickExample,
  onSelectMode,
}: ChatViewProps) {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const stickRef = React.useRef(true);
  const [showJump, setShowJump] = React.useState(false);
  const [checkingModel, setCheckingModel] = React.useState(false);
  const [refreshedOnce, setRefreshedOnce] = React.useState(false);

  const scrollToBottom = React.useCallback((behavior: ScrollBehavior = "auto") => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    stickRef.current = true;
    setShowJump(false);
  }, []);

  const handleScroll = React.useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickRef.current = distance < 140;
    setShowJump(distance > 260);
  }, []);

  // Pengguna baru saja mengirim pesan: selalu ikuti bagian bawah.
  React.useEffect(() => {
    if (pendingUser) {
      stickRef.current = true;
      scrollToBottom("auto");
    }
  }, [pendingUser, scrollToBottom]);

  // Saat berpindah percakapan, mulai dari dasar.
  React.useEffect(() => {
    if (loading) stickRef.current = true;
  }, [loading]);

  React.useEffect(() => {
    if (!stickRef.current) return;
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    setShowJump(false);
  }, [messages, pendingUser, loading, sending]);

  const lastMessage = messages.length > 0 ? messages[messages.length - 1] : null;
  const activeAssistant =
    lastMessage?.info.role === "assistant" &&
    !lastMessage.info.time.completed &&
    !lastMessage.info.error
      ? lastMessage
      : null;

  const showStandaloneThinking =
    sending &&
    (pendingUser !== null || !lastMessage || lastMessage.info.role === "user") &&
    !activeAssistant;

  const empty =
    !loading &&
    !sending &&
    messages.length === 0 &&
    !pendingUser &&
    !error;

  const thinkingLabel =
    pendingUser !== null ? "Mengirim pesan…" : (describeStatus(status) ?? "Nalar sedang berpikir…");

  const handleRefreshModel = async () => {
    setCheckingModel(true);
    try {
      await onRefreshModel();
      setRefreshedOnce(true);
    } finally {
      setCheckingModel(false);
    }
  };

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {!modelAvailable ? (
        <div className="border-b border-amber/25 bg-amber-soft/60 px-4 py-2.5 sm:px-6">
          <div className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-x-3 gap-y-2">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-amber/15 text-amber">
              <SparklesIcon className="size-3.5" />
            </span>
            <p className="min-w-0 flex-1 text-[12.5px] leading-snug text-ink-soft">
              <span className="font-semibold text-ink">Model gratis belum aktif.</span>{" "}
              Nalar tidak memakai model berbayar. Jalankan{" "}
              <code className="rounded bg-paper-raised/70 px-1 font-mono text-[11px]">
                nalar-helper login
              </code>{" "}
              di laptop, lalu periksa lagi.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleRefreshModel()}
              disabled={checkingModel}
              className="border-amber/30 bg-paper-raised/70 text-[12px]"
            >
              {checkingModel ? (
                <LoaderCircleIcon className="size-3.5 animate-spin" />
              ) : (
                <RefreshCwIcon className="size-3.5" />
              )}
              Periksa lagi
            </Button>
          </div>
          {refreshedOnce && !modelAvailable ? (
            <p className="mx-auto mt-1.5 w-full max-w-3xl text-[11.5px] text-[#7d4a20]">
              Tetap belum ada model gratis yang tersedia. Pastikan OpenCode 1.19.6 berjalan dan laptop terhubung ke internet.
            </p>
          ) : null}
        </div>
      ) : null}

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      >
        <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
          {loading ? (
            <LoadingConversation />
          ) : empty ? (
            <EmptyState modeId={modeId} onSelectMode={onSelectMode} onPickExample={onPickExample} />
          ) : (
            <div className="space-y-6">
              {messages.map((message) =>
                message.info.role === "user" ? (
                  <UserMessage key={message.info.id} message={message} />
                ) : (
                  <AssistantMessage
                    key={message.info.id}
                    message={message}
                    active={activeAssistant?.info.id === message.info.id}
                    sending={sending}
                  />
                ),
              )}

              {pendingUser ? <PendingUserBubble pending={pendingUser} /> : null}

              {showStandaloneThinking ? (
                <div className="flex gap-3">
                  <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-[9px] bg-nalar text-paper-raised">
                    <LogoGlyph className="size-[17px]" />
                  </span>
                  <div className="flex-1 pt-1.5">
                    <ThinkingIndicator label={thinkingLabel} />
                  </div>
                </div>
              ) : null}

              {error ? (
                <div
                  role="alert"
                  className="flex items-start gap-3 rounded-2xl border border-danger/25 bg-danger-soft/55 px-4 py-3"
                >
                  <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-danger" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold text-ink">Ada yang tersendat</p>
                    <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-soft">{error}</p>
                  </div>
                  <button
                    type="button"
                    onClick={onDismissError}
                    className="rounded-md p-1 text-ink-muted transition-colors hover:bg-paper-raised/70 hover:text-ink"
                    aria-label="Tutup pesan kesalahan"
                  >
                    <XIcon className="size-3.5" />
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>

      {showJump ? (
        <button
          type="button"
          onClick={() => scrollToBottom("smooth")}
          className="absolute bottom-4 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-line bg-paper-raised px-3.5 py-1.5 text-[12px] font-medium text-ink-soft shadow-[0_12px_30px_-16px_rgba(20,32,26,0.6)] transition-colors hover:border-line-strong hover:text-ink"
        >
          <ArrowDownIcon className="size-3.5" />
          Ke pesan terbaru
        </button>
      ) : null}

      {modelName && modelAvailable ? (
        <span className="sr-only">Model aktif: {modelName}</span>
      ) : null}
    </div>
  );
}
