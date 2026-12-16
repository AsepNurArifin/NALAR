# Deploy & Uji Tahap 0

Panduan ini mencakup: deploy web Nalar ke Vercel, menerbitkan helper ke npm, memasang helper di laptop Windows, dan menjalankan uji Tahap 0 di Chrome dan Edge.

Arsitektur singkat:

```
Vercel (file statis web/)  --->  Browser pengguna
                                      |  HTTP + Basic auth (127.0.0.1)
                                      v
Laptop:  nalar-helper  --->  OpenCode 1.19.6 terisolasi  --->  penyedia model gratis
              |
              +--- folder kerja (%USERPROFILE%\Documents\Nalar)
              +--- data & engine (%LOCALAPPDATA%\Nalar)
```

Tidak ada API route Vercel, database, atau penerusan lalu lintas ke laptop. Vercel hanya mengirim berkas web; browser terhubung langsung ke `http://127.0.0.1:4097` (helper) dan port OpenCode yang dilaporkan helper.

---

## 1. Prasyarat

- Node.js 20 atau lebih baru (diuji dengan Node 24.18.0) dan npm.
- Akun Vercel dan repositori GitHub (atau Vercel CLI).
- Akun npm untuk menerbitkan `web-opencode-helper` (hanya sekali).
- Windows 10/11 dengan Chrome atau Edge versi terbaru untuk uji Tahap 0.

## 2. Deploy web ke Vercel

1. Dorong seluruh repositori ke GitHub.
2. Di Vercel: **Add New → Project**, impor repositori.
3. Atur:
   - **Root Directory:** `web`
   - **Framework Preset:** Next.js
   - **Install Command:** biarkan bawaan (Vercel mendeteksi `web/bun.lock` dan menjalankan `bun install`; jika ingin eksplisit: `bun install --frozen-lockfile`)
   - **Build Command:** `bun run build` (atau biarkan bawaan `next build`)
   - **Output Directory:** bawaan `.next`
   - **Environment Variables:** tidak ada yang diperlukan. Jangan menaruh password Nalar di Vercel.
4. Klik **Deploy**. `web/vercel.json` menetapkan region `sin1`, `cleanUrls`, dan framework Next.js.
5. Setelah selesai, catat URL produksi, misalnya `https://nalar-anda.vercel.app`.
6. Jika proyek memakai Deployment Protection / Vercel Authentication, pastikan domain produksi dapat dibuka oleh pengguna (untuk pemakaian umum, matikan proteksi pada Production).

Verifikasi cepat: buka `https://nalar-anda.vercel.app` dan `https://nalar-anda.vercel.app/stage0` — keduanya halaman statis dan bisa dibuka tanpa helper. Halaman `/stage0` akan menampilkan helper belum berjalan sampai langkah 4 selesai.

> Alternatif CLI: dari folder `web/`, jalankan `vercel --prod` lalu ikuti petunjuknya (Root Directory tetap `web`).

## 3. Terbitkan helper ke npm (sekali)

Dari folder `helper/`:

```powershell
bun install
bun run test
bun run typecheck
bun run build
npm pack --dry-run   # periksa isi paket: dist/ dan README.md
npm login
npm publish --access public
```

`prepublishOnly` menjalankan build ulang sebelum publikasi. Setelah berhasil, pengguna lain dapat menjalankan:

```powershell
npm install -g web-opencode-helper
nalar-helper --version
```

**Belum siap publikasi?** Untuk pengujian lokal di laptop sendiri, ganti dua perintah terakhir dengan tautan lokal dari folder `helper/`:

```powershell
npm link            # atau: npm install -g .
nalar-helper --version
```

Nama paket `web-opencode-helper` harus tersedia di npm; jika sudah dipakai pihak lain, ubah `name` di `helper/package.json` sebelum publikasi dan sesuaikan perintah di dokumen.

## 4. Pasang helper di laptop Windows

Jalankan di Command Prompt (bukan PowerShell yang memblokir skrip npm bila kebijakan ExecutionPolicy ketat):

```powershell
npm install -g web-opencode-helper
nalar-helper setup --origin https://nalar-anda.vercel.app
```

Yang dilakukan `setup`:

- Membuat folder data `%LOCALAPPDATA%\Nalar` dan folder kerja `%USERPROFILE%\Documents\Nalar` (`uploads/`, `outputs/`, `projects/`), plus `PANDUAN.txt` dan `mulai.bat`.
- Membuat password acak 20 karakter di `%LOCALAPPDATA%\Nalar\helper.json` (username selalu `opencode`).
- Menulis konfigurasi empat mode ke `%LOCALAPPDATA%\Nalar\config\opencode.json`.
- Mengunduh dan mengekstrak OpenCode 1.19.6 ke `%LOCALAPPDATA%\Nalar\engine\opencode\1.19.6` (tidak menyentuh instalasi OpenCode lain).
- Mengunduh `uv` 0.12.9, memasang Python 3.13 dan venv berisi `pandas`, `openpyxl`, `pypdf`, `python-docx` di `%LOCALAPPDATA%\Nalar\python`.

