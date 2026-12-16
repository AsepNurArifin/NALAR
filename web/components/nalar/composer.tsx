"use client";

import * as React from "react";
import {
  ArrowUpIcon,
  CircleAlertIcon,
  LoaderCircleIcon,
  PaperclipIcon,
  RotateCwIcon,
  SparklesIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";

import { FileKindIcon } from "@/components/nalar/file-card";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { attachmentSummary, type AttachmentItem, type UseAttachmentsResult } from "@/hooks/use-attachments";
import { getMode } from "@/lib/modes";
import type { UploadedFile } from "@/lib/opencode/types";
import { loadDrafts, saveDraft } from "@/lib/storage";
import { cn } from "@/lib/utils";

export interface ComposerSeed {
  text: string;
  nonce: number;
}

export interface ComposerProps {
  modeId: string;
  draftKey: string;
  sending: boolean;
  modelAvailable: boolean;
  modelName: string | null;
  attachments: UseAttachmentsResult;
  seed: ComposerSeed | null;
  onSend: (text: string, files: UploadedFile[]) => Promise<boolean>;
  onStop: () => Promise<void>;
}

function AttachmentChip({
  item,
  onRemove,
  onRetry,
}: {
  item: AttachmentItem;
  onRemove: () => void;
  onRetry: () => void;
}) {
  const failed = item.status === "error";
  return (
    <div
      className={cn(
        "relative flex min-w-0 max-w-[260px] items-center gap-2 overflow-hidden rounded-xl border px-2.5 py-1.5",
        failed
          ? "border-danger/30 bg-danger-soft/40"
          : "border-line bg-paper",
      )}
    >
      <span
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-lg",
          failed ? "bg-danger/10 text-danger" : "bg-nalar-soft text-nalar-deep",
        )}
      >
        {failed ? (
          <CircleAlertIcon className="size-3.5" />
        ) : (
          <FileKindIcon kind={item.kind} className="size-3.5" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12px] leading-tight font-medium text-ink">
          {item.name}
        </span>
        <span
          className={cn(
            "mt-0.5 block truncate text-[10.5px] leading-tight",
            failed ? "text-danger" : "text-ink-muted",
          )}
          title={item.error}
        >
          {attachmentSummary(item)}
        </span>
      </span>
      {failed ? (
        <button
          type="button"
          onClick={onRetry}
          className="flex size-6 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-paper-sunk hover:text-ink"
          aria-label={`Coba unggah lagi ${item.name}`}
        >
          <RotateCwIcon className="size-3" />
        </button>
      ) : null}
      <button
        type="button"
        onClick={onRemove}
        className="flex size-6 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-paper-sunk hover:text-ink"
        aria-label={`Hapus lampiran ${item.name}`}
      >
        <XIcon className="size-3" />
      </button>
      {item.status === "uploading" ? (
        <span
          className="absolute inset-x-0 bottom-0 h-0.5 bg-nalar/15"
          aria-hidden="true"
        >
          <span
            className="block h-full bg-nalar transition-[width] duration-150"
            style={{ width: `${Math.round(item.progress * 100)}%` }}
          />
        </span>
      ) : null}
    </div>
  );
}

