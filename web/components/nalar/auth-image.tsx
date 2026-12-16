"use client";

import * as React from "react";
import { ImageOffIcon, LoaderCircleIcon } from "lucide-react";

import { useFileAccess } from "@/components/nalar/file-access";
import { cn } from "@/lib/utils";

export function AuthImage({
  path,
  alt,
  className,
}: {
  path: string;
  alt: string;
  className?: string;
}) {
  const { loadBlob, download } = useFileAccess();
  const [url, setUrl] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    let revoked: string | null = null;
    let cancelled = false;
    setFailed(false);
    setUrl(null);

    loadBlob(path)
      .then((blob) => {
        if (cancelled) return;
        if (!blob.type.startsWith("image/")) {
          setFailed(true);
          return;
        }
        const objectUrl = URL.createObjectURL(blob);
        revoked = objectUrl;
        setUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
      if (revoked) URL.revokeObjectURL(revoked);
    };
  }, [path, loadBlob]);

  if (failed) {
    return (
      <button
        type="button"
        onClick={() => void download(path)}
        className="my-2 flex items-center gap-2 rounded-lg border border-line bg-paper-raised px-3 py-2 text-xs text-ink-muted hover:border-line-strong"
      >
        <ImageOffIcon className="size-4" />
        Gambar tidak bisa dimuat. Coba unduh sebagai file.
      </button>
    );
  }

  if (!url) {
    return (
      <span className="my-2 flex h-40 w-full max-w-md items-center justify-center rounded-xl border border-line bg-paper-sunk/60">
        <LoaderCircleIcon className="size-5 animate-spin text-ink-muted" />
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt={alt}
      className={cn("my-2 max-h-[420px] w-auto rounded-xl border border-line bg-white object-contain", className)}
      onClick={() => window.open(url, "_blank", "noopener,noreferrer")}
    />
  );
}
