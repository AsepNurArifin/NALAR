"use client";

import * as React from "react";
import { ArrowUpRightIcon, PaperclipIcon, SparklesIcon } from "lucide-react";

import { ModeIcon } from "@/components/nalar/mode-icon";
import { getMode, MODES } from "@/lib/modes";
import { cn } from "@/lib/utils";

export function EmptyState({
  modeId,
  onSelectMode,
  onPickExample,
}: {
  modeId: string;
  onSelectMode: (modeId: string) => void;
  onPickExample: (text: string) => void;
}) {
  const mode = getMode(modeId);

  return (
    <div className="mx-auto w-full max-w-2xl px-1 py-6 sm:py-10">
      <div className="animate-fade-up">
        <p className="label-caps flex items-center gap-2 text-amber">
          <span>
            Mode {mode.number} · {mode.short}
          </span>
        </p>
        <h2 className="serif-display mt-4 text-[2.15rem] text-ink sm:text-[2.8rem]">
          {mode.emptyTitle}
        </h2>
        <p className="mt-3 max-w-lg text-[14.5px] leading-relaxed text-ink-soft">
          {mode.description}
        </p>
      </div>

      {/* Pemilih mode */}
      <div className="animate-fade-up mt-7 grid grid-cols-2 gap-2 sm:grid-cols-4" style={{ animationDelay: "60ms" }}>
        {MODES.map((item) => {
          const active = item.id === mode.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectMode(item.id)}
              className={cn(
                "group flex flex-col items-start gap-2.5 rounded-2xl border p-3 text-left transition-all",
                active
                  ? "border-nalar/45 bg-nalar-soft/60 shadow-[0_10px_24px_-18px_rgba(20,80,58,0.8)]"
                  : "border-line bg-paper-raised/60 hover:border-line-strong hover:bg-paper-raised",
              )}
              aria-pressed={active}
            >
              <span
                className={cn(
                  "flex size-8 items-center justify-center rounded-lg transition-colors",
                  active
                    ? "bg-nalar text-paper-raised"
                    : "bg-paper-sunk text-ink-soft group-hover:bg-nalar-soft group-hover:text-nalar-deep",
                )}
              >
                <ModeIcon icon={item.icon} className="size-4" />
              </span>
              <span>
                <span className="block text-[12.5px] leading-tight font-semibold text-ink">
                  {item.label}
                </span>
                <span className="mt-1 block text-[11px] leading-snug text-ink-muted">
                  {item.short}
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Contoh */}
      <div className="animate-fade-up mt-8" style={{ animationDelay: "120ms" }}>
        <p className="label-caps flex items-center gap-1.5 text-ink-muted">
          <SparklesIcon className="size-3 text-amber" />
          Coba salah satu
        </p>
        <div className="mt-2.5 space-y-1.5">
          {mode.examples.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => onPickExample(example)}
              className="group flex w-full items-center justify-between gap-3 rounded-xl border border-transparent bg-paper-raised/50 px-3.5 py-2.5 text-left text-[13.5px] text-ink-soft transition-all hover:border-line hover:bg-paper-raised hover:text-ink"
            >
              <span>“{example}”</span>
              <ArrowUpRightIcon className="size-3.5 shrink-0 text-ink-muted/50 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-nalar" />
            </button>
          ))}
        </div>
      </div>

      {mode.acceptsFiles ? (
        <p className="animate-fade-up mt-6 flex items-center gap-1.5 text-[12px] text-ink-muted" style={{ animationDelay: "160ms" }}>
          <PaperclipIcon className="size-3.5" />
          Kamu juga bisa menyeret file ke jendela ini — PDF, Word, Excel, CSV, gambar,
          atau kode.
        </p>
      ) : null}
    </div>
  );
}
