# PRD v1.0: Web Chat untuk OpenCode Lokal

Status: **Final**, 16 Desember 2026. Menggantikan v0.1 dan v0.2.
Arsitektur divalidasi di tahap 0; jika tes gagal, bagian 5 direvisi.

## 1. Ringkasan
Web chat di Vercel, seperti Claude atau ChatGPT, sebagai tampilan untuk OpenCode yang berjalan di laptop masing-masing pengguna. Pengguna memasang OpenCode lewat npm, menjalankannya sekali klik, lalu bekerja sepenuhnya di browser.

## 2. Masalah
Orang awam bingung memakai OpenCode lewat CLI, meskipun sudah dijelaskan.

## 3. Ukuran berhasil
- 4 dari 5 orang awam menyelesaikan upload, permintaan, dan download tanpa dibantu.
- Setup pertama di bawah 15 menit dengan panduan.
- Pemakaian harian tanpa mengetik perintah.

## 4. Pengguna dan use case
Orang non-teknis, satu orang per laptop. Kebutuhan: obrolan umum, tanya jawab dokumen, olah Excel/CSV, membuat laporan, membuat web/script sederhana.

## 5. Arsitektur

```
Vercel  --(kirim file statis)-->  Browser user
                                     |  HTTP + password
                                     v
Laptop user:  helper --> opencode serve (127.0.0.1) --> API model
                |                 |
                +---- folder kerja ----+
```

- **Frontend:** React + Vite, statis. Tanpa API route, tanpa database.
- **Engine:** OpenCode 1.19.6 (`npm i -g opencode-ai@1.19.6`), versi dikunci.
- **Helper:** paket npm kecil yang menyalakan `opencode serve` dan menerima upload file.
- **Riwayat:** dari session OpenCode.

### Kenapa perlu helper
Di 1.19.6, endpoint `/file` hanya untuk membaca. File yang dikirim sebagai lampiran pesan tidak tersimpan ke folder kerja.

| Opsi | Kelebihan | Kekurangan |
|------|-----------|------------|
| **A. Helper npm (dipilih)** | Upload rapi, satu perintah untuk semua | Satu komponen tambahan |
| B. Tulis file lewat endpoint `/shell` | Tanpa komponen tambahan | Melewati dialog izin, mengotori riwayat, bergantung pada OS |
| C. User menyalin file manual ke folder | Paling sederhana | Tidak ramah orang awam |

## 6. Hasil uji (16 Desember 2026, Linux, tanpa model AI)

| Diuji | Hasil |
|-------|-------|
| Preflight CORS dari domain terdaftar | Lolos |
| Preflight dari domain lain | Tidak diberi izin |
| Request tanpa password | Ditolak (401) |
| Download file biner via `/file/content` | Utuh (base64) |
| Upload lewat lampiran pesan | Tidak tersimpan ke disk |
| Konfigurasi izin mode | Terbaca |

**Belum diuji:** Windows, browser asli dengan web HTTPS, streaming, dialog izin saat model berjalan.

## 7. Fitur MVP

| ID | Fitur | Kriteria diterima | Sumber |
|----|-------|-------------------|--------|
| F1 | Sambungkan | Input password; status terhubung/terputus dengan petunjuk perbaikan | `GET /agent` |
| F2 | Chat streaming | Balasan bertahap, markdown rapi, tombol Stop | `/event`, `/session/{id}/prompt_async`, `/abort` |
| F3 | Riwayat | Daftar, buka, ganti nama, hapus | `/session` |
| F4 | Upload | Drag and drop, maks. 20 MB, masuk folder kerja | Helper |
| F5 | Download | File hasil muncul sebagai tombol unduh | `/session/{id}/diff`, `/file`, `/file/content` |
| F6 | Mode | Dipilih sebelum mengirim pesan | `/agent` |
| F7 | Persetujuan | Dialog bahasa awam; default Tolak | `/permission` |
| F8 | Pertanyaan agent | Pilihan dari agent bisa dijawab di web | `/question` |

Catatan: stream `/event` dibaca dengan `fetch`, karena `EventSource` tidak bisa mengirim header password. File hasil yang dibuat lewat script mungkin tidak muncul di `diff`, jadi helper atau UI juga perlu membandingkan isi folder.

## 8. Mode

`opencode.json` di folder kerja:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "agent": {
    "tanya-dokumen": {
      "mode": "primary",
      "description": "Tanya jawab dokumen",
      "permission": { "edit": "deny", "bash": "deny", "webfetch": "deny", "external_directory": "deny" }
    },
    "olah-data": {
      "mode": "primary",
      "description": "Olah data dan laporan",
      "permission": { "edit": "allow", "bash": "ask", "webfetch": "ask", "external_directory": "deny" }
    }
  }
}
```

Mode Chat Umum dan Buat Web/Script menyusul dengan pola yang sama.

## 9. Alur pengguna
**Sekali di awal:** pasang Node.js, jalankan script setup (memasang OpenCode dan helper, membuat folder kerja), masukkan API key.

**Sehari-hari:** klik dua kali `mulai.bat`, buka web, masukkan password, chat.

## 10. Keamanan
- Server hanya di `127.0.0.1`, selalu berpassword.
- CORS hanya untuk domain produksi. Helper menerapkan CORS dan password yang sama.
- Password dibuat acak per laptop, tidak pernah ditaruh di Vercel.
- Helper membatasi nama dan lokasi file ke folder kerja.
- Izin OpenCode bukan sandbox. Perintah yang disetujui bisa menyentuh file di luar folder.
- Siapa pun yang menguasai web ini bisa menyuruh agent di laptop pengguna. Amankan akun GitHub dan Vercel dengan 2FA, dan batasi dependensi frontend.
- Isi dokumen dikirim ke penyedia model.

## 11. Di luar scope MVP
Login akun (diganti password server), akses dari perangkat lain, sinkronisasi, preview ala Artifacts, voice, mobile, pengaturan model oleh pengguna.

## 12. Tahapan

| Tahap | Isi | Lanjut jika |
|-------|-----|-------------|
| 0 | Halaman tes di Vercel: connect dan satu prompt, di Windows | Tembus di Chrome dan Edge |
| 1 | Chat, streaming, riwayat | Stabil |
| 2 | Helper, upload, download | File Excel bolak-balik utuh |
| 3 | Mode, persetujuan, pertanyaan agent | Uji izin lolos |
| 4 | Script setup, uji ke orang awam | Ukuran di bagian 3 tercapai |

## 13. Risiko

| Risiko | Mitigasi |
|--------|----------|
| Browser memblokir akses ke localhost | Selesaikan di tahap 0; dukung Chrome/Edge dulu, Safari belum dijamin |
| Setup gagal di laptop pengguna | Script setup, uji di laptop bersih |
| Olah Excel/PDF butuh Python atau library yang belum ada | Tentukan runtime dan pasang lewat setup |
| API berubah saat naik ke V2 | Kunci 1.19.6, kumpulkan panggilan API di satu modul |
| Biaya atau kebocoran API key | Key per pengguna dengan batas biaya |

## 14. Keputusan dan asumsi

**Diputuskan**
- Frontend di Vercel.
- Helper npm untuk menyalakan OpenCode dan menerima upload.
- Password server menggantikan login per user.

**Asumsi kerja (ubah jika keliru)**
- OS pengguna: Windows.
- Model: dipilih admin; tiap pengguna memakai API key sendiri dengan batas biaya.
- Domain: domain produksi bawaan Vercel (`*.vercel.app`), ditetapkan saat deploy pertama.
