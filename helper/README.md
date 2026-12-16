# web-opencode-helper

Helper lokal untuk **Nalar** — ruang berpikir di browser yang terhubung ke OpenCode di laptopmu.

Paket ini menyediakan perintah `nalar-helper` untuk:

- menyiapkan folder data & folder kerja, membuat password acak, dan menulis empat mode Nalar;
- mengunduh serta menjalankan **OpenCode 1.19.6** secara terisolasi tanpa mengganggu instalasi OpenCode lain di laptop;
- memasang **Python portabel** (uv 0.12.9 + Python 3.13 + pandas, openpyxl, pypdf, python-docx) untuk mode Olah Data dan Tanya Dokumen;
- menerima lampiran dari browser (maks. 20 MB per berkas), mengekstrak teks dokumen, dan melayani daftar/unduhan berkas di folder kerja;
- menyediakan allowlist origin (CORS) dan Basic auth untuk melindungi akses dari situs lain.

Web Nalar (Next.js di Vercel) hanya mengirim berkas statis. Browser pengguna terhubung langsung ke helper di `127.0.0.1`; tidak ada data atau password yang lewat server Vercel.

## Prasyarat

- **Node.js 20 atau lebih baru** (diuji dengan Node 24 di Windows).
- Koneksi internet saat `setup` (mengunduh OpenCode dan Python) dan saat memakai model gratis.
- Windows 10/11 adalah target utama; macOS dan Linux didukung oleh helper (folder dan path menyesuaikan).

## Pemasangan

```powershell
npm install -g web-opencode-helper
nalar-helper setup --origin https://alamat-nalar-anda.vercel.app
```

Di akhir setup, CLI menampilkan **Password Nalar** (20 karakter, username `opencode`). Password yang sama dipakai untuk helper dan OpenCode.

Pemakaian sehari-hari di Windows: klik dua kali `mulai.bat` di folder kerja (bawaan `Documents\Nalar`). Biarkan jendela helper terbuka.

## Perintah

| Perintah | Keterangan |
|----------|------------|
| `nalar-helper setup [--origin <url>] [--skip-python] [--force]` | Persiapan sekali saja: folder, password, konfigurasi empat mode, `mulai.bat`, OpenCode 1.19.6, Python portabel. `--force` memasang ulang engine/uv/Python. |
| `nalar-helper start [--port <port>] [--opencode-port <port>] [--no-open]` | Menyalakan helper dan OpenCode terisolasi lalu membuka situs Nalar bila origin sudah diizinkan. Port helper default `4097`, otomatis mencoba `4098–4106`; port OpenCode dipilih dinamis. |
| `nalar-helper allow [origin]` | Menambahkan origin web yang diizinkan; tanpa argumen menampilkan daftar. Mulai ulang helper agar berlaku. |
| `nalar-helper doctor [--json]` | Memeriksa kesehatan pemasangan (Node, folder, password, konfigurasi mode, engine, Python, origin, helper/OpenCode berjalan). |
| `nalar-helper login [--show] [--auth]` | Menampilkan password & status. `--auth` menjalankan login provider OpenCode secara interaktif (opsional; model gratis bawaan biasanya langsung aktif). |
| `nalar-helper --version` / `--help` | Versi dan bantuan. |

## Lokasi berkas

| Isi | Windows (bawaan) | macOS/Linux (bawaan) |
|-----|------------------|----------------------|
| Data, password, engine, Python, log | `%LOCALAPPDATA%\Nalar` | `~/.local/share/nalar` (atau `$XDG_DATA_HOME/nalar`) |
| Folder kerja | `%USERPROFILE%\Documents\Nalar` | `~/Nalar` |
| Konfigurasi helper (`helper.json`, mode 0600) | `%LOCALAPPDATA%\Nalar\helper.json` | `~/.local/share/nalar/helper.json` |
| Konfigurasi OpenCode & empat mode | `%LOCALAPPDATA%\Nalar\config\opencode.json` | `~/.local/share/nalar/config/opencode.json` |
| Engine OpenCode 1.19.6 | `%LOCALAPPDATA%\Nalar\engine\opencode\1.19.6` | `~/.local/share/nalar/engine/opencode/1.19.6` |
| Log | `%LOCALAPPDATA%\Nalar\logs` | `~/.local/share/nalar/logs` |
| Folder kerja: `uploads/`, `outputs/`, `projects/`, `PANDUAN.txt`, `mulai.bat` | `Documents\Nalar` | `~/Nalar` |

Variabel lingkungan yang dapat menimpa: `NALAR_HOME` (folder data) dan `NALAR_WORKSPACE` (folder kerja). `NALAR_HELPER_PORT` dan `NALAR_NO_OPEN=1` juga dikenali saat `start`.

## Isolasi OpenCode

Helper mengunduh OpenCode 1.19.6 ke folder data Nalar dan menjalankannya dengan lingkungan terisolasi:

