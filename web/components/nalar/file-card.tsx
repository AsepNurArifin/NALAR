"use client";

import * as React from "react";
import {
  DownloadIcon,
  FileCode2Icon,
  FileIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  ImageIcon,
  LoaderCircleIcon,
} from "lucide-react";

import { useFileAccess } from "@/components/nalar/file-access";
import { fileKind, fileKindLabel, type FileKind } from "@/lib/files";
import { formatBytes } from "@/lib/format";
import { cn } from "@/lib/utils";

export function FileKindIcon({ kind, className }: { kind: FileKind; className?: string }) {
  switch (kind) {
    case "spreadsheet":
      return <FileSpreadsheetIcon className={className} />;
    case "document":
      return <FileTextIcon className={className} />;
    case "image":
      return <ImageIcon className={className} />;
    case "code":
      return <FileCode2Icon className={className} />;
    default:
      return <FileIcon className={className} />;
  }
}

export function FileCard({
  path,
  name,
  size,
  kind,
  compact = false,
  className,
}: {
  path: string;
  name?: string;
  size?: number;
  kind?: FileKind;
  compact?: boolean;
  className?: string;
}) {
  const { download } = useFileAccess();
  const [busy, setBusy] = React.useState(false);
  const displayName = name ?? path.split("/").pop() ?? path;
  const resolvedKind = kind ?? fileKind(displayName);

  const handleDownload = async () => {
    setBusy(true);
    try {
      await download(path, displayName);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={cn(
        "group flex items-center gap-2.5 rounded-xl border border-line bg-paper-raised px-3 py-2.5 transition-colors hover:border-line-strong",
        compact && "rounded-lg px-2.5 py-2",
        className,
      )}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-nalar-soft text-nalar-deep">
        <FileKindIcon kind={resolvedKind} className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium text-ink">{displayName}</span>
        <span className="block truncate font-mono text-[10px] text-ink-muted">
          {fileKindLabel(resolvedKind)}
          {size ? ` · ${formatBytes(size)}` : ""} · {path}
        </span>
      </span>
      <button
        type="button"
        onClick={() => void handleDownload()}
        disabled={busy}
        className="flex size-8 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-paper-sunk hover:text-ink disabled:opacity-50"
        aria-label={`Unduh ${displayName}`}
      >
        {busy ? <LoaderCircleIcon className="size-4 animate-spin" /> : <DownloadIcon className="size-4" />}
      </button>
    </div>
  );
}
