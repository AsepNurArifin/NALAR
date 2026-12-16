"use client";

import * as React from "react";

import { useConnection } from "@/hooks/use-connection";
import { OpenCodeError } from "@/lib/opencode/client";
import type { OpenCodeEvent } from "@/lib/opencode/types";

export type StreamPhase = "idle" | "connecting" | "open" | "reconnecting" | "closed";

type Listener = (event: OpenCodeEvent) => void;

interface EventStreamContextValue {
  phase: StreamPhase;
  revision: number;
  error: string | null;
  subscribe: (listener: Listener) => () => void;
}

const EventStreamContext = React.createContext<EventStreamContextValue | null>(null);

export function EventStreamProvider({ children }: { children: React.ReactNode }) {
  const { client, phase: connectionPhase } = useConnection();
  const [phase, setPhase] = React.useState<StreamPhase>("idle");
  const [revision, setRevision] = React.useState(0);
  const [error, setError] = React.useState<string | null>(null);
  const listeners = React.useRef(new Set<Listener>());

  const subscribe = React.useCallback((listener: Listener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  React.useEffect(() => {
    if (connectionPhase !== "connected" || !client) {
      setPhase("idle");
      return;
    }

    let stopped = false;
    let attempt = 0;
    let controller: AbortController | null = null;

    const handle = (event: OpenCodeEvent) => {
      for (const listener of listeners.current) {
        try {
          listener(event);
        } catch {
          // Satu listener yang gagal tidak boleh mematikan stream.
        }
      }
    };

    const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    const run = async () => {
      while (!stopped) {
        controller = new AbortController();
        setPhase(attempt === 0 ? "connecting" : "reconnecting");

        try {
          await client.streamEvents(
            handle,
            controller.signal,
            () => {
              attempt = 0;
              setError(null);
              setPhase("open");
              setRevision((value) => value + 1);
            },
          );
          if (stopped) return;
          setPhase("reconnecting");
        } catch (cause) {
          if (stopped) return;
          if (
            cause instanceof OpenCodeError &&
            (cause.kind === "unauthorized" || cause.kind === "forbidden")
          ) {
            setError("Stream OpenCode menolak password. Sambungkan ulang.");
            setPhase("closed");
            return;
          }
          setError(
            cause instanceof Error
              ? cause.message
              : "Koneksi ke OpenCode terputus. Mencoba lagi…",
          );
          setPhase("reconnecting");
        }

        attempt += 1;
        const delay = Math.min(15000, 700 * 2 ** Math.min(attempt, 5)) + Math.random() * 350;
        await sleep(delay);
      }
    };

    void run();

    return () => {
      stopped = true;
      controller?.abort();
    };
  }, [client, connectionPhase]);

  const value: EventStreamContextValue = {
    phase,
    revision,
    error,
    subscribe,
  };

  return <EventStreamContext.Provider value={value}>{children}</EventStreamContext.Provider>;
}

export function useEventStream(): EventStreamContextValue {
  const context = React.useContext(EventStreamContext);
  if (!context) {
    throw new Error("useEventStream harus dipakai di dalam EventStreamProvider");
  }
  return context;
}

export function useOpenCodeEvent(listener: Listener, deps: React.DependencyList = []) {
  const { subscribe } = useEventStream();
  const listenerRef = React.useRef(listener);
  listenerRef.current = listener;

  React.useEffect(() => {
    return subscribe((event) => listenerRef.current(event));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subscribe, ...deps]);
}
