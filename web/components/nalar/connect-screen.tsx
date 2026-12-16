"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRightIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  CircleAlertIcon,
  EyeIcon,
  EyeOffIcon,
  KeyRoundIcon,
  LoaderCircleIcon,
  PlugZapIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  StethoscopeIcon,
  TerminalIcon,
} from "lucide-react";

import { CopyButton } from "@/components/nalar/copy-button";
import { Wordmark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { useConnection } from "@/hooks/use-connection";
import { DEFAULT_HELPER_URL, discoverHelper, type DiscoveredHelper } from "@/lib/helper";
import { cn } from "@/lib/utils";

const STEPS = [
  {
    number: "01",
    title: "Jalankan helper",
    body: "Klik dua kali mulai.bat di folder Nalar (bawaan: Documents\\Nalar). Jendela hitam akan menyala; biarkan terbuka.",
  },
  {
    number: "02",
    title: "Sambungkan",
    body: "Masukkan password yang muncul saat setup pertama. Nalar menemukan OpenCode di laptopmu.",
  },
  {
    number: "03",
    title: "Mulai berpikir",
    body: "Pilih mode, tulis pertanyaan atau lampirkan file. Hasilnya bisa langsung diunduh.",
  },
];

type DiscoveryState =
  | { status: "searching" }
  | { status: "found"; helper: DiscoveredHelper }
  | { status: "missing" };

export function ConnectScreen() {
  const {
    phase,
    error,
    helperUrl: contextHelperUrl,
    currentOrigin,
    connect,
    retry,
  } = useConnection();

  const connecting = phase === "connecting";
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [remember, setRemember] = React.useState(true);
  const [helperUrl, setHelperUrl] = React.useState(contextHelperUrl || DEFAULT_HELPER_URL);
  const [opencodeUrl, setOpencodeUrl] = React.useState("");
  const [direct, setDirect] = React.useState(false);
  const [advancedOpen, setAdvancedOpen] = React.useState(false);
  const [discovery, setDiscovery] = React.useState<DiscoveryState>({ status: "searching" });
  const [formError, setFormError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setHelperUrl(contextHelperUrl || DEFAULT_HELPER_URL);
  }, [contextHelperUrl]);

  const search = React.useCallback(async () => {
    setDiscovery({ status: "searching" });
    const found = await discoverHelper();
    if (found) {
      setDiscovery({ status: "found", helper: found });
      setHelperUrl((current) =>
        !current || current === DEFAULT_HELPER_URL ? found.url : current,
      );
    } else {
      setDiscovery({ status: "missing" });
    }
  }, []);

  React.useEffect(() => {
    void search();
  }, [search]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setFormError(null);

    if (!password.trim()) {
      setFormError("Masukkan password Nalar terlebih dahulu.");
      return;
    }
    if (direct && !opencodeUrl.trim()) {
      setFormError("Isi alamat OpenCode (contoh http://127.0.0.1:4610).");
      return;
    }

    await connect({
      helperUrl: direct ? null : helperUrl || DEFAULT_HELPER_URL,
      opencodeUrl: direct ? opencodeUrl : null,
      password,
      remember,
    });
  };

  const retryConnection = async () => {
    const ok = await retry();
    if (!ok) void search();
  };

  const allowCommand = `nalar-helper allow ${currentOrigin || "https://alamat-nalar.vercel.app"}`;

  return (
    <main className="paper-grain min-h-dvh bg-paper">
      <div className="mx-auto grid min-h-dvh w-full max-w-6xl grid-cols-1 gap-10 px-5 py-8 sm:px-8 lg:grid-cols-[1.04fr_0.96fr] lg:items-center lg:gap-16 lg:py-14">
        {/* Kiri: identitas & penjelasan */}
        <section className="animate-fade-up">
          <Wordmark showTagline />

          <h1 className="serif-display mt-10 max-w-[11ch] text-[2.9rem] text-ink sm:text-[4rem] lg:text-[4.6rem]">
            Ruang berpikir di{" "}
            <span className="hand-underline relative z-0 inline-block text-nalar-deep">
              laptopmu.
            </span>
          </h1>

          <p className="mt-6 max-w-md text-[15px] leading-relaxed text-ink-soft">
            Nalar adalah wajah percakapan untuk OpenCode yang berjalan di laptopmu.
            Tanpa terminal, tanpa mengatur model: pilih mode, tulis pertanyaan,
            lampirkan file, lalu unduh hasilnya.
          </p>

          <ol className="mt-9 max-w-md space-y-4">
            {STEPS.map((step) => (
              <li key={step.number} className="flex gap-4">
                <span className="mt-0.5 font-mono text-[11px] font-medium tracking-wider text-amber">
                  {step.number}
                </span>
                <span>
                  <span className="block text-[14px] font-semibold text-ink">{step.title}</span>
                  <span className="mt-0.5 block text-[13px] leading-relaxed text-ink-muted">
                    {step.body}
                  </span>
                </span>
              </li>
            ))}
          </ol>

          <div className="mt-9 flex flex-wrap gap-x-5 gap-y-2 text-[12px] text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheckIcon className="size-3.5 text-nalar" />
              Password tersimpan di laptop, bukan di Vercel
            </span>
            <span className="inline-flex items-center gap-1.5">
              <PlugZapIcon className="size-3.5 text-nalar" />
              OpenCode 1.19.6
            </span>
          </div>
        </section>

        {/* Kanan: kartu koneksi */}
        <section className="animate-fade-up" style={{ animationDelay: "80ms" }}>
          <div className="rounded-3xl border border-line bg-paper-raised p-6 shadow-[0_30px_80px_-45px_rgba(20,32,26,0.45)] sm:p-8">
            <p className="label-caps text-amber">Mulai</p>
            <h2 className="mt-2 font-serif text-[30px] leading-tight font-medium tracking-tight text-ink">
              Sambungkan ke laptopmu
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-muted">
              Nalar berbicara langsung ke helper di laptop ini. Tidak ada data yang
              lewat server Vercel.
            </p>

            {/* Status helper */}
            <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-line bg-paper px-3.5 py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                {discovery.status === "searching" ? (
                  <LoaderCircleIcon className="size-4 shrink-0 animate-spin text-ink-muted" />
                ) : discovery.status === "found" ? (
                  <span className="relative flex size-2.5 shrink-0">
                    <span className="pulse-ring absolute inline-flex size-2.5 rounded-full bg-nalar" />
                    <span className="relative inline-flex size-2.5 rounded-full bg-nalar" />
                  </span>
                ) : (
                  <span className="size-2.5 shrink-0 rounded-full bg-line-strong" />
                )}
                <span className="truncate text-[13px] text-ink-soft">
                  {discovery.status === "searching"
                    ? "Mencari helper di laptop…"
                    : discovery.status === "found"
                      ? `Helper terdeteksi · v${discovery.helper.health.version}`
                      : "Helper belum terdeteksi"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => void search()}
                disabled={discovery.status === "searching"}
                className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-[12px] font-medium text-nalar-deep transition-colors hover:bg-nalar-soft disabled:opacity-50"
              >
                <RefreshCwIcon className="size-3" />
                Cari lagi
              </button>
            </div>

            {discovery.status === "missing" ? (
              <p className="mt-2 text-[12px] leading-relaxed text-ink-muted">
                Belum menemukan helper? Pastikan{" "}
                <span className="font-medium text-ink-soft">mulai.bat</span> di folder Nalar
                (bawaan: <span className="font-mono text-[11px]">Documents\Nalar</span>) sudah
                dijalankan di laptop ini, lalu tekan <em>Cari lagi</em>. Pertama kali? Pasang
                helper dan jalankan{" "}
                <span className="font-mono text-[11px]">nalar-helper setup</span> di Command
                Prompt. Kalau helper berjalan di port lain, buka <em>Atur manual</em>.
              </p>
            ) : null}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="connect-password">Password Nalar</Label>
                <div className="relative">
                  <KeyRoundIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-muted" />
                  <Input
                    id="connect-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Tempel password dari nalar-helper setup"
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    className="h-11 pr-11 pl-9 font-mono text-[13px]"
                    disabled={connecting}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-md p-1.5 text-ink-muted transition-colors hover:bg-paper-sunk hover:text-ink"
                    aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
                  >
                    {showPassword ? <EyeOffIcon className="size-4" /> : <EyeIcon className="size-4" />}
                  </button>
                </div>
                <p className="text-[12px] leading-relaxed text-ink-muted">
                  Sama dengan password yang tampil saat pertama kali menjalankan{" "}
                  <code className="font-mono text-[11px] text-ink-soft">nalar-helper setup</code>.
                </p>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 text-[13px] text-ink-soft select-none">
                <Checkbox
                  checked={remember}
                  onCheckedChange={(value) => setRemember(value === true)}
                  disabled={connecting}
                  className="mt-0.5"
                />
                <span>
                  Ingat di browser ini
                  <span className="block text-[12px] text-ink-muted">
                    Jangan aktifkan di komputer yang dipakai bersama.
                  </span>
                </span>
              </label>

              {/* Pengaturan manual */}
              <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 rounded-md py-1 text-[12.5px] font-medium text-ink-muted transition-colors hover:text-ink"
                  >
                    <ChevronDownIcon
                      className={cn("size-3.5 transition-transform", advancedOpen && "rotate-180")}
                    />
                    Atur manual
                  </button>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <div className="mt-3 space-y-3 rounded-xl border border-line bg-paper/70 p-3.5">
                    <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-ink-soft">
                      <Checkbox
                        checked={direct}
                        onCheckedChange={(value) => setDirect(value === true)}
                        disabled={connecting}
                      />
                      Hubungkan langsung ke OpenCode tanpa helper (untuk diagnosis)
                    </label>

                    {direct ? (
                      <div className="space-y-1.5">
                        <Label htmlFor="connect-opencode-url" className="text-[12px]">
                          Alamat OpenCode
                        </Label>
                        <Input
                          id="connect-opencode-url"
                          value={opencodeUrl}
                          onChange={(event) => setOpencodeUrl(event.target.value)}
                          placeholder="http://127.0.0.1:4610"
                          className="h-9 font-mono text-[12px]"
                          spellCheck={false}
                          autoCapitalize="none"
                          disabled={connecting}
                        />
                        <p className="text-[11px] leading-relaxed text-ink-muted">
                          Hanya alamat di laptop ini (127.0.0.1 / localhost) yang diizinkan.
                          Tanpa helper, lampiran file tidak tersedia.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        <Label htmlFor="connect-helper-url" className="text-[12px]">
                          Alamat helper
                        </Label>
                        <Input
                          id="connect-helper-url"
                          value={helperUrl}
                          onChange={(event) => setHelperUrl(event.target.value)}
                          placeholder={DEFAULT_HELPER_URL}
                          className="h-9 font-mono text-[12px]"
                          spellCheck={false}
                          autoCapitalize="none"
                          disabled={connecting}
                        />
                      </div>
                    )}
                  </div>
                </CollapsibleContent>
              </Collapsible>

              {formError ? (
                <p className="flex items-start gap-2 rounded-lg border border-danger/25 bg-danger-soft/50 px-3 py-2 text-[12.5px] text-danger">
                  <CircleAlertIcon className="mt-0.5 size-3.5 shrink-0" />
                  {formError}
                </p>
              ) : null}

              {error ? (
                <div
                  role="alert"
                  className="rounded-2xl border border-danger/25 bg-danger-soft/45 p-4"
                >
                  <div className="flex items-start gap-2.5">
                    <CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-danger" />
                    <div className="min-w-0">
                      <p className="text-[13.5px] font-semibold text-ink">{error.title}</p>
                      <p className="mt-1 text-[12.5px] leading-relaxed text-ink-soft">
                        {error.detail}
                      </p>
                    </div>
                  </div>
                  {error.steps.length > 0 ? (
                    <ol className="mt-3 space-y-1.5 pl-[26px] text-[12.5px] leading-relaxed text-ink-soft">
                      {error.steps.map((step, index) => (
                        <li key={index} className="list-decimal">
                          {step}
                        </li>
                      ))}
                    </ol>
                  ) : null}
                  {error.kind === "helper-cors" ? (
                    <div className="mt-3 flex items-center gap-2 rounded-lg border border-line bg-paper-raised px-2.5 py-1.5">
                      <TerminalIcon className="size-3.5 shrink-0 text-ink-muted" />
                      <code className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-ink-soft">
                        {allowCommand}
                      </code>
                      <CopyButton value={allowCommand} label="Salin perintah" />
                    </div>
                  ) : null}
                </div>
              ) : null}

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={connecting}
              >
                {connecting ? (
                  <>
                    <LoaderCircleIcon className="size-4 animate-spin" />
                    Menyambungkan…
                  </>
                ) : (
                  <>
                    Sambungkan
                    <ArrowRightIcon className="size-4" />
                  </>
                )}
              </Button>

              {error ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="w-full"
                  onClick={() => void retryConnection()}
                  disabled={connecting}
                >
                  <RefreshCwIcon className="size-3.5" />
                  Coba lagi
                </Button>
              ) : null}
            </form>

            <div className="mt-6 flex items-center justify-between gap-3 border-t border-line pt-4">
              <Link
                href="/stage0"
                className="inline-flex items-center gap-1.5 text-[12.5px] font-medium text-nalar-deep underline decoration-[#a9c4b5] underline-offset-4 transition-colors hover:text-nalar"
              >
                <StethoscopeIcon className="size-3.5" />
                Uji koneksi &amp; diagnosis
              </Link>
              <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                <CheckCircle2Icon className="size-3.5 text-nalar" />
                Tanpa akun
              </span>
            </div>
          </div>

          <p className="mt-4 px-2 text-center text-[11.5px] leading-relaxed text-ink-muted">
            Percakapan tersimpan di folder Nalar di laptopmu. Isi permintaan dikirim ke
            penyedia model gratis lewat OpenCode.
          </p>
        </section>
      </div>
    </main>
  );
}
