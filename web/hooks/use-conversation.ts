"use client";

import * as React from "react";

import { useConnection } from "@/hooks/use-connection";
import { useEventStream, useOpenCodeEvent } from "@/hooks/use-event-stream";
import { listWorkspaceFiles } from "@/lib/helper";
import { fileKind } from "@/lib/files";
import { OpenCodeError, type OpenCodeClient } from "@/lib/opencode/client";
import { describeSessionError } from "@/lib/opencode/errors";
import type { SelectedModel } from "@/lib/opencode/models";
import type {
  MessagePart,
  MessageWithParts,
  PermissionReply,
  PermissionRequest,
  QuestionAnswer,
  QuestionRequest,
  SessionStatus,
  UploadedFile,
  WorkspaceFile,
} from "@/lib/opencode/types";
import { buildPromptInput, defaultPromptForFiles } from "@/lib/prompt";

export interface PendingUserMessage {
  text: string;
  files: UploadedFile[];
  created: number;
}

export interface UseConversationOptions {
  client: OpenCodeClient | null;
  sessionId: string | null;
  mode: string;
  model: SelectedModel | null;
  onActivity?: (sessionId: string) => void;
}

export interface UseConversationResult {
  messages: MessageWithParts[];
  pendingUser: PendingUserMessage | null;
  status: SessionStatus | undefined;
  loading: boolean;
  loadedSessionId: string | null;
  sending: boolean;
  error: string | null;
  permissions: PermissionRequest[];
  questions: QuestionRequest[];
  results: WorkspaceFile[];
  resultsLoading: boolean;
  send: (text: string, files: UploadedFile[]) => Promise<boolean>;
  abort: () => Promise<void>;
  clearError: () => void;
  answerPermission: (requestID: string, reply: PermissionReply) => Promise<void>;
  answerQuestion: (requestID: string, answers: QuestionAnswer[]) => Promise<void>;
  rejectQuestion: (requestID: string) => Promise<void>;
  refresh: () => Promise<void>;
  refreshResults: () => Promise<void>;
}

function messageErrorText(cause: unknown): string {
  if (cause instanceof OpenCodeError) {
    switch (cause.kind) {
      case "busy":
        return "Nalar masih mengerjakan pesan sebelumnya. Tunggu atau tekan Stop.";
      case "unauthorized":
        return "Password OpenCode ditolak. Sambungkan ulang.";
      case "network":
        return "Koneksi ke OpenCode terputus. Periksa helper, lalu coba lagi.";
      case "timeout":
        return "OpenCode terlalu lama menjawab. Coba lagi.";
      default:
        return cause.message;
    }
  }
  return cause instanceof Error ? cause.message : "Terjadi kesalahan.";
}

