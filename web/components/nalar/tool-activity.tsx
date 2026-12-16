"use client";

import * as React from "react";
import {
  BotIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleAlertIcon,
  FilePenLineIcon,
  FilePlus2Icon,
  FileTextIcon,
  FolderIcon,
  GlobeIcon,
  ListChecksIcon,
  LoaderCircleIcon,
  SearchIcon,
  TerminalIcon,
  WrenchIcon,
} from "lucide-react";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { describeTool, toolSubject, type ToolCopy } from "@/lib/opencode/permissions";
import type { ToolPart } from "@/lib/opencode/types";
import { cn } from "@/lib/utils";

function ToolIcon({ icon, className }: { icon: ToolCopy["icon"]; className?: string }) {
  switch (icon) {
    case "terminal":
      return <TerminalIcon className={className} />;
    case "file-pen":
      return <FilePenLineIcon className={className} />;
    case "file-plus":
      return <FilePlus2Icon className={className} />;
    case "file-text":
      return <FileTextIcon className={className} />;
    case "folder":
      return <FolderIcon className={className} />;
    case "search":
      return <SearchIcon className={className} />;
    case "globe":
      return <GlobeIcon className={className} />;
    case "bot":
      return <BotIcon className={className} />;
    case "checklist":
      return <ListChecksIcon className={className} />;
    default:
      return <WrenchIcon className={className} />;
  }
}

function StatusIcon({ status }: { status: ToolPart["state"]["status"] }) {
  if (status === "completed") return <CheckIcon className="size-3.5 text-nalar" />;
  if (status === "error") return <CircleAlertIcon className="size-3.5 text-danger" />;
  return <LoaderCircleIcon className="size-3.5 animate-spin text-amber" />;
}

function pretty(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

export function ToolActivity({ part }: { part: ToolPart }) {
  const [open, setOpen] = React.useState(false);
  const copy = describeTool(part.tool);
  const subject = toolSubject(part);
  const state = part.state;
  const status = state.status;

  const input = pretty(state.input);
  const output =
    state.status === "completed" ? state.output : state.status === "error" ? state.error : "";
  const metadata =
    "metadata" in state && state.metadata ? pretty(state.metadata) : "";

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="my-2">
      <div
        className={cn(
          "overflow-hidden rounded-xl border transition-colors",
          status === "error"
            ? "border-danger/25 bg-danger-soft/30"
            : "border-line bg-paper-raised/70",
        )}
      >
        <CollapsibleTrigger asChild>
          <button
            type="button"
            className="flex w-full items-center gap-2.5 px-3 py-2.5 text-left hover:bg-paper-sunk/50"
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-paper-sunk text-ink-soft">
              <ToolIcon icon={copy.icon} className="size-3.5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-ink">
                {copy.label}
                <StatusIcon status={status} />
              </span>
              {subject ? (
                <span className="mt-0.5 block truncate font-mono text-[10.5px] text-ink-muted">
                  {subject}
                </span>
              ) : null}
            </span>
            <ChevronDownIcon
              className={cn(
                "size-3.5 shrink-0 text-ink-muted transition-transform",
                open && "rotate-180",
              )}
            />
          </button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="space-y-3 border-t border-line/70 px-3 py-3">
            {input ? (
              <div>
                <p className="label-caps mb-1 text-ink-muted">Masukan</p>
                <pre className="max-h-56 overflow-auto rounded-lg bg-ink/[0.04] p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap text-ink-soft">
                  {input.length > 6000 ? `${input.slice(0, 6000)}\n…dipotong` : input}
                </pre>
              </div>
            ) : null}
            {output ? (
              <div>
                <p className="label-caps mb-1 text-ink-muted">
                  {status === "error" ? "Kesalahan" : "Keluaran"}
                </p>
                <pre
                  className={cn(
                    "max-h-72 overflow-auto rounded-lg p-2.5 font-mono text-[11px] leading-relaxed whitespace-pre-wrap",
                    status === "error"
                      ? "bg-danger-soft/60 text-danger"
                      : "bg-ink/[0.04] text-ink-soft",
                  )}
                >
                  {output.length > 12000 ? `${output.slice(0, 12000)}\n…dipotong` : output}
                </pre>
              </div>
            ) : null}
            {metadata ? (
              <details className="text-[11px] text-ink-muted">
                <summary className="cursor-pointer select-none">Detail teknis</summary>
                <pre className="mt-1.5 max-h-48 overflow-auto rounded-lg bg-ink/[0.04] p-2 font-mono whitespace-pre-wrap">
                  {metadata}
                </pre>
              </details>
            ) : null}
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  );
}
