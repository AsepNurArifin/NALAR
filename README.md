# Nalar — ruang berpikir di laptopmu

Nalar adalah antarmuka web bergaya percakapan (seperti Claude/ChatGPT) untuk **OpenCode yang berjalan di laptop pengguna**. Web di-deploy ke Vercel sebagai berkas statis; browser terhubung langsung ke helper lokal di `127.0.0.1` yang menyalakan OpenCode 1.19.6 terisolasi. Tidak ada API route Vercel, database, atau lalu lintas lokal yang diproksikan lewat Vercel.

- **Web:** Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS v4 + komponen shadcn/ui + lucide-react + Fontsource + react-markdown.
- **Helper:** paket npm `web-opencode-helper` (CLI `nalar-helper`): Fastify 5 + TypeScript ESM + commander + zod.
- **Model:** hanya model gratis bawaan OpenCode (`opencode/deepseek-v4.1-flash-free` diutamakan, dengan cadangan model gratis lain). Tanpa API key dan tanpa pengaturan model oleh pengguna.
- **Empat mode:** Chat Umum (`chat-umum`), Tanya Dokumen (`tanya-dokumen`), Olah Data (`olah-data`), Buat Web/Script (`buat-web`).
- **Python portabel:** `uv` 0.12.9 + Python 3.13 + `pandas`, `openpyxl`, `pypdf`, `python-docx` di dalam folder data Nalar, tanpa Python global.

## Arsitektur

```
Vercel (web/, halaman statis)  --->  Browser pengguna (Chrome/Edge)
                                          |  HTTP + Basic auth, hanya 127.0.0.1
                                          v
Laptop:  nalar-helper (127.0.0.1:4097)  --->  OpenCode 1.19.6 terisolasi  --->  penyedia model gratis
              |
              +--- folder kerja: Documents\Nalar\{uploads,outputs,projects}
              +--- data: %LOCALAPPDATA%\Nalar\{config,engine,python,logs,run,xdg,home,tmp}
```

- **Helper** menyimpan password acak 20 karakter (username `opencode`) di `%LOCALAPPDATA%\Nalar\helper.json`; password yang sama dipakai helper dan OpenCode. Helper menerapkan allowlist origin + Basic auth, menerima lampiran (maks. 20 MB/berkas, 5 berkas/pesan), mengekstrak teks PDF/DOCX/XLSX/CSV, serta melayani daftar dan unduhan berkas di folder kerja.
- **OpenCode** diunduh dan dijalankan helper dari folder data Nalar dengan lingkungan terisolasi (XDG, `OPENCODE_TEST_HOME`, konfigurasi, temp, tanpa skill global/Claude Code), sehingga tidak mengganggu instalasi OpenCode lain di laptop.
- **Browser** memilih model gratis lewat API OpenCode, mengirim prompt, membaca stream `/event` via `fetch` (bukan `EventSource`, agar header Basic auth terkirim), menampilkan dialog persetujuan/pertanyaan agen, dan mengunduh hasil lewat helper.

## Struktur repositori

```
web/                     Aplikasi Next.js (deploy ke Vercel, Root Directory: web)
  app/                   Halaman / dan /stage0, ikon, layout, globals.css
  components/            Komponen UI Nalar (connect, workspace, chat, hasil, dialog)
  hooks/                 use-connection, use-attachments, dll.
  lib/                   Klien OpenCode, helper client/upload, model, prompt, error, storage
  tests/                 Vitest (69 tes)
helper/                  Paket npm web-opencode-helper (CLI nalar-helper)
  src/                   CLI, server Fastify, engine OpenCode, Python/uv, keamanan, workspace
  test/                  Vitest (83 tes)
docs/
  DEPLOY.md              Panduan deploy Vercel, publikasi npm, setup Windows, uji Tahap 0
  PRD-DEVIATIONS.md      Perbedaan implementasi terhadap PRD beserta alasannya
  openapi-1196.json      Spesifikasi OpenAPI OpenCode 1.19.6
PRD-web-ui-opencode-v1.0.md   PRD asli
```

## Status implementasi

Tahap 0–4 sudah diimplementasikan di kedua paket:

