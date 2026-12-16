"use client";

import * as React from "react";
import { toast } from "sonner";

import { useConnection } from "@/hooks/use-connection";
import { loadWorkspaceBlob, downloadWorkspacePath } from "@/lib/download";

interface FileAccessValue {
  loadBlob: (path: string) => Promise<Blob>;
  download: (path: string, name?: string) => Promise<void>;
  available: boolean;
}

const FileAccessContext = React.createContext<FileAccessValue | null>(null);

export function FileAccessProvider({ children }: { children: React.ReactNode }) {
  const { client, helperUrl, password } = useConnection();

  const value = React.useMemo<FileAccessValue>(() => {
    const options = { client, helperUrl, password };
    return {
      available: Boolean(client || (helperUrl && password)),
      loadBlob: (path) => loadWorkspaceBlob(path, options),
      download: async (path, name) => {
        try {
          await downloadWorkspacePath(path, name, options);
        } catch {
          toast.error("File tidak bisa diunduh", {
            description: "Pastikan helper masih berjalan, lalu coba lagi.",
          });
        }
      },
    };
  }, [client, helperUrl, password]);

  return <FileAccessContext.Provider value={value}>{children}</FileAccessContext.Provider>;
}

export function useFileAccess(): FileAccessValue {
  const context = React.useContext(FileAccessContext);
  if (!context) {
    throw new Error("useFileAccess harus dipakai di dalam FileAccessProvider");
  }
  return context;
}
