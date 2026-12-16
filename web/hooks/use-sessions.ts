"use client";

import * as React from "react";

import { useOpenCodeEvent } from "@/hooks/use-event-stream";
import type { OpenCodeClient } from "@/lib/opencode/client";
import type { Session } from "@/lib/opencode/types";

export interface UseSessionsResult {
  sessions: Session[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  create: (input: { title: string; agent: string }) => Promise<Session>;
  rename: (id: string, title: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  upsert: (session: Session) => void;
}

function sortSessions(list: Session[]): Session[] {
  return [...list].sort((a, b) => (b.time?.updated ?? 0) - (a.time?.updated ?? 0));
}

function upsertSession(list: Session[], session: Session): Session[] {
  const filtered = list.filter((item) => item.id !== session.id);
  return sortSessions([session, ...filtered]);
}

export function useSessions(client: OpenCodeClient | null): UseSessionsResult {
  const [sessions, setSessions] = React.useState<Session[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const refresh = React.useCallback(async () => {
    if (!client) {
      setSessions([]);
      setLoading(false);
      return;
    }
    try {
      const list = await client.sessions();
      setSessions(sortSessions(list));
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Riwayat tidak bisa dibaca.");
    } finally {
      setLoading(false);
    }
  }, [client]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  useOpenCodeEvent((event) => {
    switch (event.type) {
      case "session.created":
      case "session.updated": {
        const properties = event.properties as { info?: Session };
        if (properties.info && !properties.info.parentID) {
          setSessions((current) => upsertSession(current, properties.info as Session));
        }
        break;
      }
      case "session.deleted": {
        const properties = event.properties as { sessionID?: string; info?: Session };
        const id = properties.sessionID ?? properties.info?.id;
        if (id) setSessions((current) => current.filter((item) => item.id !== id));
        break;
      }
      default:
        break;
    }
  });

  const create = React.useCallback(
    async (input: { title: string; agent: string }): Promise<Session> => {
      if (!client) throw new Error("Belum terhubung ke OpenCode.");
      const session = await client.createSession(input);
      setSessions((current) => upsertSession(current, session));
      return session;
    },
    [client],
  );

  const rename = React.useCallback(
    async (id: string, title: string) => {
      if (!client) return;
      const previous = sessions.find((item) => item.id === id);
      setSessions((current) =>
        current.map((item) =>
          item.id === id ? { ...item, title, time: { ...item.time, updated: Date.now() } } : item,
        ),
      );
      try {
        const updated = await client.updateSession(id, { title });
        setSessions((current) => upsertSession(current, updated));
      } catch (cause) {
        if (previous) {
          setSessions((current) => upsertSession(current, previous));
        }
        throw cause;
      }
    },
    [client, sessions],
  );

  const remove = React.useCallback(
    async (id: string) => {
      if (!client) return;
      const previous = sessions;
      setSessions((current) => current.filter((item) => item.id !== id));
      try {
        await client.deleteSession(id);
      } catch (cause) {
        setSessions(previous);
        throw cause;
      }
    },
    [client, sessions],
  );

  const upsert = React.useCallback((session: Session) => {
    setSessions((current) => upsertSession(current, session));
  }, []);

  return { sessions, loading, error, refresh, create, rename, remove, upsert };
}
