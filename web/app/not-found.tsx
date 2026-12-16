import Link from "next/link";
import { ArrowLeftIcon } from "lucide-react";

import { Wordmark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="paper-grain flex min-h-dvh flex-col items-center justify-center bg-paper px-5 py-12 text-center">
      <Wordmark showTagline />
      <p className="label-caps mt-9 text-amber">404</p>
      <h1 className="serif-display mt-3 max-w-[15ch] text-[2.3rem] text-ink sm:text-[2.8rem]">
        Halaman ini tidak ada di ruang berpikir.
      </h1>
      <p className="mt-4 max-w-md text-[14px] leading-relaxed text-ink-soft">
        Alamatnya mungkin salah ketik atau sudah dipindahkan. Kembali ke beranda untuk mulai
        bertanya.
      </p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-2.5">
        <Button asChild>
          <Link href="/">
            <ArrowLeftIcon className="size-4" />
            Kembali ke beranda
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/stage0">Uji koneksi</Link>
        </Button>
      </div>
    </main>
  );
}
