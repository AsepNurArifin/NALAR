"use client";

import * as React from "react";
import {
  HistoryIcon,
  MoreHorizontalIcon,
  PencilIcon,
  PlusIcon,
  Settings2Icon,
  Trash2Icon,
  XIcon,
} from "lucide-react";

import { LogoMark } from "@/components/brand/logo";
import { ModeIcon } from "@/components/nalar/mode-icon";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useConnection } from "@/hooks/use-connection";
import { formatRelative, groupLabel } from "@/lib/format";
import { MODES } from "@/lib/modes";
import type { Session } from "@/lib/opencode/types";
import { cn } from "@/lib/utils";

export interface SidebarProps {
  sessions: Session[];
  loading: boolean;
  activeSessionId: string | null;
  mode: string;
  onSelectSession: (session: Session) => void;
  onNewChat: () => void;
  onSelectMode: (modeId: string) => void;
  onRequestRename: (session: Session) => void;
  onRequestDelete: (session: Session) => void;
  onOpenSettings: () => void;
  onCloseMobile?: () => void;
  className?: string;
}

function groupSessions(sessions: Session[]): Array<{ label: string; items: Session[] }> {
  const groups = new Map<string, Session[]>();
  for (const session of sessions) {
    const timestamp = session.time?.updated ?? session.time?.created ?? Date.now();
    const label = groupLabel(timestamp);
    const list = groups.get(label);
    if (list) list.push(session);
    else groups.set(label, [session]);
  }
  return [...groups.entries()].map(([label, items]) => ({ label, items }));
}