Di akhir, CLI menampilkan **Password Nalar**. Simpan; tampilkan lagi kapan saja dengan:

```powershell
nalar-helper login --show
```

Perintah helper lain:

| Perintah | Kegunaan |
|----------|----------|
| `nalar-helper setup [--origin <url>] [--skip-python] [--force]` | Persiapan awal / perbaikan. `--force` memasang ulang engine & Python. |
| `nalar-helper start [--port <port>] [--opencode-port <port>] [--no-open]` | Menyalakan helper + OpenCode; port helper default 4097, pindah otomatis 4098–4106 bila terpakai; port OpenCode dipilih otomatis. |
| `nalar-helper allow [origin]` | Menambah origin yang diizinkan, atau menampilkan daftar bila tanpa argumen. |
| `nalar-helper doctor [--json]` | Memeriksa Node, folder, password, konfigurasi mode, engine, Python, origin, helper/OpenCode berjalan. |
| `nalar-helper login [--show] [--auth]` | Menampilkan password & status; `--auth` menjalankan login provider OpenCode opsional secara interaktif. |

**Pemakaian harian:** klik dua kali `mulai.bat` di `Documents\Nalar`. Jendela hitam menampilkan “Nalar siap dipakai.” lalu membuka situs Nalar di browser (bila origin sudah diizinkan). Biarkan jendela itu terbuka; tekan `Ctrl+C` untuk menghentikan.

Jika alamat web berubah (domain baru), jalankan `nalar-helper allow https://alamat-baru...`, lalu tutup dan mulai ulang helper.

> Untuk mencoba tanpa mengganggu data asli, setel `NALAR_HOME` dan `NALAR_WORKSPACE` ke folder sementara sebelum menjalankan perintah helper.

## 5. Uji Tahap 0 di Chrome dan Edge (Windows)

### Persiapan

1. Jalankan `mulai.bat` (atau `nalar-helper start`). Pastikan muncul “Nalar siap dipakai.” dan helper mendengarkan di `http://127.0.0.1:4097` (atau port lain yang tertulis).
2. Siapkan password dari output `setup` atau `nalar-helper login --show`.
3. Pastikan origin Vercel sudah diizinkan: `nalar-helper allow` menampilkan `https://nalar-anda.vercel.app`. Jika belum: `nalar-helper allow https://nalar-anda.vercel.app`, lalu mulai ulang helper.

### Langkah uji (ulangi untuk Chrome dan Edge)

1. Buka `https://nalar-anda.vercel.app/stage0`.
2. Tempel **Password Nalar**.
3. Klik **Jalankan semua pemeriksaan**. Jika browser meminta izin **Local Network Access** / akses jaringan lokal, pilih **Izinkan** (Allow).
4. Hasil yang diharapkan: badge **Koneksi dasar siap**, **10 lolos · 0 perhatian · 0 gagal**. Pemeriksaan “Satu prompt ke model gratis” masih berstatus *Belum diuji*.
5. Klik **Uji satu prompt**. Tunggu 10–30 detik.
6. Hasil yang diharapkan: badge **Siap dipakai**, **11 lolos · 0 perhatian · 0 gagal**, dan balasan singkat model muncul di bagian “Uji satu prompt”.
7. Klik **Salin laporan** untuk menyimpan bukti JSON (timestamp, origin, browser, helper URL, OpenCode URL, status tiap pemeriksaan, model, balasan).
8. Ulangi langkah 1–7 di Microsoft Edge.

### Daftar 11 pemeriksaan

| # | Pemeriksaan | Lolos berarti |
|---|-------------|---------------|
| 1 | Browser & konteks aman | Halaman HTTPS/localhost, browser dikenali (Chrome/Edge Windows). |
| 2 | Izin Local Network Access | Izin tidak ditolak; browser akan meminta saat koneksi pertama bila perlu. Status `prompt` dianggap lolos. |
| 3 | Helper menjawab di laptop | `GET /health` mengembalikan `ok: true` tanpa password. |
| 4 | Password & CORS helper | `GET /status` dengan Basic auth berhasil dan origin halaman ada di daftar izin helper. |
| 5 | Alamat OpenCode | URL OpenCode diketahui dari `/status` (atau diisi manual). |
| 6 | Tanpa password harus ditolak | `GET /global/health` tanpa password mendapat 401/403 — membuktikan password aktif dan CORS OpenCode menerima origin halaman. |
| 7 | Kesehatan OpenCode | `GET /global/health` dengan password mengembalikan versi 1.19.6. |
| 8 | Empat mode Nalar terdaftar | Agen `chat-umum`, `tanya-dokumen`, `olah-data`, `buat-web` ada di `GET /agent`. |
| 9 | Stream peristiwa (`/event`) | SSE terbuka dan event pertama diterima. |
| 10 | Model gratis tersedia | `GET /provider` berisi model gratis; model terpilih dilaporkan (utamanya `opencode/deepseek-v4.1-flash-free`). |
| 11 | Satu prompt ke model gratis | Sesi percobaan dibuat, prompt dijawab model gratis, lalu sesi dihapus. |

