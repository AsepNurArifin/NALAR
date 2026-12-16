"use client";

import * as React from "react";
import { toast } from "sonner";

import { useConnection } from "@/hooks/use-connection";
import { uploadFile } from "@/lib/helper";
import {
  MAX_FILES_PER_MESSAGE,
  fileKind,
  validateUpload,
  type FileKind,
} from "@/lib/files";
import { formatBytes } from "@/lib/format";
import type { UploadedFile } from "@/lib/opencode/types";

export interface AttachmentItem {
  id: string;
  file: File;
  name: string;
  size: number;
  kind: FileKind;
  status: "uploading" | "done" | "error";
  progress: number;
  uploaded?: UploadedFile;
  error?: string;
}

export interface UseAttachmentsResult {
  items: AttachmentItem[];
  uploaded: UploadedFile[];
  ready: boolean;
  uploading: boolean;
  hasErrors: boolean;
  addFiles: (incoming: File[] | FileList) => void;
  remove: (id: string) => void;
  retry: (id: string) => void;
  clear: () => void;
}

function makeId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `att_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

export function useAttachments(): UseAttachmentsResult {
  const { helperUrl, password, helperStatus } = useConnection();
  const [items, setItems] = React.useState<AttachmentItem[]>([]);
  const itemsRef = React.useRef<AttachmentItem[]>([]);

  const ready = Boolean(helperStatus && helperUrl && password);

  const apply = React.useCallback(
    (updater: (previous: AttachmentItem[]) => AttachmentItem[]) => {
      const next = updater(itemsRef.current);
      itemsRef.current = next;
      setItems(next);
    },
    [],
  );

  const uploadOne = React.useCallback(
    async (item: AttachmentItem) => {
      if (!helperUrl || !password) return;
      apply((previous) =>
        previous.map((entry) =>
          entry.id === item.id
            ? { ...entry, status: "uploading", progress: 0, error: undefined }
            : entry,
        ),
      );
      try {
        const uploaded = await uploadFile(helperUrl, password, item.file, (loaded, total) => {
          const progress = total > 0 ? Math.min(1, loaded / total) : 0;
          apply((previous) =>
            previous.map((entry) =>
              entry.id === item.id ? { ...entry, progress } : entry,
            ),
          );
        });
        apply((previous) =>
          previous.map((entry) =>
            entry.id === item.id
              ? { ...entry, status: "done", progress: 1, uploaded }
              : entry,
          ),
        );
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : "Upload gagal.";
        apply((previous) =>
          previous.map((entry) =>
            entry.id === item.id ? { ...entry, status: "error", error: message } : entry,
          ),
        );
      }
    },
    [apply, helperUrl, password],
  );

  const addFiles = React.useCallback(
    (incoming: File[] | FileList) => {
      const list = Array.from(incoming);
      if (list.length === 0) return;

      if (!ready) {
        toast.error("Lampiran butuh helper", {
          description:
            "Jalankan mulai.bat di laptop, lalu sambungkan lewat helper agar file bisa diunggah ke folder kerja.",
        });
        return;
      }

      let remaining = MAX_FILES_PER_MESSAGE - itemsRef.current.length;
      const accepted: AttachmentItem[] = [];

      for (const file of list) {
        const problem = validateUpload(file);
        if (problem) {
          toast.error("File tidak bisa dilampirkan", { description: problem });
          continue;
        }
        if (remaining <= 0) {
          toast.error(`Maksimal ${MAX_FILES_PER_MESSAGE} file per pesan`, {
            description: `“${file.name}” tidak ditambahkan.`,
          });
          break;
        }
        remaining -= 1;
        accepted.push({
          id: makeId(),
          file,
          name: file.name,
          size: file.size,
          kind: fileKind(file.name, file.type),
          status: "uploading",
          progress: 0,
        });
      }

      if (accepted.length === 0) return;
      apply((previous) => [...previous, ...accepted]);
      for (const item of accepted) {
        void uploadOne(item);
      }
    },
    [apply, ready, uploadOne],
  );

  const remove = React.useCallback(
    (id: string) => {
      apply((previous) => previous.filter((item) => item.id !== id));
    },
    [apply],
  );

  const retry = React.useCallback(
    (id: string) => {
      const item = itemsRef.current.find((entry) => entry.id === id);
      if (item && ready) void uploadOne(item);
    },
    [ready, uploadOne],
  );

  const clear = React.useCallback(() => {
    apply(() => []);
  }, [apply]);

  const uploaded = React.useMemo(
    () =>
      items
        .filter((item) => item.status === "done" && item.uploaded)
        .map((item) => item.uploaded as UploadedFile),
    [items],
  );

  return {
    items,
    uploaded,
    ready,
    uploading: items.some((item) => item.status === "uploading"),
    hasErrors: items.some((item) => item.status === "error"),
    addFiles,
    remove,
    retry,
    clear,
  };
}

export function attachmentSummary(item: AttachmentItem): string {
  if (item.status === "uploading") {
    return `Mengunggah ${Math.round(item.progress * 100)}%`;
  }
  if (item.status === "error") return item.error ?? "Gagal diunggah";
  return formatBytes(item.size);
}
