"use client";

import * as React from "react";

import {
  DEFAULT_HELPER_URL,
  HelperError,
  getHelperStatus,
  normalizeHelperUrl,
  probeHelper,
} from "@/lib/helper";
import { OpenCodeClient, OpenCodeError } from "@/lib/opencode/client";
import {
  connectError,
  type ConnectErrorInfo,
  type ConnectErrorKind,
} from "@/lib/opencode/errors";
import { selectFreeModel, type SelectedModel } from "@/lib/opencode/models";
import type {
  Agent,
  HelperHealth,
  HelperStatus,
  ProvidersResponse,
} from "@/lib/opencode/types";
import {
  clearConnection,
  loadConnection,
  saveConnection,
} from "@/lib/storage";

export type ConnectionPhase = "booting" | "disconnected" | "connecting" | "connected";

export interface ConnectInput {
  helperUrl?: string | null;
  opencodeUrl?: string | null;
  password: string;
  remember: boolean;
}

interface ConnectionContextValue {
  phase: ConnectionPhase;
  error: ConnectErrorInfo | null;
  helperHealth: HelperHealth | null;
  helperStatus: HelperStatus | null;
  helperUrl: string;
  opencodeUrl: string;
  password: string | null;
  remember: boolean;
  agents: Agent[];
  agentsByName: Map<string, Agent>;
  providers: ProvidersResponse | null;
  model: SelectedModel | null;
  client: OpenCodeClient | null;
  opencodeVersion: string | null;
  currentOrigin: string;
  connect: (input: ConnectInput) => Promise<boolean>;
  disconnect: () => void;
  retry: () => Promise<boolean>;
  refreshProviders: () => Promise<void>;
}

const ConnectionContext = React.createContext<ConnectionContextValue | null>(null);

