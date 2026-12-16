"use client";

import type { CSSProperties } from "react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

function Toaster(props: ToasterProps) {
  return (
    <Sonner
      theme="light"
      position="bottom-right"
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast !rounded-xl !border !border-line !bg-paper-raised !text-ink !shadow-[0_18px_50px_-24px_rgba(20,32,26,0.5)]",
          description: "!text-ink-muted",
          actionButton: "!bg-nalar !text-paper-raised",
          cancelButton: "!bg-paper-sunk !text-ink-soft",
          error: "!border-danger/40",
          success: "!border-nalar/30",
        },
      }}
      style={
        {
          "--normal-bg": "var(--paper-raised)",
          "--normal-text": "var(--ink)",
          "--normal-border": "var(--line)",
        } as CSSProperties
      }
      {...props}
    />
  );
}

export { Toaster };
