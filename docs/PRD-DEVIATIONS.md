# Penyimpangan dari PRD v1.0

Dokumen ini mencatat perbedaan antara implementasi Nalar dan `PRD-web-ui-opencode-v1.0.md`, beserta alasannya. Bagian yang tidak disebut di sini mengikuti PRD.

## 1. Frontend: Next.js di Vercel, bukan React + Vite statis

- **PRD:** React + Vite, statis, tanpa API route, tanpa database.
- **Implementasi:** Next.js 16.5.2 (App Router) + React 19 + TypeScript + Tailwind CSS v4 + komponen shadcn/ui (Radix) + lucide-react + Fontsource + react-markdown/remark-gfm + sonner. Tetap tanpa API route, tanpa database, tanpa server action, dan tanpa pemanggilan ke laptop dari server Vercel.
- **Alasan:** arahan proyek meminta runtime Vercel penuh dan shadcn/ui. Semua halaman (`/` dan `/stage0`) di-prerender statis; seluruh panggilan ke helper/OpenCode dilakukan dari browser pengguna ke `127.0.0.1`/`localhost` sesuai CSP `connect-src`.

## 2. Model gratis bawaan, bukan API key per pengguna

- **PRD:** model dipilih admin; tiap pengguna memasang API key sendiri dengan batas biaya; setup meminta API key.
- **Implementasi:** Nalar hanya memilih model gratis dari penyedia bawaan OpenCode (`opencode`). Urutan preferensi: `opencode/deepseek-v4.1-flash-free`, lalu model gratis lain yang layak (mis. `opencode/gpt-5-nano`, `opencode/grok-code`, `opencode/big-pickle`, atau kandidat `-free`/`flash` lain). Model berbayar tidak pernah dipilih. Tidak ada langkah API key dan tidak ada pengaturan model di UI.
- **Alasan:** tujuan produk tidak membebani pengguna awam dengan biaya/kunci API. `nalar-helper login --show` menampilkan password; `nalar-helper login --auth` tetap tersedia sebagai jalur opsional bila model gratis perlu diaktivasi atau pengguna ingin menambah penyedia lain.

## 3. Engine OpenCode dipasang dan diisolasi oleh helper

- **PRD:** `npm i -g opencode-ai@1.19.6`.
- **Implementasi:** `nalar-helper setup` mengunduh OpenCode 1.19.6 (Windows: `opencode-windows-x64`) ke `%LOCALAPPDATA%\Nalar\engine\opencode\1.19.6` dan menjalankannya dari sana. Tidak ada `opencode` global yang dipasang atau diubah.
- Proses OpenCode dijalankan dengan lingkungan terisolasi:
  - `XDG_DATA_HOME`, `XDG_CONFIG_HOME`, `XDG_STATE_HOME`, `XDG_CACHE_HOME` di bawah `%LOCALAPPDATA%\Nalar\xdg`;
  - `OPENCODE_TEST_HOME` diarahkan ke `%LOCALAPPDATA%\Nalar\home` (folder kosong) sehingga OpenCode tidak memindai `~/.opencode`/skill global pengguna; `TEMP`/`TMP`/`TMPDIR` ke `%LOCALAPPDATA%\Nalar\tmp` (`HOME`/`USERPROFILE` tidak diubah agar shell pengguna tetap normal);
  - `OPENCODE_CONFIG_DIR` = `%LOCALAPPDATA%\Nalar\config`, `OPENCODE_CONFIG` = `.../config/opencode.json`;
  - `OPENCODE_DISABLE_PROJECT_CONFIG=true`, `OPENCODE_DISABLE_AUTOUPDATE=true`, `OPENCODE_DISABLE_EXTERNAL_SKILLS=true`, `OPENCODE_DISABLE_CLAUDE_CODE=true`;
  - `OPENCODE_CONFIG_CONTENT` dihapus dari environment.
- **Alasan:** mengunci versi 1.19.6 dan mencegah bentrok dengan OpenCode lain di laptop pengguna (mis. v2.4.5 di `~/.bun/bin/opencode.exe`), termasuk agen/skill/pengaturan pribadi pengguna. Diuji: daftar agen hanya berisi agen bawaan OpenCode + empat mode Nalar.

## 4. Runtime Python portabel

- **PRD:** risiko "olah Excel/PDF butuh Python atau library yang belum ada" diserahkan pada tahap setup.
- **Implementasi:** helper memasang `uv` 0.12.9 portabel dan Python 3.13 ke `%LOCALAPPDATA%\Nalar\python`, membuat venv dengan `pandas`, `openpyxl`, `pypdf`, dan `python-docx`, tanpa memakai Python global. Direktori venv dan `uv` ditambahkan ke `PATH` proses OpenCode, bersama `VIRTUAL_ENV`, `NALAR_PYTHON`, `NALAR_WORKSPACE`, `UV_PYTHON_INSTALL_DIR`, dan `UV_CACHE_DIR`.
- **Ekstraksi dokumen:** helper menyertakan `extract_docs.py` (Python) untuk membuat berkas teks pendamping di `uploads/.nalar/<nama>.txt` bagi PDF, DOCX, XLSX, dan CSV. UI menyembunyikan folder `.nalar`, dan agen `tanya-dokumen` diarahkan membaca berkas pendamping tersebut.

## 5. Cakupan helper lebih besar