export function Sidebar({
  sessions,
  loading,
  activeSessionId,
  mode,
  onSelectSession,
  onNewChat,
  onSelectMode,
  onRequestRename,
  onRequestDelete,
  onOpenSettings,
  onCloseMobile,
  className,
}: SidebarProps) {
  const { model, helperStatus, opencodeUrl } = useConnection();
  const groups = React.useMemo(() => groupSessions(sessions), [sessions]);

  return (
    <aside
      className={cn(
        "ink-grain flex h-full w-[284px] shrink-0 flex-col bg-ink text-paper-raised",
        className,
      )}
    >
      {/* Kepala */}
      <div className="flex items-center justify-between px-5 pt-5 pb-4">
        <div className="flex items-center gap-2.5">
          <LogoMark tone="cream" className="size-8 rounded-[10px]" />
          <span className="flex flex-col leading-none">
            <span className="font-serif text-[23px] leading-none font-medium tracking-[-0.03em] text-paper-raised">
              nalar<span className="text-amber">.</span>
            </span>
            <span className="mt-1 text-[9px] tracking-[0.2em] text-paper-raised/45 uppercase">
              ruang berpikir
            </span>
          </span>
        </div>
        {onCloseMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-lg p-2 text-paper-raised/60 transition-colors hover:bg-white/10 hover:text-paper-raised lg:hidden"
            aria-label="Tutup menu"
          >
            <XIcon className="size-4" />
          </button>
        ) : null}
      </div>

      {/* Percakapan baru */}
      <div className="px-4">
        <button
          type="button"
          onClick={onNewChat}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-paper-raised px-4 py-2.5 text-[13.5px] font-semibold text-ink shadow-[0_8px_20px_-12px_rgba(0,0,0,0.6)] transition-colors hover:bg-white"
        >
          <PlusIcon className="size-4 text-nalar" />
          Percakapan baru
        </button>
      </div>

      {/* Mode */}
      <div className="mt-6 px-4">
        <p className="label-caps px-1 text-paper-raised/40">Mode</p>
        <nav className="mt-2 space-y-0.5" aria-label="Mode Nalar">
          {MODES.map((item) => {
            const active = item.id === mode && !activeSessionId;
            const isCurrent = item.id === mode;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectMode(item.id)}
                className={cn(
                  "group flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors",
                  active
                    ? "bg-white/10 text-paper-raised"
                    : isCurrent
                      ? "bg-white/[0.06] text-paper-raised"
                      : "text-paper-raised/65 hover:bg-white/[0.05] hover:text-paper-raised",
                )}
                title={item.description}
              >
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-lg border transition-colors",
                    isCurrent
                      ? "border-nalar/40 bg-nalar/30 text-[#b9dcc8]"
                      : "border-white/8 bg-white/[0.04] text-paper-raised/55 group-hover:text-paper-raised/85",
                  )}
                >
                  <ModeIcon icon={item.icon} className="size-[15px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-medium">{item.label}</span>
                  <span className="block truncate text-[11px] text-paper-raised/40">
                    {item.short}
                  </span>
                </span>
                {isCurrent ? (
                  <span className="size-1.5 shrink-0 rounded-full bg-amber" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Riwayat */}
      <div className="mt-6 flex min-h-0 flex-1 flex-col">
        <div className="flex items-center justify-between px-5">
          <p className="label-caps text-paper-raised/40">Riwayat</p>
          <HistoryIcon className="size-3.5 text-paper-raised/30" />
        </div>
        <div className="mt-2 min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          {loading && sessions.length === 0 ? (
            <div className="space-y-2 px-1.5">
              {[0, 1, 2, 3].map((index) => (
                <Skeleton key={index} className="h-9 w-full rounded-lg bg-white/[0.06]" />
              ))}
            </div>
          ) : sessions.length === 0 ? (
            <p className="px-2 py-3 text-[12px] leading-relaxed text-paper-raised/40">
              Percakapan yang kamu mulai akan muncul di sini, tersimpan di laptopmu.
            </p>
          ) : (
            <div className="space-y-4">
              {groups.map((group) => (
                <div key={group.label}>
                  <p className="px-2 pb-1.5 text-[10px] font-semibold tracking-[0.12em] text-paper-raised/35 uppercase">
                    {group.label}
                  </p>
                  <ul className="space-y-0.5">
                    {group.items.map((session) => {
                      const active = session.id === activeSessionId;
                      return (
                        <li key={session.id} className="group/item relative">
                          <button
                            type="button"
                            onClick={() => onSelectSession(session)}
                            className={cn(
                              "flex w-full items-center gap-2 rounded-lg py-2 pr-9 pl-2.5 text-left text-[12.5px] leading-snug transition-colors",
                              active
                                ? "bg-white/10 text-paper-raised"
                                : "text-paper-raised/65 hover:bg-white/[0.05] hover:text-paper-raised",
                            )}
                          >
                            <span
                              className={cn(
                                "size-1.5 shrink-0 rounded-full",
                                active ? "bg-amber" : "bg-transparent",
                              )}
                              aria-hidden="true"
                            />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate">
                                {session.title?.trim() || "Percakapan tanpa judul"}
                              </span>
                              <span className="block truncate text-[10.5px] text-paper-raised/35">
                                {formatRelative(session.time?.updated ?? session.time?.created ?? 0)}
                              </span>
                            </span>
                          </button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button
                                type="button"
                                className={cn(
                                  "absolute top-1/2 right-1.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-paper-raised/45 transition-all hover:bg-white/10 hover:text-paper-raised focus-visible:opacity-100",
                                  active
                                    ? "opacity-100"
                                    : "opacity-0 group-hover/item:opacity-100 data-[state=open]:opacity-100",
                                )}
                                aria-label={`Opsi untuk ${session.title ?? "percakapan"}`}
                                onClick={(event) => event.stopPropagation()}
                              >
                                <MoreHorizontalIcon className="size-3.5" />
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" sideOffset={4} className="w-44">
                              <DropdownMenuItem
                                onSelect={() => onRequestRename(session)}
                                className="gap-2"
                              >
                                <PencilIcon className="size-3.5" />
                                Ganti nama
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onSelect={() => onRequestDelete(session)}
                                variant="destructive"
                                className="gap-2"
                              >
                                <Trash2Icon className="size-3.5" />
                                Hapus
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Kaki */}
      <div className="border-t border-white/8 px-4 py-4">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-white/[0.06]"
        >
          <span className="relative flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/[0.06]">
            <span className="size-2 rounded-full bg-[#6fc79a] shadow-[0_0_0_3px_rgba(111,199,154,0.16)]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12.5px] font-medium text-paper-raised">
              Terhubung ke OpenCode
            </span>
            <span className="block truncate text-[11px] text-paper-raised/45">
              {model ? model.name : "Belum ada model gratis"}
            </span>
          </span>
          <Settings2Icon className="size-4 shrink-0 text-paper-raised/45" />
        </button>
        <p className="mt-2 truncate px-2 font-mono text-[10px] text-paper-raised/25">
          {helperStatus ? `helper · ${helperStatus.workspaceName}` : opencodeUrl.replace(/^https?:\/\//, "")}
        </p>
      </div>
    </aside>
  );
}