Catatan: DevTools bisa menampilkan error untuk respons 401 yang memang diharapkan pada pemeriksaan #6 dan `ERR_CONNECTION_REFUSED` pada probe port helper cadangan yang tidak terpakai; itu normal.

### Uji asap halaman utama

Setelah `/stage0` lolos di kedua browser, buka `https://nalar-anda.vercel.app`, masukkan password, lalu uji:

1. **Chat Umum:** kirim sapaan; balasan streaming muncul, tombol Stop berfungsi.
2. **Tanya Dokumen:** lampirkan PDF/DOCX; tanyakan isinya; jawaban menyebut fakta dari dokumen tanpa meminta izin shell.
3. **Olah Data:** lampirkan CSV/XLSX; minta ringkasan; setujui dialog izin `bash` bila diminta; hasil `.xlsx` muncul di panel “File & unduhan” dan bisa diunduh; berkas asli di `uploads/` tidak berubah.
4. **Buat Web/Script:** minta halaman sederhana; hasil muncul di `projects/` dan bisa diunduh.
5. **Riwayat:** ganti nama dan hapus percakapan.

## 6. Pemecahan masalah

| Gejala | Tindakan |
|--------|----------|
| “Helper belum berjalan” / helper tidak terdeteksi | Pastikan jendela helper terbuka. Jalankan `nalar-helper doctor`. Jika helper di port lain, buka **Atur manual** di layar sambung dan isi alamatnya. |
| “Alamat situs ini belum diizinkan helper” (CORS) | Jalankan `nalar-helper allow https://alamat-situs`, lalu **tutup dan mulai ulang helper** (konfigurasi dibaca saat start). Muat ulang halaman. |
| “Password tidak cocok” (401) | Salin ulang password dengan `nalar-helper login --show` atau `nalar-helper doctor`. Username selalu `opencode`. |
| Browser memblokir koneksi ke OpenCode / Local Network Access | Klik ikon di kiri bilah alamat → **Local network access** → **Izinkan** → muat ulang. Pastikan `nalar-helper allow` sudah memuat origin ini dan helper sudah dijalankan ulang. |
| “Model gratis belum aktif” | Periksa koneksi internet, jalankan `nalar-helper doctor`, lalu `nalar-helper login --auth` bila perlu, dan mulai ulang helper. |
| OpenCode tidak mau menyala | Periksa log di `%LOCALAPPDATA%\Nalar\logs\opencode.log` dan `helper.log`. Coba `nalar-helper setup --force` lalu `nalar-helper start`. Jalankan `nalar-helper doctor --json` untuk laporan lengkap. |
| Mode Olah Data tidak bisa menjalankan Python | Jalankan `nalar-helper setup` tanpa `--skip-python`; cek `nalar-helper doctor`. |
| Port helper bentrok | Helper otomatis mencoba 4097–4106. Untuk port khusus: `nalar-helper start --port 4200`, lalu isi alamat itu di **Atur manual**. |
| Ingin mengulang dari data bersih | Tutup helper, hapus `%LOCALAPPDATA%\Nalar` (berisi password, engine, Python) dan bila perlu folder kerja, lalu jalankan `nalar-helper setup --origin <url>` lagi. |

## 7. Pengembangan lokal

Prasyarat: Node 20+, Bun (lockfile proyek memakai `bun.lock`).

```powershell
# Terminal 1 — helper
cd helper
bun install
bun run test
bun run build
$env:NALAR_HOME = "$env:TEMP\nalar-dev\data"
$env:NALAR_WORKSPACE = "$env:TEMP\nalar-dev\work"
node dist/index.js setup --origin http://localhost:3000
node dist/index.js start --no-open

# Terminal 2 — web
cd web
bun install
bun run dev
# buka http://localhost:3000
```

- `bun run test` di `web/` (69 tes) dan `helper/` (83 tes).
- `bun run typecheck` dan `bun run build` di kedua folder.
- Origin lain (mis. `http://127.0.0.1:3000`) harus ditambahkan lewat `node dist/index.js allow <origin>` lalu helper dimulai ulang.
- Setelah mengubah kode helper, jalankan `bun run build` sebelum `node dist/index.js ...`.
- Jika helper ditautkan global (`npm link`), perintah `nalar-helper` memakai kode di `helper/dist`.

## 8. Keamanan operasional

- Password Nalar hanya tersimpan di `%LOCALAPPDATA%\Nalar\helper.json` (mode 0600 di POSIX) dan tidak pernah dikirim ke Vercel. Jangan menaruhnya di environment variable Vercel atau repositori.
- Helper dan OpenCode hanya mendengarkan di `127.0.0.1`. Jangan meneruskan port ke jaringan publik.
- Origin yang diizinkan adalah allowlist CORS; situs lain tidak mendapat header CORS dan ditolak 403.
- Amankan akun GitHub dan Vercel dengan 2FA. Siapa pun yang menguasai origin web dan password dapat memerintahkan agen di laptop.
- Izin OpenCode bukan sandbox: menyetujui perintah `bash` atau akses di luar folder kerja dapat menyentuh berkas lain. Dialog persetujuan default-nya **Tolak**.
- Isi dokumen dan percakapan dikirim ke penyedia model gratis melalui OpenCode.
