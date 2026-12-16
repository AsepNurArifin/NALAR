"use client";

import * as React from "react";

import { Wordmark } from "@/components/brand/logo";
import { ConnectScreen } from "@/components/nalar/connect-screen";
import { FileAccessProvider } from "@/components/nalar/file-access";
import { Workspace } from "@/components/nalar/workspace";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ConnectionProvider, useConnection } from "@/hooks/use-connection";
import { EventStreamProvider } from "@/hooks/use-event-stream";

function BootSplash() {
  return (
    <main className="paper-grain flex min-h-dvh flex-col items-center justify-center gap-5 bg-paper">
      <div className="animate-pulse">
        <Wordmark showTagline />
      </div>
      <p className="text-sm text-ink-muted">Menyiapkan ruang berpikirmu…</p>
    </main>
  );
}

function AppGate() {
  const { phase } = useConnection();

  if (phase === "booting") return <BootSplash />;
  if (phase !== "connected") return <ConnectScreen />;
  return <Workspace />;
}

export function NalarApp() {
  return (
    <ConnectionProvider>
      <EventStreamProvider>
        <FileAccessProvider>
          <TooltipProvider delayDuration={250}>
            <AppGate />
            <Toaster />
          </TooltipProvider>
        </FileAccessProvider>
      </EventStreamProvider>
    </ConnectionProvider>
  );
}
