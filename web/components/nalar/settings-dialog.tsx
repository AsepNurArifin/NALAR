"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2Icon,
  CircleAlertIcon,
  FolderOpenIcon,
  LoaderCircleIcon,
  LogOutIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  StethoscopeIcon,
  TerminalIcon,
} from "lucide-react";
import { toast } from "sonner";

import { CopyButton } from "@/components/nalar/copy-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useConnection } from "@/hooks/use-connection";
import { modelLabel } from "@/lib/opencode/models";
import { cn } from "@/lib/utils";

function Row({
  label,
  children,
  mono = false,
}: {
  label: string;
  children: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="grid grid-cols-[110px_1fr] gap-3 py-2 text-[12.5px]">
      <dt className="text-ink-muted">{label}</dt>
      <dd className={cn("min-w-0 break-words text-ink-soft", mono && "font-mono text-[11.5px]")}>
        {children}
      </dd>
    </div>
  );
}

export function SettingsDialog({
  open,
  onOpenChange,
  onDisconnect,
  onRefreshModel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDisconnect: () => void;
  onRefreshModel: () => Promise<void>;
}) {
  const {
    helperStatus,
    helperHealth,
    helperUrl,
    opencodeUrl,
    opencodeVersion,
    model,
    agents,
    currentOrigin,
  } = useConnection();
  const [checking, setChecking] = React.useState(false);

  const allowCommand = `nalar-helper allow ${currentOrigin || "https://alamat-nalar.vercel.app"}`;
  const originAllowed =
    !helperStatus ||
    helperStatus.allowedOrigins.includes(currentOrigin) ||
    helperStatus.allowedOrigins.includes("*");

  const checkModel = async () => {
    setChecking(true);
    try {
      await onRefreshModel();
      toast.success("Pemeriksaan model selesai", {
        description: "Nalar selalu memilih model gratis yang tersedia.",
      });
    } finally {
      setChecking(false);
    }
  };

  const registeredModes = new Set(agents.map((agent) => agent.name));
  const activeModes = ["chat-umum", "tanya-dokumen", "olah-data", "buat-web"].filter((name) =>
    registeredModes.has(name),
  ).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-xl gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-line px-6 pt-6 pb-4 pr-12">
          <DialogTitle>Koneksi &amp; pengaturan</DialogTitle>
          <DialogDescription>
            Semua data mengalir langsung antara browser ini dan laptopmu. Tidak ada yang
            disimpan di server Vercel.
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <div className="flex items-center gap-2">
            <span className="relative flex size-2.5">
              <span className="pulse-ring absolute inline-flex size-2.5 rounded-full bg-nalar" />
              <span className="relative inline-flex size-2.5 rounded-full bg-nalar" />
            </span>
            <span className="text-[13.5px] font-semibold text-ink">Terhubung</span>
            <Badge variant="secondary" className="ml-auto">
              {helperStatus ? "Lewat helper" : "Langsung ke OpenCode"}
            </Badge>
          </div>

          <dl className="mt-3 divide-y divide-line/70">
            <Row label="OpenCode">
              versi {opencodeVersion ?? "tidak diketahui"} ·{" "}
              <span className="font-mono text-[11.5px]">{opencodeUrl}</span>
            </Row>
            <Row label="Model aktif">
              {model ? (
                <>
                  <span className="font-medium text-ink">{model.name}</span>
                  <span className="block font-mono text-[10.5px] text-ink-muted">
                    {model.providerID}/{model.modelID} · gratis
                  </span>
                </>
              ) : (
                <span className="text-danger">Belum ada model gratis yang aktif</span>
              )}
            </Row>
            <Row label="Mode Nalar">
              {activeModes === 4 ? (
                <span className="inline-flex items-center gap-1.5 text-nalar-deep">
                  <CheckCircle2Icon className="size-3.5" />4 mode terdaftar di OpenCode
                </span>
              ) : (
                <span className="inline-flex items-start gap-1.5 text-[#7d4a20]">
                  <CircleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
                  {activeModes} dari 4 mode terdaftar. Jalankan ulang helper atau periksa folder kerja.
                </span>
              )}
            </Row>
            {helperStatus ? (
              <>
                <Row label="Helper">
                  versi {helperHealth?.version ?? helperStatus.version} ·{" "}
                  <span className="font-mono text-[11.5px]">{helperUrl}</span>
                </Row>
                <Row label="Folder kerja">
                  <span className="inline-flex items-start gap-1.5">
                    <FolderOpenIcon className="mt-0.5 size-3.5 shrink-0 text-ink-muted" />
                    <span>
                      <span className="font-medium text-ink">{helperStatus.workspaceName}</span>
                      <span className="block font-mono text-[10.5px] break-all text-ink-muted">
                        {helperStatus.workspace}
                      </span>
                    </span>
                  </span>
                </Row>
                <Row label="Python">
                  {helperStatus.python.available ? (
                    <span className="inline-flex items-center gap-1.5 text-nalar-deep">
                      <CheckCircle2Icon className="size-3.5" />
                      {helperStatus.python.version ?? "siap"}
                    </span>
                  ) : (
                    <span className="text-[#7d4a20]">
                      Belum terpasang. Jalankan{" "}
                      <code className="font-mono text-[11px]">nalar-helper setup</code> ulang.
                    </span>
                  )}
                </Row>
              </>
            ) : (
              <Row label="Folder kerja">
                <span className="text-[#7d4a20]">
                  Tanpa helper, lampiran dan folder kerja tidak tersedia. Jalankan mulai.bat
                  untuk mendapatkannya.
                </span>
              </Row>
            )}
          </dl>

          {helperStatus ? (
            <div className="mt-4">
              <div className="flex items-center justify-between gap-2">
                <p className="label-caps text-ink-muted">Alamat situs yang diizinkan</p>
                {originAllowed ? (
                  <Badge variant="default">
                    <ShieldCheckIcon className="size-3" />
                    Situs ini diizinkan
                  </Badge>
                ) : (
                  <Badge variant="amber">Situs ini belum diizinkan</Badge>
                )}
              </div>
              {!originAllowed ? (
                <>
                  <p className="mt-1.5 text-[12px] leading-relaxed text-ink-soft">
                    Jalankan perintah ini di Command Prompt laptop, lalu mulai ulang helper
                    (tutup jendela helper dan klik dua kali mulai.bat):
                  </p>
                  <div className="mt-2 flex items-center gap-2 rounded-lg border border-line bg-paper px-2.5 py-1.5">
                    <TerminalIcon className="size-3.5 shrink-0 text-ink-muted" />
                    <code className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-ink-soft">
                      {allowCommand}
                    </code>
                    <CopyButton value={allowCommand} label="Salin perintah" />
                  </div>
                </>
              ) : null}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {helperStatus.allowedOrigins.map((origin) => (
                  <span
                    key={origin}
                    className="rounded-md border border-line bg-paper px-2 py-0.5 font-mono text-[10.5px] text-ink-muted"
                  >
                    {origin}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-2 border-t border-line bg-paper/70 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => void checkModel()}
            disabled={checking}
            className="justify-start text-ink-soft"
          >
            {checking ? (
              <LoaderCircleIcon className="size-3.5 animate-spin" />
            ) : (
              <RefreshCwIcon className="size-3.5" />
            )}
            Periksa model gratis
          </Button>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              size="sm"
              asChild
              className="justify-center"
            >
              <Link href="/stage0" onClick={() => onOpenChange(false)}>
                <StethoscopeIcon className="size-3.5" />
                Uji koneksi
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                onDisconnect();
                onOpenChange(false);
              }}
              className="justify-center border-danger/25 text-danger hover:bg-danger-soft/40 hover:text-danger"
            >
              <LogOutIcon className="size-3.5" />
              Putuskan
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