export function ConnectionProvider({ children }: { children: React.ReactNode }) {
  const [phase, setPhase] = React.useState<ConnectionPhase>("booting");
  const [error, setError] = React.useState<ConnectErrorInfo | null>(null);
  const [helperHealth, setHelperHealth] = React.useState<HelperHealth | null>(null);
  const [helperStatus, setHelperStatus] = React.useState<HelperStatus | null>(null);
  const [helperUrl, setHelperUrl] = React.useState(DEFAULT_HELPER_URL);
  const [opencodeUrl, setOpencodeUrl] = React.useState("");
  const [password, setPassword] = React.useState<string | null>(null);
  const [remember, setRemember] = React.useState(false);
  const [agents, setAgents] = React.useState<Agent[]>([]);
  const [providers, setProviders] = React.useState<ProvidersResponse | null>(null);
  const [model, setModel] = React.useState<SelectedModel | null>(null);
  const [opencodeVersion, setOpencodeVersion] = React.useState<string | null>(null);
  const [currentOrigin, setCurrentOrigin] = React.useState("");

  const lastInput = React.useRef<ConnectInput | null>(null);
  const booted = React.useRef(false);

  const connect = React.useCallback(async (input: ConnectInput): Promise<boolean> => {
    const cleanPassword = input.password.trim();
    if (!cleanPassword) {
      setPhase("disconnected");
      setError(connectError("helper-unauthorized", "Password belum diisi."));
      return false;
    }

    setPhase("connecting");
    setError(null);
    lastInput.current = { ...input, password: cleanPassword };

    let status: HelperStatus | null = null;
    let health: HelperHealth | null = null;
    let base = input.opencodeUrl?.trim() ?? "";
    const helper = input.helperUrl?.trim();

    const fail = (kind: ConnectErrorKind, detail?: string) => {
      setPhase("disconnected");
      setError(connectError(kind, detail));
      return false;
    };

    if (helper) {
      let helperOrigin: string;
      try {
        helperOrigin = normalizeHelperUrl(helper);
      } catch (cause) {
        return fail("invalid-url", cause instanceof Error ? cause.message : undefined);
      }

      health = await probeHelper(helperOrigin);
      if (!health) {
        return fail(
          "helper-offline",
          "Tidak ada jawaban dari helper. Kalau helper baru saja dimulai, tunggu beberapa detik lalu coba lagi.",
        );
      }

      try {
        status = await getHelperStatus(helperOrigin, cleanPassword);
      } catch (cause) {
        if (cause instanceof HelperError && cause.kind === "unauthorized") {
          return fail("helper-unauthorized");
        }
        if (cause instanceof HelperError && cause.kind === "offline") {
          // /health sudah terjangkau, jadi kegagalan jaringan di sini hampir
          // selalu karena origin situs ini belum diizinkan helper (CORS).
          return fail("helper-cors");
        }
        return fail(
          "helper-offline",
          cause instanceof Error ? cause.message : undefined,
        );
      }

      if (!status.opencode.running) {
        return fail(
          "opencode-offline",
          "Helper hidup, tetapi OpenCode belum siap. Tunggu sebentar atau mulai ulang helper.",
        );
      }
      base = status.opencode.url;
    }

    if (!base) {
      return fail("invalid-url", "Alamat OpenCode belum tersedia.");
    }

    let opencodeClient: OpenCodeClient;
    try {
      opencodeClient = new OpenCodeClient(base, cleanPassword);
    } catch (cause) {
      return fail("invalid-url", cause instanceof Error ? cause.message : undefined);
    }

    let healthInfo: { healthy: boolean; version?: string };
    try {
      healthInfo = await opencodeClient.health();
    } catch (cause) {
      if (cause instanceof OpenCodeError) {
        if (cause.kind === "unauthorized") return fail("opencode-unauthorized");
        if (cause.kind === "network") {
          return fail(helper ? "opencode-cors" : "opencode-offline");
        }
      }
      return fail(
        "opencode-offline",
        cause instanceof Error ? cause.message : undefined,
      );
    }

    let loadedAgents: Agent[];
    try {
      loadedAgents = await opencodeClient.agents();
    } catch (cause) {
      if (cause instanceof OpenCodeError && cause.kind === "unauthorized") {
        return fail("opencode-unauthorized");
      }
      return fail(
        "unknown",
        cause instanceof Error ? cause.message : "Daftar mode tidak bisa dibaca.",
      );
    }

    let loadedProviders: ProvidersResponse | null = null;
    try {
      loadedProviders = await opencodeClient.providers();
    } catch {
      loadedProviders = null;
    }
    const pickedModel = selectFreeModel(loadedProviders);

    setHelperHealth(health);
    setHelperStatus(status);
    setHelperUrl(helper ? normalizeHelperUrl(helper) : DEFAULT_HELPER_URL);
    setOpencodeUrl(base);
    setPassword(cleanPassword);
    setRemember(input.remember);
    setAgents(loadedAgents);
    setProviders(loadedProviders);
    setModel(pickedModel);
    setOpencodeVersion(typeof healthInfo.version === "string" ? healthInfo.version : null);
    setPhase("connected");
    setError(null);

    saveConnection({
      helperUrl: helper ? normalizeHelperUrl(helper) : DEFAULT_HELPER_URL,
      opencodeUrl: base,
      remember: input.remember,
      password: cleanPassword,
    });

    return true;
  }, []);

  React.useEffect(() => {
    if (booted.current) return;
    booted.current = true;

    setCurrentOrigin(window.location.origin);

    const params = new URLSearchParams(window.location.search);
    const queryHelper = params.get("helper");
    const stored = loadConnection();

    const initialHelper = queryHelper || stored?.helperUrl || DEFAULT_HELPER_URL;
    setHelperUrl(initialHelper);

    if (stored?.password) {
      void connect({
        helperUrl: queryHelper || stored.helperUrl,
        opencodeUrl: queryHelper ? null : stored.opencodeUrl,
        password: stored.password,
        remember: stored.remember,
      });
    } else {
      setPhase("disconnected");
    }
  }, [connect]);

  const disconnect = React.useCallback(() => {
    clearConnection();
    setPhase("disconnected");
    setPassword(null);
    setError(null);
    setHelperStatus(null);
    setHelperHealth(null);
    setAgents([]);
    setProviders(null);
    setModel(null);
    setOpencodeVersion(null);
    setOpencodeUrl("");
  }, []);

  const retry = React.useCallback(async () => {
    const input = lastInput.current;
    if (!input) {
      setPhase("disconnected");
      return false;
    }
    return connect(input);
  }, [connect]);

  const refreshProviders = React.useCallback(async () => {
    if (!opencodeUrl || !password) return;
    const client = new OpenCodeClient(opencodeUrl, password);
    try {
      const next = await client.providers();
      setProviders(next);
      setModel(selectFreeModel(next));
    } catch {
      // Diamkan; banner model tetap muncul dan pengguna bisa mencoba lagi.
    }
  }, [opencodeUrl, password]);

  const client = React.useMemo(() => {
    if (phase !== "connected" || !opencodeUrl || !password) return null;
    try {
      return new OpenCodeClient(opencodeUrl, password);
    } catch {
      return null;
    }
  }, [phase, opencodeUrl, password]);

  const agentsByName = React.useMemo(() => {
    const map = new Map<string, Agent>();
    for (const agent of agents) map.set(agent.name, agent);
    return map;
  }, [agents]);

  const value: ConnectionContextValue = {
    phase,
    error,
    helperHealth,
    helperStatus,
    helperUrl,
    opencodeUrl,
    password,
    remember,
    agents,
    agentsByName,
    providers,
    model,
    client,
    opencodeVersion,
    currentOrigin,
    connect,
    disconnect,
    retry,
    refreshProviders,
  };

  return <ConnectionContext.Provider value={value}>{children}</ConnectionContext.Provider>;
}

export function useConnection(): ConnectionContextValue {
  const context = React.useContext(ConnectionContext);
  if (!context) {
    throw new Error("useConnection harus dipakai di dalam ConnectionProvider");
  }
  return context;
}