- **Web:** `/` (sambungkan, chat streaming, riwayat, mode, lampiran, panel hasil & unduhan, dialog izin/pertanyaan, pengaturan koneksi) dan `/stage0` (11 pemeriksaan diagnosis + uji satu prompt + salin laporan). `bun run test` (69 lolos), `bun run typecheck`, dan `bun run build` lolos.
- **Helper:** `setup`, `start`, `allow`, `doctor`, `login`; server `/health`, `/status`, `/upload`, `/files`, `/download`; isolasi, CORS/auth, Python portabel. `bun run test` (83 lolos), `bun run typecheck`, dan `bun run build` lolos.
- **Uji end-to-end lokal (Windows):** setup mengunduh OpenCode 1.19.6 + uv + Python; `/health`, `/status`, 401/CORS/403/preflight; empat agen terdaftar tanpa agen pribadi pengguna; streaming & riwayat; upload CSV/XLSX/DOCX/PDF beserta ekstraksi teks; unduhan `.xlsx` utuh (sha256 cocok); mode `tanya-dokumen`, `olah-data`, `buat-web`, dan `chat-umum` berjalan dengan model gratis; `/stage0` di browser mencapai 11 lolos.

**Belum dilakukan (butuh akun/pengguna):** deploy ke Vercel, publikasi paket ke npm, uji manual Tahap 0 di Chrome dan Edge Windows terhadap URL produksi, serta uji ke orang awam (tahap 4). Lihat `docs/DEPLOY.md`.

## Mulai cepat (pengguna Windows)

```powershell
npm install -g web-opencode-helper
nalar-helper setup --origin https://alamat-nalar-anda.vercel.app
nalar-helper doctor
```

Lalu klik dua kali `mulai.bat` di `Documents\Nalar` (atau jalankan `nalar-helper start`), buka situs Nalar di Chrome/Edge, masukkan password dari output setup, dan uji di `/stage0`.

## Pengembangan lokal

```powershell
# Helper
cd helper
bun install
bun run test
bun run typecheck
bun run build
$env:NALAR_HOME = "$env:TEMP\nalar-dev\data"
$env:NALAR_WORKSPACE = "$env:TEMP\nalar-dev\work"
node dist/index.js setup --origin http://localhost:3000
node dist/index.js start --no-open

# Web (terminal lain)
cd web
bun install
bun run test
bun run typecheck
bun run build
bun run dev          # http://localhost:3000
```

Proyek memakai lockfile Bun (`bun.lock`) di `web/` dan `helper/`. Perintah tingkat akar (`package.json`) juga tersedia: `npm run test`, `npm run typecheck`, `npm run build`.

Bila helper dijalankan dengan `NALAR_HOME`/`NALAR_WORKSPACE` khusus pengembangan, origin lokal harus diizinkan eksplisit:

```powershell
node dist/index.js allow http://localhost:3000
# mulai ulang helper
```

## Deploy dan uji Tahap 0

Ikuti langkah lengkap di **[docs/DEPLOY.md](docs/DEPLOY.md)**:

1. Deploy folder `web/` ke Vercel (Root Directory `web`, tanpa environment variable).
2. Terbitkan `helper/` ke npm (`npm publish --access public`), atau `npm link` untuk uji lokal.
3. Di laptop Windows: `npm install -g web-opencode-helper` lalu `nalar-helper setup --origin <URL Vercel>`.
4. Jalankan `mulai.bat`, buka `<URL Vercel>/stage0` di Chrome dan Edge, isi password, jalankan semua pemeriksaan lalu **Uji satu prompt**. Target: **11 lolos, 0 gagal** dan badge **Siap dipakai** di kedua browser.

## Keamanan

- Helper dan OpenCode hanya mendengarkan di `127.0.0.1`; password acak per laptop tidak pernah dikirim ke Vercel.
- CORS helper/OpenCode dibatasi ke origin yang didaftarkan lewat `nalar-helper allow`; origin lain ditolak tanpa header CORS.
- Upload dibatasi folder kerja, menolak ekstensi berbahaya dan path traversal; `/files` menyembunyikan folder internal `.nalar`.
- Izin OpenCode bukan sandbox. Dialog persetujuan default-nya **Tolak**; perintah `bash` atau akses di luar folder kerja hanya berjalan setelah disetujui.
- Isi dokumen/percakapan dikirim ke penyedia model gratis melalui OpenCode. Amankan akun GitHub dan Vercel dengan 2FA.

## Dokumentasi

- [`docs/DEPLOY.md`](docs/DEPLOY.md) — deploy Vercel, npm publish, setup Windows, uji Tahap 0, pemecahan masalah.
- [`docs/PRD-DEVIATIONS.md`](docs/PRD-DEVIATIONS.md) — penyimpangan dari PRD (Next.js, model gratis, engine terisolasi, uv, empat mode, dll).
- [`helper/README.md`](helper/README.md) — dokumentasi paket npm `web-opencode-helper`.
- [`PRD-web-ui-opencode-v1.0.md`](PRD-web-ui-opencode-v1.0.md) — PRD asli.
