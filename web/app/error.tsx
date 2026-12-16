"use client";

import * as React from "react";
import Link from "next/link";
import { RefreshCwIcon } from "lucide-react";

import { Wordmark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error("Nalar mengalami kesalahan:", error);
  }, [error]);

  return (
    <main className="paper-grain flex min-h-dvh flex-col items-center justify-center bg-paper px-5 py-12 text-center">
      <Wordmark showTagline />
      <p className="label-caps mt-9 text-amber">Ada yang tersendat</p>
      <h1 className="serif-display mt-3 max-w-[15ch] text-[2.3rem] text-ink sm:text-[2.8rem]">
        Halaman ini gagal dimuat.
      </h1>
      <p className="mt-4 max-w-md text-[14px] leading-relaxed text-ink-soft">
        Coba muat ulang halaman. Percakapanmu tetap aman di laptop karena tersimpan di OpenCode,
        bukan di server web.
      </p>
      {error.digest ? (
        <p className="mt-3 font-mono text-[11px] text-ink-muted">Kode: {error.digest}</p>
      ) : null}
      <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
        <Button type="button" onClick={reset}>
          <RefreshCwIcon className="size-4" />
          Coba lagi
        </Button>
        <Button asChild variant="outline">
          <Link href="/">Kembali ke beranda</Link>
        </Button>
        <Button asChild variant="ghost">
          <Link href="/stage0">Buka uji koneksi</Link>
        </Button>
      </div>
    </main>
  );
}
