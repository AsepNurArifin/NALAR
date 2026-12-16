import { cn } from "@/lib/utils";

export function LogoGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" className={cn("size-[22px]", className)} aria-hidden="true">
      <path
        d="M8.5 23.5V11.2c0-1.5 1.8-2.2 2.8-1.1l9.4 9.1c1 1 2.8.2 2.8-1.3v-7.4"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="23.5" cy="23.5" r="2" fill="currentColor" />
    </svg>
  );
}

export function LogoMark({
  className,
  tone = "green",
}: {
  className?: string;
  tone?: "green" | "cream" | "ink";
}) {
  const bg =
    tone === "green" ? "bg-nalar text-paper-raised" : tone === "cream" ? "bg-paper-raised text-ink" : "bg-ink text-paper-raised";

  return (
    <span
      className={cn(
        "inline-flex size-9 shrink-0 items-center justify-center rounded-[11px] shadow-[0_1px_0_rgba(255,255,255,0.25)_inset,0_4px_10px_-6px_rgba(20,32,26,0.5)]",
        bg,
        className,
      )}
      aria-hidden="true"
    >
      <LogoGlyph />
    </span>
  );
}

export function Wordmark({
  className,
  tone = "ink",
  showTagline = false,
}: {
  className?: string;
  tone?: "ink" | "cream";
  showTagline?: boolean;
}) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <LogoMark tone={tone === "cream" ? "cream" : "green"} />
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            "font-serif text-[26px] leading-none font-medium tracking-[-0.03em]",
            tone === "cream" ? "text-paper-raised" : "text-ink",
          )}
        >
          nalar<span className="text-amber">.</span>
        </span>
        {showTagline ? (
          <span
            className={cn(
              "mt-1 text-[10px] tracking-[0.18em] uppercase",
              tone === "cream" ? "text-paper-raised/45" : "text-ink-muted",
            )}
          >
            ruang berpikir
          </span>
        ) : null}
      </span>
    </span>
  );
}