- `XDG_DATA_HOME`, `XDG_CONFIG_HOME`, `XDG_STATE_HOME`, `XDG_CACHE_HOME` di bawah `<data>/xdg`;
- `OPENCODE_TEST_HOME=<data>/home` (folder kosong) sehingga `~/.opencode` pengguna tidak dipindai;
- `TEMP`/`TMP`/`TMPDIR=<data>/tmp`;
- `OPENCODE_CONFIG_DIR=<data>/config`, `OPENCODE_CONFIG=<data>/config/opencode.json`;
- `OPENCODE_DISABLE_PROJECT_CONFIG=true`, `OPENCODE_DISABLE_AUTOUPDATE=true`, `OPENCODE_DISABLE_EXTERNAL_SKILLS=true`, `OPENCODE_DISABLE_CLAUDE_CODE=true`;
- `OPENCODE_CONFIG_CONTENT` dihapus dari environment;
- `OPENCODE_SERVER_USERNAME=opencode` dan `OPENCODE_SERVER_PASSWORD=<password Nalar>`;
- venv Python dan direktori `uv` ditambahkan ke `PATH` beserta `VIRTUAL_ENV`, `NALAR_PYTHON`, `NALAR_WORKSPACE`, `UV_PYTHON_INSTALL_DIR`, `UV_CACHE_DIR`.

Dengan cara ini OpenCode lain di laptop (mis. versi 2.x) beserta agen, skill, dan konfigurasi pribadinya tidak tersentuh.

## Empat mode Nalar

Ditulis ke `config/opencode.json` dan tersedia sebagai agen primary:

| Agen | Untuk | Izin |
|------|-------|------|
| `chat-umum` | Obrolan umum | `edit`, `bash`, `webfetch`, `external_directory`: `deny` |
| `tanya-dokumen` | Tanya jawab dokumen | `edit`, `bash`, `webfetch`, `external_directory`: `deny` |
| `olah-data` | Olah data & laporan | `edit: allow`, `bash: ask`, `webfetch: ask`, `external_directory: deny` |
| `buat-web` | Buat web/script | `edit: allow`, `bash: ask`, `webfetch: ask`, `external_directory: deny` |

## HTTP API helper

Helper mendengarkan hanya di `127.0.0.1` pada port pilihannya (default `4097`). `GET /health` bersifat publik; endpoint lain memerlukan:

- **Basic auth:** username `opencode`, password Nalar (`Authorization: Basic ...`);
- **Origin:** bila header `Origin` ada, nilainya harus terdaftar di `allowedOrigins` (CORS preflight `OPTIONS` dijawab 204 tanpa auth; origin yang tidak diizinkan mendapat 403 tanpa header CORS). Permintaan tanpa `Origin` (CLI) diizinkan dengan Basic auth yang benar.

| Endpoint | Deskripsi |
|----------|-----------|
| `GET /health` | Publik. `{ ok, service: "web-opencode-helper", version }`. |
| `GET /status` | Status helper: URL/versi OpenCode, folder kerja, ketersediaan Python, model gratis terpilih, batas upload, daftar origin. |
| `POST /upload` | `multipart/form-data` dengan field `file`. Menyimpan ke `uploads/` dengan nama unik, menolak ekstensi berbahaya dan berkas > 20 MB, serta mengekstrak teks PDF/DOCX/XLSX/CSV ke `uploads/.nalar/<nama>.txt` bila Python tersedia. |
| `GET /files?since=<ms>&limit=<n>` | Daftar berkas di `outputs/`, `projects/`, `uploads/`, dan akar folder kerja (folder tersembunyi seperti `.nalar` tidak ditampilkan). |
| `GET /download?path=<relatif>` | Mengunduh berkas di dalam folder kerja; path traversal dan symlink keluar folder ditolak. |

Batas: `MAX_UPLOAD_BYTES` 20 MB dan `MAX_FILES_PER_MESSAGE` 5.

## Python portabel

- `uv` 0.12.9 diunduh dari rilis resmi Astral ke `<data>/python/uv`.
- Python 3.13 dipasang lewat `uv` ke `<data>/python/interpreters`.
- Venv di `<data>/python/venv` berisi `pandas`, `openpyxl`, `pypdf`, `python-docx`.
- Skrip `extract_docs.py` di `<data>/python` membuat berkas teks pendamping untuk dokumen yang dilampirkan.

Tidak ada Python global yang dibutuhkan atau diubah. Gunakan `setup --skip-python` bila hanya ingin mencoba mode tanpa Olah Data.

## Pemecahan masalah

- Jalankan `nalar-helper doctor` untuk pemeriksaan lengkap; `--json` untuk laporan terstruktur.
- Log ada di `<data>/logs/helper.log` dan `<data>/logs/opencode.log` (setel `NALAR_DEBUG=1` untuk stack trace error CLI).
- Origin ditolak? `nalar-helper allow https://alamat-situs`, lalu **mulai ulang helper**.
- Password lupa? `nalar-helper login --show` atau `nalar-helper doctor`.
- Model gratis tidak muncul? Pastikan internet aktif, jalankan `nalar-helper login --auth`, lalu mulai ulang helper.
- Engine rusak? `nalar-helper setup --force`.

Panduan deploy dan uji Tahap 0 di Chrome/Edge Windows ada di `docs/DEPLOY.md` repositori proyek. Ringkasan penyimpangan dari PRD ada di `docs/PRD-DEVIATIONS.md`.

## Lisensi

MIT