export function Composer({
  modeId,
  draftKey,
  sending,
  modelAvailable,
  modelName,
  attachments,
  seed,
  onSend,
  onStop,
}: ComposerProps) {
  const mode = getMode(modeId);
  const [text, setText] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const initialised = React.useRef(false);

  // Muat draf sekali saat komposer dipasang untuk percakapan ini.
  React.useEffect(() => {
    if (initialised.current) return;
    initialised.current = true;
    const draft = loadDrafts()[draftKey] ?? "";
    if (draft) setText(draft);
  }, [draftKey]);

  // Simpan draf dengan jeda singkat agar tidak menulis storage tiap ketikan.
  React.useEffect(() => {
    if (!initialised.current) return;
    const timer = window.setTimeout(() => saveDraft(draftKey, text), 300);
    return () => window.clearTimeout(timer);
  }, [draftKey, text]);

  // Contoh dari EmptyState mengisi komposer.
  React.useEffect(() => {
    if (!seed) return;
    setText(seed.text);
    const el = textareaRef.current;
    if (el) {
      el.focus();
      requestAnimationFrame(() => {
        el.setSelectionRange(seed.text.length, seed.text.length);
      });
    }
  }, [seed]);

  // Auto-tinggi textarea.
  React.useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);

  const busy = sending || submitting;
  const canSend =
    !busy &&
    modelAvailable &&
    !attachments.uploading &&
    (text.trim().length > 0 || attachments.uploaded.length > 0);

  const submit = async () => {
    if (!canSend || submitting) return;
    const keyAtSend = draftKey;
    const outgoingText = text;
    setSubmitting(true);
    try {
      const ok = await onSend(outgoingText, attachments.uploaded);
      if (ok) {
        setText("");
        saveDraft(keyAtSend, "");
        attachments.clear();
        const el = textareaRef.current;
        if (el) el.style.height = "auto";
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submit();
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const files = event.clipboardData?.files;
    if (files && files.length > 0 && attachments.ready) {
      event.preventDefault();
      attachments.addFiles(files);
    }
  };

  const pickFiles = () => {
    if (!attachments.ready) return;
    fileInputRef.current?.click();
  };

  const supportingText = !attachments.ready
    ? "Lampiran butuh helper — sambungkan lewat helper untuk mengunggah file."
    : attachments.uploading
      ? "Menunggu lampiran selesai diunggah…"
      : "Enter untuk kirim · Shift+Enter untuk baris baru";

  return (
    <div className="relative shrink-0 px-4 pb-3 sm:px-6 sm:pb-4">
      <div className="pointer-events-none absolute inset-x-0 -top-5 h-5 bg-gradient-to-t from-paper to-transparent" />
      <div className="relative mx-auto w-full max-w-3xl">
        <div
          className={cn(
            "rounded-[22px] border bg-paper-raised shadow-[0_18px_45px_-32px_rgba(20,32,26,0.55)] transition-[border-color,box-shadow]",
            focused ? "border-nalar/55 shadow-[0_18px_45px_-30px_rgba(20,80,58,0.55)]" : "border-line",
          )}
        >
          {attachments.items.length > 0 ? (
            <div className="flex flex-wrap gap-2 px-3 pt-3">
              {attachments.items.map((item) => (
                <AttachmentChip
                  key={item.id}
                  item={item}
                  onRemove={() => attachments.remove(item.id)}
                  onRetry={() => attachments.retry(item.id)}
                />
              ))}
            </div>
          ) : null}

          <label htmlFor="nalar-composer" className="sr-only">
            Tulis pesan untuk Nalar
          </label>
          <textarea
            id="nalar-composer"
            ref={textareaRef}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            rows={1}
            placeholder={mode.placeholder}
            disabled={submitting && !sending}
            className="block max-h-[200px] min-h-[52px] w-full resize-none bg-transparent px-4 pt-3.5 pb-1.5 text-[14.5px] leading-relaxed text-ink outline-none placeholder:text-ink-muted/65 disabled:opacity-60"
          />

          <div className="flex items-center justify-between gap-2 px-2.5 pt-1 pb-2.5">
            <div className="flex min-w-0 items-center gap-1.5">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="hidden"
                onChange={(event) => {
                  if (event.target.files && event.target.files.length > 0) {
                    attachments.addFiles(event.target.files);
                  }
                  event.target.value = "";
                }}
              />
              {attachments.ready ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={pickFiles}
                      disabled={busy}
                      className="flex size-8 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-paper-sunk hover:text-ink disabled:opacity-40"
                      aria-label="Lampirkan file"
                    >
                      <PaperclipIcon className="size-[17px]" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>Lampirkan file (maks. 20 MB)</TooltipContent>
                </Tooltip>
              ) : (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg text-ink-muted/40">
                      <PaperclipIcon className="size-[17px]" />
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>Lampiran butuh helper</TooltipContent>
                </Tooltip>
              )}

              {modelAvailable && modelName ? (
                <span className="hidden min-w-0 items-center gap-1.5 truncate rounded-full border border-line/80 bg-paper px-2.5 py-1 text-[11px] text-ink-muted sm:inline-flex">
                  <SparklesIcon className="size-3 shrink-0 text-amber" />
                  <span className="truncate">Gratis · {modelName}</span>
                </span>
              ) : null}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {sending ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void onStop()}
                  className="h-9 rounded-xl border-line-strong px-3.5 text-[12.5px]"
                >
                  <SquareIcon className="size-3 fill-current" />
                  Stop
                </Button>
              ) : null}
              <button
                type="button"
                onClick={() => void submit()}
                disabled={!canSend}
                aria-label="Kirim pesan"
                className={cn(
                  "flex size-9 items-center justify-center rounded-xl transition-all",
                  canSend
                    ? "bg-nalar text-paper-raised shadow-[0_8px_18px_-10px_rgba(20,80,58,0.9)] hover:bg-nalar-deep active:translate-y-px"
                    : "bg-paper-sunk text-ink-muted/50",
                )}
              >
                {submitting && !sending ? (
                  <LoaderCircleIcon className="size-4 animate-spin" />
                ) : (
                  <ArrowUpIcon className="size-[18px]" />
                )}
              </button>
            </div>
          </div>
        </div>

        <div className="mt-2 flex items-center justify-between gap-3 px-1.5">
          <p className="truncate text-[11px] text-ink-muted">{supportingText}</p>
          <p className="hidden shrink-0 text-[11px] text-ink-muted/80 sm:block">
            Nalar bisa keliru — periksa hasil penting.
          </p>
        </div>
      </div>
    </div>
  );
}