- **PRD:** "paket npm kecil yang menyalakan `opencode serve` dan menerima upload file".
- **Implementasi:** paket `web-opencode-helper` (CLI `nalar-helper`) dengan perintah:
  - `setup [--origin <url>] [--skip-python] [--force]`
  - `start [--port <port>] [--opencode-port <port>] [--no-open]`
  - `allow [origin]`
  - `doctor [--json]`
  - `login [--auth] [--show]`
- Helper HTTP mendengarkan di `127.0.0.1`, port default `4097`, otomatis mencoba `4098–4106` bila terpakai. Port OpenCode dipilih dinamis dan dilaporkan lewat `/health` dan `/status`.
- Endpoint: `GET /health` (publik, `Access-Control-Allow-Origin: *`), `GET /status`, `POST /upload` (multipart field `file`), `GET /files`, `GET /download?path=...`. Semua kecuali `/health` memakai Basic auth `opencode:<password>` dan validasi Origin terhadap daftar `allowedOrigins`.
- `mulai.bat` dibuat di folder kerja (Windows) agar pemakaian harian cukup klik dua kali; `nalar-helper start` juga membuka situs Nalar bila alamat web sudah diizinkan.
- **Alasan:** memenuhi kebutuhan satu perintah untuk pemasangan, isolasi, upload, dan pemakaian sehari-hari tanpa terminal.

## 6. Empat mode dan lokasi konfigurasi

- **PRD:** dua mode contoh (`tanya-dokumen`, `olah-data`) di `opencode.json` folder kerja; Chat Umum dan Buat Web/Script menyusul.
- **Implementasi:** empat agen primary: `chat-umum`, `tanya-dokumen`, `olah-data`, `buat-web`, masing-masing dengan prompt bahasa Indonesia dan izin:
  - `chat-umum`, `tanya-dokumen`: `edit: deny`, `bash: deny`, `webfetch: deny`, `external_directory: deny`;
  - `olah-data`, `buat-web`: `edit: allow`, `bash: ask`, `webfetch: ask`, `external_directory: deny`. (`buat-web` diberi `edit: allow` agar bisa menulis halaman/script langsung, dan `bash: ask` untuk menjalankan script Python.)
- Konfigurasi ditulis ke `%LOCALAPPDATA%\Nalar\config\opencode.json`, bukan ke folder kerja, agar terisolasi dan tidak tercampur berkas pengguna. Folder kerja tetap berisi `uploads/`, `outputs/`, `projects/`, `PANDUAN.txt`, dan `mulai.bat`.
- **UX mode:** memilih mode di sidebar memulai percakapan baru dengan mode tersebut. Mode percakapan lama diambil dari agen pada pesan pengguna pertama, sehingga riwayat tetap menampilkan mode yang benar. Saat mengirim pesan pertama, sesi dibuat lebih dahulu lalu prompt dikirim setelah ID sesi termuat.

## 7. Lokasi folder bawaan

- **PRD:** `opencode.json` di folder kerja; tidak menyebut lokasi folder.
- **Implementasi:** data dan engine di `%LOCALAPPDATA%\Nalar`; folder kerja di `%USERPROFILE%\Documents\Nalar` (bukan Desktop). Dapat diubah dengan `NALAR_HOME` dan `NALAR_WORKSPACE`.

## 8. Tahap 0 lebih lengkap

- **PRD:** halaman tes di Vercel: connect dan satu prompt, di Windows.
- **Implementasi:** `/stage0` menjalankan 11 pemeriksaan dari browser:
  1. konteks aman & browser;
  2. izin Local Network Access;
  3. helper menjawab `/health` (tanpa password);
  4. password & CORS helper (`/status`);
  5. alamat OpenCode (dari helper atau manual);
  6. permintaan tanpa password ke OpenCode harus ditolak 401/403 (sekaligus membuktikan CORS);
  7. kesehatan OpenCode & versi 1.19.6;
  8. empat mode Nalar terdaftar;
  9. stream `/event` menerima event pertama;
  10. model gratis tersedia;
  11. uji satu prompt ke model gratis (membuat sesi percobaan, mengirim pertanyaan, lalu menghapus sesi).
- Tersedia tombol **Salin laporan** (JSON) untuk bukti uji manual di Chrome/Edge.

## 9. Yang belum diverifikasi / tetap menjadi pekerjaan pengguna

- **Deploy Vercel & uji Stage 0 di Chrome/Edge Windows:** belum bisa dilakukan dari lingkungan pengembangan; ikuti `docs/DEPLOY.md`.
- **Publikasi npm `web-opencode-helper`:** paket sudah siap (`prepublishOnly` membangun `dist/`), tetapi belum dipublikasikan karena membutuhkan login npm pengguna.
- **Uji ke orang awam (tahap 4):** belum dijalankan; membutuhkan pengguna nyata.
- **Dukungan browser:** Chrome/Edge terbaru di Windows menjadi target uji. Perilaku Local Network Access di Edge tertentu belum diverifikasi; halaman `/stage0` akan melaporkan status izinnya.
- **Dukungan OS lain:** helper memiliki jalur non-Windows (`~/.local/share/nalar`, `~/Nalar`), tetapi E2E penuh baru dijalankan di Windows.

## 10. Di luar scope (tetap seperti PRD)

Tanpa login akun, tanpa akses dari perangkat lain, tanpa sinkronisasi, tanpa preview ala Artifacts, tanpa voice, tanpa UI khusus mobile, tanpa pengaturan model oleh pengguna.
