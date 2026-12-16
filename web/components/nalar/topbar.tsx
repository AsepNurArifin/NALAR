"use client";

import * as React from "react";
import {
  ChevronDownIcon,
  FilesIcon,
  MenuIcon,
  PanelLeftIcon,
  Settings2Icon,
  WifiOffIcon,
} from "lucide-react";

import { ModeIcon } from "@/components/nalar/mode-icon";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useEventStream } from "@/hooks/use-event-stream";
import { getMode, MODES } from "@/lib/modes";
import { cn } from "@/lib/utils";

export interface TopbarProps {
  title: string;
  mode: string;
  resultsCount: number;
  resultsOpen: boolean;
  onOpenMobileNav: () => void;
  onToggleSidebar: () => void;
  onToggleResults: () => void;
  onSelectMode: (modeId: string) => void;
  onOpenSettings: () => void;
}

export function Topbar({
  title,
  mode,
  resultsCount,
  resultsOpen,
  onOpenMobileNav,
  onToggleSidebar,
  onToggleResults,
  onSelectMode,
  onOpenSettings,
}: TopbarProps) {
  const { phase: streamPhase } = useEventStream();
  const current = getMode(mode);
  const streamTrouble = streamPhase === "reconnecting" || streamPhase === "closed";

  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-paper/85 px-3 backdrop-blur-sm sm:px-4">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="lg:hidden"
        onClick={onOpenMobileNav}
        aria-label="Buka menu"
      >
        <MenuIcon className="size-[18px]" />
      </Button>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="hidden lg:inline-flex"
            onClick={onToggleSidebar}
            aria-label="Tampilkan atau sembunyikan sidebar"
          >
            <PanelLeftIcon className="size-[18px]" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Tampilkan / sembunyikan panel</TooltipContent>
      </Tooltip>

      {/* Pemilih mode */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="inline-flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-paper-sunk"
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-nalar-soft text-nalar-deep">
              <ModeIcon icon={current.icon} className="size-3.5" />
            </span>
            <span className="min-w-0">
              <span className="block text-[10px] leading-none font-semibold tracking-[0.14em] text-ink-muted uppercase">
                Mode {current.number}
              </span>
              <span className="mt-0.5 flex items-center gap-1 text-[13px] leading-tight font-semibold text-ink">
                <span className="truncate">{current.label}</span>
                <ChevronDownIcon className="size-3.5 shrink-0 text-ink-muted" />
              </span>
            </span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" sideOffset={6} className="w-72">
          <DropdownMenuLabel className="label-caps text-ink-muted">
            Pilih mode untuk percakapan baru
          </DropdownMenuLabel>
          {MODES.map((item) => (
            <DropdownMenuItem
              key={item.id}
              onSelect={() => onSelectMode(item.id)}
              className="items-start gap-2.5 py-2"
            >
              <span
                className={cn(
                  "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg",
                  item.id === mode
                    ? "bg-nalar text-paper-raised"
                    : "bg-paper-sunk text-ink-soft",
                )}
              >
                <ModeIcon icon={item.icon} className="size-3.5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium text-ink">{item.label}</span>
                <span className="block text-[11.5px] leading-snug text-ink-muted">
                  {item.description}
                </span>
              </span>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>

      <div className="mx-1 hidden h-6 w-px bg-line sm:block" />
      <h1 className="hidden min-w-0 flex-1 truncate font-sans text-[13px] font-medium text-ink-muted sm:block">
        {title}
      </h1>
      <div className="flex-1 sm:hidden" />

      {streamTrouble ? (
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber/30 bg-amber-soft/70 px-2.5 py-1 text-[11px] font-medium text-[#7d4a20]">
          <WifiOffIcon className="size-3" />
          {streamPhase === "closed" ? "Stream terputus" : "Menyambung ulang…"}
        </span>
      ) : null}

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onToggleResults}
            aria-label="Tampilkan atau sembunyikan file hasil"
            aria-pressed={resultsOpen}
            className={cn("relative", resultsOpen && "bg-paper-sunk text-ink")}
          >
            <FilesIcon className="size-[18px]" />
            {resultsCount > 0 ? (
              <span className="absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-amber px-1 text-[9.5px] leading-4 font-semibold text-paper-raised">
                {resultsCount > 9 ? "9+" : resultsCount}
              </span>
            ) : null}
          </Button>
        </TooltipTrigger>
        <TooltipContent>File hasil &amp; unduhan</TooltipContent>
      </Tooltip>

      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={onOpenSettings}
        aria-label="Pengaturan koneksi"
      >
        <Settings2Icon className="size-[18px]" />
      </Button>
    </header>
  );
}
