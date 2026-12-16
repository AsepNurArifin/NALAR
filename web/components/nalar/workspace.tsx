"use client";

import * as React from "react";
import { LoaderCircleIcon, UploadCloudIcon } from "lucide-react";
import { toast } from "sonner";

import { ChatView } from "@/components/nalar/chat-view";
import { Composer, type ComposerSeed } from "@/components/nalar/composer";
import { PermissionDialog } from "@/components/nalar/permission-dialog";
import { QuestionDialog } from "@/components/nalar/question-dialog";
import { ResultsList, ResultsPanel } from "@/components/nalar/results-panel";
import { SettingsDialog } from "@/components/nalar/settings-dialog";
import { Sidebar } from "@/components/nalar/sidebar";
import { Topbar } from "@/components/nalar/topbar";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { useAttachments } from "@/hooks/use-attachments";
import { useConnection } from "@/hooks/use-connection";
import { useConversation } from "@/hooks/use-conversation";
import { useSessions } from "@/hooks/use-sessions";
import { getMode, isNalarAgent, MODES } from "@/lib/modes";
import type { Session, UploadedFile } from "@/lib/opencode/types";
import { deriveTitle } from "@/lib/prompt";
import { loadUi, saveUi } from "@/lib/storage";

interface PendingSend {
  sessionId: string;
  text: string;
  files: UploadedFile[];
}