export function useConversation({
  client,
  sessionId,
  mode,
  model,
  onActivity,
}: UseConversationOptions): UseConversationResult {
  const { helperUrl, password, helperStatus, agentsByName } = useConnection();
  const { revision } = useEventStream();

  const [messages, setMessages] = React.useState<MessageWithParts[]>([]);
  const [pendingUser, setPendingUser] = React.useState<PendingUserMessage | null>(null);
  const [status, setStatus] = React.useState<SessionStatus | undefined>();
  const [loading, setLoading] = React.useState(false);
  const [loadedSessionId, setLoadedSessionId] = React.useState<string | null>(null);
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [permissions, setPermissions] = React.useState<PermissionRequest[]>([]);
  const [questions, setQuestions] = React.useState<QuestionRequest[]>([]);
  const [results, setResults] = React.useState<WorkspaceFile[]>([]);
  const [resultsLoading, setResultsLoading] = React.useState(false);

  const activeSessionRef = React.useRef<string | null>(sessionId);
  const loadedKeyRef = React.useRef<string | null>(null);
  const loadTokenRef = React.useRef(0);
  const resultsTokenRef = React.useRef(0);
  const awaitingEchoRef = React.useRef(false);
  const promptStartedAtRef = React.useRef<number | null>(null);
  const resultsSinceRef = React.useRef<number | null>(null);
  const snapshotAtRef = React.useRef(new Map<string, number>());

  const sessionKey = client && sessionId ? `${client.baseUrl}|${sessionId}` : null;

  const clearConversation = React.useCallback(() => {
    setMessages([]);
    setPendingUser(null);
    setStatus(undefined);
    setLoadedSessionId(null);
    setSending(false);
    setError(null);
    setPermissions([]);
    setQuestions([]);
    setResults([]);
  }, []);

  const loadResults = React.useCallback(
    async (id: string, since?: number | null) => {
      if (!client) return;
      const token = ++resultsTokenRef.current;
      setResultsLoading(true);
      const merged = new Map<string, WorkspaceFile>();

      if (helperUrl && password) {
        try {
          const response = await listWorkspaceFiles(helperUrl, password, {
            since: since ?? undefined,
            limit: 30,
          });
          for (const file of response.files) {
            if (/^(outputs|projects)\//.test(file.path)) merged.set(file.path, file);
          }
        } catch {
          // Helper bisa berhenti; fallback ke diff OpenCode.
        }
      }

      try {
        const diffs = await client.diff(id);
        const workspace = (helperStatus?.workspace ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
        for (const diff of diffs) {
          if (!diff.file) continue;
          let path = diff.file.replace(/\\/g, "/");
          if (workspace && path.startsWith(`${workspace}/`)) {
            path = path.slice(workspace.length + 1);
          }
          path = path.replace(/^\.\//, "");
          if (!/^(outputs|projects)\//.test(path)) continue;
          if (diff.status === "deleted") continue;
          if (!merged.has(path)) {
            merged.set(path, {
              name: path.split("/").pop() ?? path,
              path,
              dir: path.startsWith("projects/") ? "projects" : "outputs",
              size: 0,
              mtime: Date.now(),
              kind: fileKind(path),
            });
          }
        }
      } catch {
        // Diff tidak selalu tersedia; bukan kegagalan fatal.
      }

      if (token !== resultsTokenRef.current) return;
      setResults([...merged.values()].sort((a, b) => b.mtime - a.mtime).slice(0, 12));
      setResultsLoading(false);
    },
    [client, helperStatus?.workspace, helperUrl, password],
  );

  const syncMessages = React.useCallback(
    async (id: string) => {
      if (!client) return;
      try {
        const next = await client.messages(id);
        if (activeSessionRef.current !== id) return;
        setMessages(next);
        const first = next[0]?.info?.time?.created;
        if (first) resultsSinceRef.current = first;
      } catch {
        // Biarkan stream/refresh berikutnya yang memperbaiki.
      }
    },
    [client],
  );

  const loadSession = React.useCallback(
    async (id: string) => {
      if (!client) return;
      const token = ++loadTokenRef.current;
      setLoading(true);
      setLoadedSessionId(null);
      setError(null);
      setMessages([]);
      setPendingUser(null);
      setPermissions([]);
      setQuestions([]);
      setResults([]);
      setStatus(undefined);
      snapshotAtRef.current.clear();

      const [messagesResult, permissionsResult, questionsResult, statusesResult] =
        await Promise.allSettled([
          client.messages(id),
          client.permissions(),
          client.questions(),
          client.statuses(),
        ]);

      if (token !== loadTokenRef.current || activeSessionRef.current !== id) return;

      if (messagesResult.status === "fulfilled") {
        setMessages(messagesResult.value);
        const first = messagesResult.value[0]?.info?.time?.created;
        if (first) resultsSinceRef.current = first;
      } else {
        setError(
          messagesResult.reason instanceof Error
            ? messagesResult.reason.message
            : "Riwayat percakapan tidak bisa dibaca.",
        );
      }

      if (permissionsResult.status === "fulfilled") {
        setPermissions(permissionsResult.value.filter((item) => item.sessionID === id));
      }
      if (questionsResult.status === "fulfilled") {
        setQuestions(questionsResult.value.filter((item) => item.sessionID === id));
      }
      if (statusesResult.status === "fulfilled") {
        const current = statusesResult.value[id];
        setStatus(current);
        setSending(current?.type === "busy" || current?.type === "retry");
      }

      setLoading(false);
      setLoadedSessionId(id);
      void loadResults(id, resultsSinceRef.current);
    },
    [client, loadResults],
  );

  React.useEffect(() => {
    activeSessionRef.current = sessionId;

    if (!client || !sessionId) {
      loadedKeyRef.current = null;
      clearConversation();
      return;
    }
    if (loadedKeyRef.current === sessionKey) return;
    loadedKeyRef.current = sessionKey;
    void loadSession(sessionId);
  }, [client, sessionId, sessionKey, clearConversation, loadSession]);

  // Saat stream tersambung ulang, ambil state terbaru untuk menutup celah event.
  React.useEffect(() => {
    if (revision === 0 || !client || !sessionId) return;
    void syncMessages(sessionId);
    void client.permissions().then(
      (list) => setPermissions(list.filter((item) => item.sessionID === sessionId)),
      () => undefined,
    );
    void client.questions().then(
      (list) => setQuestions(list.filter((item) => item.sessionID === sessionId)),
      () => undefined,
    );
  }, [revision, client, sessionId, syncMessages]);

  const send = React.useCallback(
    async (text: string, files: UploadedFile[]): Promise<boolean> => {
      if (!client || !sessionId) return false;
      if (!text.trim() && files.length === 0) return false;
      if (!model) {
        setError("Model gratis belum aktif. Jalankan nalar-helper login, lalu sambungkan ulang.");
        return false;
      }

      const agentName = agentsByName.has(mode)
        ? mode
        : agentsByName.has("build")
          ? "build"
          : undefined;
      const input = buildPromptInput(text, files, mode, model, agentName);
      const displayText = text.trim() || defaultPromptForFiles(files, mode);

      setError(null);
      setSending(true);
      setPendingUser({ text: displayText, files, created: Date.now() });
      awaitingEchoRef.current = true;
      promptStartedAtRef.current = Date.now();

      try {
        await client.promptAsync(sessionId, input);
        return true;
      } catch (cause) {
        setSending(false);
        setPendingUser(null);
        awaitingEchoRef.current = false;
        setError(messageErrorText(cause));
        return false;
      }
    },
    [client, sessionId, mode, model, agentsByName],
  );

  const abort = React.useCallback(async () => {
    if (!client || !sessionId) return;
    try {
      await client.abort(sessionId);
      setSending(false);
      setStatus({ type: "idle" });
      setPendingUser(null);
      awaitingEchoRef.current = false;
    } catch (cause) {
      setError(messageErrorText(cause));
    }
  }, [client, sessionId]);

  const answerPermission = React.useCallback(
    async (requestID: string, reply: PermissionReply) => {
      if (!client) return;
      const request = permissions.find((item) => item.id === requestID);
      setPermissions((current) => current.filter((item) => item.id !== requestID));
      try {
        const effective = reply === "always" && (!request || request.always.length === 0) ? "once" : reply;
        await client.replyPermission(requestID, effective);
      } catch (cause) {
        if (request) setPermissions((current) => [request, ...current]);
        setError(messageErrorText(cause));
      }
    },
    [client, permissions],
  );

  const answerQuestion = React.useCallback(
    async (requestID: string, answers: QuestionAnswer[]) => {
      if (!client) return;
      const request = questions.find((item) => item.id === requestID);
      setQuestions((current) => current.filter((item) => item.id !== requestID));
      try {
        await client.replyQuestion(requestID, answers);
      } catch (cause) {
        if (request) setQuestions((current) => [request, ...current]);
        setError(messageErrorText(cause));
      }
    },
    [client, questions],
  );

  const rejectQuestion = React.useCallback(
    async (requestID: string) => {
      if (!client) return;
      const request = questions.find((item) => item.id === requestID);
      setQuestions((current) => current.filter((item) => item.id !== requestID));
      try {
        await client.rejectQuestion(requestID);
      } catch (cause) {
        if (request) setQuestions((current) => [request, ...current]);
        setError(messageErrorText(cause));
      }
    },
    [client, questions],
  );

  useOpenCodeEvent((event) => {
    const id = activeSessionRef.current;
    if (!id) return;
    const properties = event.properties as Record<string, unknown>;
    const eventSessionID = properties?.sessionID;
    if (typeof eventSessionID === "string" && eventSessionID !== id) return;

    switch (event.type) {
      case "message.updated": {
        const info = properties.info as MessageWithParts["info"] | undefined;
        if (!info || info.sessionID !== id) return;

        if (info.role === "user" && awaitingEchoRef.current) {
          awaitingEchoRef.current = false;
          setPendingUser(null);
        }

        setMessages((current) => {
          const index = current.findIndex((item) => item.info.id === info.id);
          if (index === -1) {
            return [...current, { info, parts: [] }];
          }
          const next = [...current];
          next[index] = { ...next[index], info };
          return next;
        });

        if (info.role === "assistant" && info.error) {
          setError(describeSessionError(info.error));
          setSending(false);
        }
        break;
      }

      case "message.part.updated": {
        const part = properties.part as MessagePart | undefined;
        if (!part || part.sessionID !== id) return;
        if (part.type === "text" || part.type === "reasoning") {
          const time = (part as { time?: { end?: number } }).time;
          snapshotAtRef.current.set(part.id, Date.now());
          if (time?.end) snapshotAtRef.current.delete(part.id);
        }
        setMessages((current) => {
          const messageIndex = current.findIndex((item) => item.info.id === part.messageID);
          if (messageIndex === -1) return current;
          const message = current[messageIndex];
          const partIndex = message.parts.findIndex((item) => item.id === part.id);
          const parts = [...message.parts];
          if (partIndex === -1) parts.push(part);
          else parts[partIndex] = part;
          const next = [...current];
          next[messageIndex] = { ...message, parts };
          return next;
        });
        break;
      }

      case "message.part.delta": {
        const partID = properties.partID as string;
        const field = properties.field as string;
        const delta = properties.delta as string;
        if (!partID || field !== "text" || typeof delta !== "string") return;
        const snapshotAt = snapshotAtRef.current.get(partID) ?? 0;
        if (Date.now() - snapshotAt < 150) return;
        setMessages((current) =>
          current.map((message) => {
            const index = message.parts.findIndex((item) => item.id === partID);
            if (index === -1) return message;
            const part = message.parts[index];
            if (part.type !== "text" && part.type !== "reasoning") return message;
            const parts = [...message.parts];
            parts[index] = { ...part, text: `${part.text}${delta}` };
            return { ...message, parts };
          }),
        );
        break;
      }

      case "message.part.removed": {
        const partID = properties.partID as string;
        if (!partID) return;
        setMessages((current) =>
          current.map((message) => ({
            ...message,
            parts: message.parts.filter((part) => part.id !== partID),
          })),
        );
        break;
      }

      case "message.removed": {
        const messageID = properties.messageID as string;
        if (!messageID) return;
        setMessages((current) => current.filter((item) => item.info.id !== messageID));
        break;
      }

      case "session.status": {
        const next = properties.status as SessionStatus | undefined;
        if (!next) return;
        setStatus(next);
        if (next.type === "busy" || next.type === "retry") setSending(true);
        if (next.type === "idle") setSending(false);
        break;
      }

      case "session.idle": {
        setStatus({ type: "idle" });
        setSending(false);
        setPendingUser(null);
        awaitingEchoRef.current = false;
        void syncMessages(id);
        void loadResults(id, promptStartedAtRef.current ?? resultsSinceRef.current);
        onActivity?.(id);
        break;
      }

      case "session.error": {
        const raw = properties.error;
        if (!raw) return;
        setError(describeSessionError(raw as Parameters<typeof describeSessionError>[0]));
        setSending(false);
        setPendingUser(null);
        awaitingEchoRef.current = false;
        break;
      }

      case "permission.asked": {
        const request = properties as unknown as PermissionRequest;
        if (!request?.id) return;
        setPermissions((current) =>
          current.some((item) => item.id === request.id) ? current : [...current, request],
        );
        break;
      }

      case "permission.replied": {
        const requestID = properties.requestID as string;
        if (!requestID) return;
        setPermissions((current) => current.filter((item) => item.id !== requestID));
        break;
      }

      case "question.asked": {
        const request = properties as unknown as QuestionRequest;
        if (!request?.id) return;
        setQuestions((current) =>
          current.some((item) => item.id === request.id) ? current : [...current, request],
        );
        break;
      }

      case "question.replied":
      case "question.rejected": {
        const requestID = properties.requestID as string;
        if (!requestID) return;
        setQuestions((current) => current.filter((item) => item.id !== requestID));
        break;
      }

      default:
        break;
    }
  });

  const refresh = React.useCallback(async () => {
    if (!sessionId) return;
    await syncMessages(sessionId);
    await loadResults(sessionId, resultsSinceRef.current);
    if (client) {
      void client.permissions().then(
        (list) => setPermissions(list.filter((item) => item.sessionID === sessionId)),
        () => undefined,
      );
      void client.questions().then(
        (list) => setQuestions(list.filter((item) => item.sessionID === sessionId)),
        () => undefined,
      );
    }
  }, [sessionId, syncMessages, loadResults, client]);

  const refreshResults = React.useCallback(async () => {
    if (!sessionId) return;
    await loadResults(sessionId, promptStartedAtRef.current ?? resultsSinceRef.current);
  }, [sessionId, loadResults]);

  return {
    messages,
    pendingUser,
    status,
    loading,
    loadedSessionId,
    sending,
    error,
    permissions,
    questions,
    results,
    resultsLoading,
    send,
    abort,
    clearError: () => setError(null),
    answerPermission,
    answerQuestion,
    rejectQuestion,
    refresh,
    refreshResults,
  };
}
