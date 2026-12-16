"use client";

import * as React from "react";
import { FolderOpenIcon, RefreshCwIcon, SparklesIcon, XIcon } from "lucide-react";

import { FileCard } from "@/components/nalar/file-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { WorkspaceFile } from "@/lib/opencode/types";
import { cn } from "@/lib/utils";

export interface ResultsListProps {
  results: WorkspaceFile[];
  loading: boolean;
  hasSession: boolean;
  onRefresh: () => void;
  onClose?: () => void;
  className?: string;
}

export function ResultsList({
  results,
  loading,
  hasSession,
  onRefresh,
  onClose,
  className,
}: ResultsListProps) {
  const outputs = results.filter((file) => file.dir === "outputs");
  const projects = results.filter((file) => file.dir === "projects");

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div className="flex items-start justify-between gap-2 px-4 pt-4 pb-3">
        <div>
          <p className="label-caps text-amber">Hasil pekerjaan</p>
          <h2 className="mt-1 font-serif text-[20px] leading-tight font-medium text-ink">
            File &amp; unduhan
          </h2>
        </div>
        <div className="flex items-center gap-0.5">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onRefresh}
            disabled={!hasSession || loading}
            aria-label="Muat ulang daftar file"
            className="mt-0.5 text-ink-muted"
          >
            <RefreshCwIcon className={cn("size-4", loading && "animate-spin")} />
          </Button>
          {onClose ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={onClose}
              aria-label="Tutup panel hasil"
              className="mt-0.5 text-ink-muted"
            >
              <XIcon className="size-4" />
            </Button>
          ) : null}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {!hasSession ? (
          <div className="rounded-2xl border border-dashed border-line-strong/70 px-4 py-6 text-center">
            <SparklesIcon className="mx-auto size-5 text-ink-muted/60" />
            <p className="mt-2.5 text-[12.5px] leading-relaxed text-ink-muted">
              Mulai percakapan dulu. File yang dibuat Nalar akan muncul di sini dan bisa
              diunduh sekali klik.
            </p>
          </div>
        ) : loading && results.length === 0 ? (
          <div className="space-y-2">
            {[0, 1, 2].map((index) => (
              <Skeleton key={index} className="h-[54px] w-full rounded-xl" />
            ))}
          </div>
        ) : results.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line-strong/70 px-4 py-6 text-center">
            <FolderOpenIcon className="mx-auto size-5 text-ink-muted/60" />
            <p className="mt-2.5 text-[12.5px] leading-relaxed text-ink-muted">
              Belum ada file hasil. Saat Nalar membuat laporan, tabel Excel, atau halaman
              web, file-nya muncul di sini.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {outputs.length > 0 ? (
              <section>
                <p className="label-caps mb-2 text-ink-muted">Laporan &amp; data</p>
                <div className="space-y-2">
                  {outputs.map((file) => (
                    <FileCard
                      key={file.path}
                      path={file.path}
                      name={file.name}
                      size={file.size || undefined}
                      kind={file.kind}
                    />
                  ))}
                </div>
              </section>
            ) : null}
            {projects.length > 0 ? (
              <section>
                <p className="label-caps mb-2 text-ink-muted">Halaman &amp; script</p>
                <div className="space-y-2">
                  {projects.map((file) => (
                    <FileCard
                      key={file.path}
                      path={file.path}
                      name={file.name}
                      size={file.size || undefined}
                      kind={file.kind}
                    />
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        )}
      </div>

      <div className="border-t border-line/70 px-4 py-3">
        <p className="text-[11px] leading-relaxed text-ink-muted">
          File tersimpan di folder <span className="font-medium text-ink-soft">outputs</span>{" "}
          dan <span className="font-medium text-ink-soft">projects</span> di laptopmu.
        </p>
      </div>
    </div>
  );
}

export function ResultsPanel(props: ResultsListProps) {
  return (
    <aside className="hidden w-[308px] shrink-0 flex-col border-l border-line bg-paper-raised/45 xl:flex">
      <ResultsList {...props} />
    </aside>
  );
}