export function Workspace() {
  const {
    client,
    model,
    refreshProviders,
    disconnect,
  } = useConnection();

  const {
    sessions,
    loading: sessionsLoading,
    create,
    rename,
    remove,
  } = useSessions(client);

  const [mode, setMode] = React.useState("chat-umum");
  const [activeSessionId, setActiveSessionId] = React.useState<string | null>(null);
  const [sessionModes, setSessionModes] = React.useState<Record<string, string>>({});
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false);
  const [resultsOpen, setResultsOpen] = React.useState(true);
  const [resultsSheetOpen, setResultsSheetOpen] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [seed, setSeed] = React.useState<ComposerSeed | null>(null);
  const [pendingSend, setPendingSend] = React.useState<PendingSend | null>(null);

  const [renameTarget, setRenameTarget] = React.useState<Session | null>(null);
  const [renameValue, setRenameValue] = React.useState("");
  const [renameBusy, setRenameBusy] = React.useState(false);

  const [deleteTarget, setDeleteTarget] = React.useState<Session | null>(null);
  const [deleteBusy, setDeleteBusy] = React.useState(false);

  const [dragActive, setDragActive] = React.useState(false);
  const dragDepthRef = React.useRef(0);
  const pendingResolveRef = React.useRef<((ok: boolean) => void) | null>(null);
  const restoredRef = React.useRef(false);
  const previousSessionRef = React.useRef<string | null>(null);

  const attachments = useAttachments();
  const clearAttachments = attachments.clear;

  // Pulihkan preferensi UI dari localStorage setelah mount (aman untuk SSR).
  React.useEffect(() => {
    const stored = loadUi();
    if (stored.mode && MODES.some((item) => item.id === stored.mode)) {
      setMode(stored.mode);
    }
    setSidebarCollapsed(Boolean(stored.sidebarCollapsed));
  }, []);

  // Buka kembali percakapan terakhir setelah daftar sesi tersedia.
  React.useEffect(() => {
    if (restoredRef.current || sessionsLoading || !client) return;
    restoredRef.current = true;
    const stored = loadUi();
    if (stored.lastSessionId && sessions.some((item) => item.id === stored.lastSessionId)) {
      setActiveSessionId(stored.lastSessionId);
    }
  }, [sessionsLoading, sessions, client]);

  const activeSession = activeSessionId
    ? (sessions.find((item) => item.id === activeSessionId) ?? null)
    : null;

  const effectiveMode = activeSessionId
    ? (sessionModes[activeSessionId] ??
      (activeSession?.agent && isNalarAgent(activeSession.agent) ? activeSession.agent : mode))
    : mode;

  const conversation = useConversation({
    client,
    sessionId: activeSessionId,
    mode: effectiveMode,
    model,
  });

  // Simpan mode tiap percakapan berdasarkan agen pada pesan pengguna pertama.
  React.useEffect(() => {
    if (!activeSessionId) return;
    const firstUser = conversation.messages.find((item) => item.info.role === "user");
    if (firstUser && firstUser.info.role === "user") {
      const agent = firstUser.info.agent;
      if (agent && isNalarAgent(agent)) {
        setSessionModes((previous) =>
          previous[activeSessionId] === agent ? previous : { ...previous, [activeSessionId]: agent },
        );
      }
    }
  }, [activeSessionId, conversation.messages]);

  // Bersihkan lampiran saat berpindah percakapan.
  React.useEffect(() => {
    if (previousSessionRef.current !== activeSessionId) {
      previousSessionRef.current = activeSessionId;
      clearAttachments();
    }
  }, [activeSessionId, clearAttachments]);

  // Kirim pesan pertama setelah sesi baru selesai dimuat.
  const conversationSend = conversation.send;
  const loadedSessionId = conversation.loadedSessionId;
  React.useEffect(() => {
    if (!pendingSend) return;
    if (activeSessionId !== pendingSend.sessionId) {
      pendingResolveRef.current?.(false);
      pendingResolveRef.current = null;
      setPendingSend(null);
      return;
    }
    if (loadedSessionId !== pendingSend.sessionId) return;
    const current = pendingSend;
    const resolve = pendingResolveRef.current;
    pendingResolveRef.current = null;
    setPendingSend(null);
    void conversationSend(current.text, current.files).then((ok) => resolve?.(ok));
  }, [pendingSend, activeSessionId, loadedSessionId, conversationSend]);

  const handleSelectMode = React.useCallback((modeId: string) => {
    setMode(modeId);
    setActiveSessionId(null);
    setMobileNavOpen(false);
    setResultsSheetOpen(false);
    setSeed(null);
    clearAttachments();
    saveUi({ mode: modeId, lastSessionId: undefined });
  }, [clearAttachments]);

  const handleNewChat = React.useCallback(() => {
    setActiveSessionId(null);
    setMobileNavOpen(false);
    setResultsSheetOpen(false);
    setSeed(null);
    clearAttachments();
    saveUi({ lastSessionId: undefined, mode });
  }, [clearAttachments, mode]);

  const handleSelectSession = React.useCallback((session: Session) => {
    setActiveSessionId(session.id);
    setMobileNavOpen(false);
    setSeed(null);
    if (session.agent && isNalarAgent(session.agent)) {
      setSessionModes((previous) => ({ ...previous, [session.id]: session.agent as string }));
    }
    saveUi({ lastSessionId: session.id });
  }, []);

  const handlePickExample = React.useCallback((text: string) => {
    setSeed({ text, nonce: Date.now() });
  }, []);

  const handleToggleSidebar = React.useCallback(() => {
    setSidebarCollapsed((value) => {
      const next = !value;
      saveUi({ sidebarCollapsed: next });
      return next;
    });
  }, []);

  const handleToggleResults = React.useCallback(() => {
    const desktop =
      typeof window !== "undefined" && window.matchMedia("(min-width: 1280px)").matches;
    if (desktop) setResultsOpen((value) => !value);
    else setResultsSheetOpen(true);
  }, []);

  const handleSend = React.useCallback(
    async (text: string, files: UploadedFile[]): Promise<boolean> => {
      if (activeSessionId) {
        return conversationSend(text, files);
      }
      if (!client) {
        toast.error("Belum terhubung ke OpenCode.");
        return false;
      }
      if (!model) {
        toast.error("Model gratis belum aktif", {
          description: "Jalankan nalar-helper login di laptop, lalu periksa lagi.",
        });
        return false;
      }

      try {
        const title = deriveTitle(text, files);
        const session = await create({ title, agent: effectiveMode });
        setSeed(null);
        setSessionModes((previous) => ({ ...previous, [session.id]: effectiveMode }));
        saveUi({ mode: effectiveMode, lastSessionId: session.id });
        const result = new Promise<boolean>((resolve) => {
          pendingResolveRef.current = resolve;
        });
        setPendingSend({ sessionId: session.id, text, files });
        setActiveSessionId(session.id);
        return await result;
      } catch (cause) {
        toast.error("Percakapan baru gagal dibuat", {
          description: cause instanceof Error ? cause.message : "Coba lagi sebentar.",
        });
        return false;
      }
    },
    [activeSessionId, client, conversationSend, create, effectiveMode, model],
  );

  const handleStop = React.useCallback(async () => {
    await conversation.abort();
  }, [conversation]);

  const openRename = (session: Session) => {
    setRenameTarget(session);
    setRenameValue(session.title ?? "");
  };

  const submitRename = async () => {
    if (!renameTarget || renameBusy) return;
    const title = renameValue.trim();
    if (!title) {
      toast.error("Nama percakapan tidak boleh kosong.");
      return;
    }
    setRenameBusy(true);
    try {
      await rename(renameTarget.id, title);
      setRenameTarget(null);
      toast.success("Nama percakapan diperbarui");
    } catch (cause) {
      toast.error("Gagal mengganti nama", {
        description: cause instanceof Error ? cause.message : undefined,
      });
    } finally {
      setRenameBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleteBusy) return;
    const target = deleteTarget;
    setDeleteBusy(true);
    try {
      await remove(target.id);
      if (activeSessionId === target.id) {
        setActiveSessionId(null);
        clearAttachments();
        saveUi({ lastSessionId: undefined });
      }
      setDeleteTarget(null);
      toast.success("Percakapan dihapus");
    } catch (cause) {
      toast.error("Gagal menghapus percakapan", {
        description: cause instanceof Error ? cause.message : undefined,
      });
    } finally {
      setDeleteBusy(false);
    }
  };

  // Drag & drop file ke area percakapan.
  const hasFiles = (event: React.DragEvent) =>
    Array.from(event.dataTransfer.types ?? []).includes("Files");

  const handleDragEnter = (event: React.DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setDragActive(true);
  };

  const handleDragOver = (event: React.DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = attachments.ready ? "copy" : "none";
  };

  const handleDragLeave = (event: React.DragEvent) => {
    if (!hasFiles(event)) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragActive(false);
  };

  const handleDrop = (event: React.DragEvent) => {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragDepthRef.current = 0;
    setDragActive(false);
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      attachments.addFiles(event.dataTransfer.files);
    }
  };

  const draftKey = activeSessionId ?? `baru:${effectiveMode}`;
  const currentMode = getMode(effectiveMode);
  const title = activeSession?.title?.trim()
    ? activeSession.title
    : activeSessionId
      ? "Percakapan"
      : `Percakapan baru · ${currentMode.label}`;
  const sendingUi = conversation.sending || pendingSend !== null;

  const resultsProps = {
    results: conversation.results,
    loading: conversation.resultsLoading,
    hasSession: Boolean(activeSessionId),
    onRefresh: () => void conversation.refreshResults(),
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-paper text-ink">
      {!sidebarCollapsed ? (
        <Sidebar
          className="hidden lg:flex"
          sessions={sessions}
          loading={sessionsLoading}
          activeSessionId={activeSessionId}
          mode={effectiveMode}
          onSelectSession={handleSelectSession}
          onNewChat={handleNewChat}
          onSelectMode={handleSelectMode}
          onRequestRename={openRename}
          onRequestDelete={setDeleteTarget}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      ) : null}

      {/* Navigasi mobile */}
      <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <SheetContent
          side="left"
          showCloseButton={false}
          className="w-[min(88vw,300px)] border-0 bg-ink p-0"
        >
          <Sidebar
            className="w-full"
            sessions={sessions}
            loading={sessionsLoading}
            activeSessionId={activeSessionId}
            mode={effectiveMode}
            onSelectSession={handleSelectSession}
            onNewChat={handleNewChat}
            onSelectMode={handleSelectMode}
            onRequestRename={openRename}
            onRequestDelete={setDeleteTarget}
            onOpenSettings={() => {
              setMobileNavOpen(false);
              setSettingsOpen(true);
            }}
            onCloseMobile={() => setMobileNavOpen(false)}
          />
        </SheetContent>
      </Sheet>

      {/* Kolom utama */}
      <div
        className="relative flex min-w-0 flex-1 flex-col"
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <Topbar
          title={title}
          mode={effectiveMode}
          resultsCount={conversation.results.length}
          resultsOpen={resultsOpen}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onToggleSidebar={handleToggleSidebar}
          onToggleResults={handleToggleResults}
          onSelectMode={handleSelectMode}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        <div className="flex min-h-0 flex-1">
          <main className="flex min-w-0 flex-1 flex-col">
            <ChatView
              modeId={effectiveMode}
              messages={conversation.messages}
              pendingUser={conversation.pendingUser}
              loading={conversation.loading}
              sending={sendingUi}
              error={conversation.error}
              status={conversation.status}
              modelAvailable={Boolean(model)}
              modelName={model?.name ?? null}
              onRefreshModel={refreshProviders}
              onDismissError={conversation.clearError}
              onPickExample={handlePickExample}
              onSelectMode={handleSelectMode}
            />

            <Composer
              key={draftKey}
              modeId={effectiveMode}
              draftKey={draftKey}
              sending={conversation.sending}
              modelAvailable={Boolean(model)}
              modelName={model?.name ?? null}
              attachments={attachments}
              seed={seed}
              onSend={handleSend}
              onStop={handleStop}
            />
          </main>

          {resultsOpen ? <ResultsPanel {...resultsProps} /> : null}
        </div>

        {/* Overlay drag & drop */}
        {dragActive ? (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-paper/85 p-6 backdrop-blur-[3px]">
            <div className="flex max-w-md flex-col items-center rounded-3xl border-2 border-dashed border-nalar/50 bg-paper-raised px-8 py-10 text-center shadow-[0_24px_60px_-30px_rgba(20,32,26,0.45)]">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-nalar-soft text-nalar-deep">
                <UploadCloudIcon className="size-6" />
              </span>
              <p className="mt-4 font-serif text-[24px] leading-tight font-medium text-ink">
                Lepaskan file di sini
              </p>
              <p className="mt-2 text-[13px] leading-relaxed text-ink-muted">
                {attachments.ready
                  ? "File akan diunggah ke folder kerja Nalar di laptopmu, maksimal 20 MB per file dan 5 file per pesan."
                  : "Lampiran butuh helper. Jalankan mulai.bat di laptop, lalu sambungkan lewat helper."}
              </p>
            </div>
          </div>
        ) : null}
      </div>

      {/* Panel hasil untuk layar kecil */}
      <Sheet open={resultsSheetOpen} onOpenChange={setResultsSheetOpen}>
        <SheetContent
          side="right"
          showCloseButton={false}
          className="w-[min(92vw,360px)] border-l border-line bg-paper-raised p-0 text-ink"
        >
          <ResultsList
            {...resultsProps}
            onClose={() => setResultsSheetOpen(false)}
            className="h-full"
          />
        </SheetContent>
      </Sheet>

      {/* Dialog izin */}
      <PermissionDialog
        permissions={conversation.permissions}
        onReply={conversation.answerPermission}
      />

      {/* Dialog pertanyaan agen */}
      <QuestionDialog
        questions={conversation.questions}
        onReply={conversation.answerQuestion}
        onReject={conversation.rejectQuestion}
      />

      {/* Pengaturan koneksi */}
      <SettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        onDisconnect={disconnect}
        onRefreshModel={refreshProviders}
      />

      {/* Ganti nama percakapan */}
      <Dialog
        open={Boolean(renameTarget)}
        onOpenChange={(open) => {
          if (!open && !renameBusy) setRenameTarget(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Ganti nama percakapan</DialogTitle>
            <DialogDescription>
              Beri nama yang mudah kamu ingat. Judul ini hanya tersimpan di laptopmu.
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submitRename();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="rename-session">Nama percakapan</Label>
              <Input
                id="rename-session"
                value={renameValue}
                onChange={(event) => setRenameValue(event.target.value)}
                maxLength={120}
                autoFocus
                className="h-10"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setRenameTarget(null)}
                disabled={renameBusy}
              >
                Batal
              </Button>
              <Button type="submit" disabled={renameBusy || !renameValue.trim()}>
                {renameBusy ? <LoaderCircleIcon className="size-4 animate-spin" /> : null}
                Simpan nama
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Hapus percakapan */}
      <AlertDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open && !deleteBusy) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Hapus percakapan ini?</AlertDialogTitle>
            <AlertDialogDescription>
              “{deleteTarget?.title?.trim() || "Percakapan tanpa judul"}” akan dihapus beserta
              riwayat pesannya dari OpenCode di laptopmu. File hasil di folder kerja tidak ikut
              terhapus. Tindakan ini tidak bisa dibatalkan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteBusy}>Batal</AlertDialogCancel>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteBusy}
              onClick={() => void confirmDelete()}
            >
              {deleteBusy ? <LoaderCircleIcon className="size-4 animate-spin" /> : null}
              Hapus percakapan
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
