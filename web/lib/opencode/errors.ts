import type { MessageError, SessionStatus } from "@/lib/opencode/types";

export type ConnectErrorKind =
  | "helper-offline"
  | "helper-unauthorized"
  | "helper-cors"
  | "opencode-offline"
  | "opencode-unauthorized"
  | "opencode-cors"
  | "no-free-model"
  | "invalid-url"
  | "unknown";

export interface ConnectErrorInfo {
  kind: ConnectErrorKind;
  title: string;
  detail: string;
  steps: string[];
}

export function connectError(
  kind: ConnectErrorKind,
  detail?: string,
): ConnectErrorInfo {
  switch (kind) {
    case "helper-offline":
      return {
        kind,
        title: "Helper belum berjalan",
        detail:
          detail ??
          "Nalar tidak menemukan helper di laptop ini. Helper adalah jembatan kecil yang menyalakan OpenCode dan menerima file.",
        steps: [
          "Buka folder Nalar di Documents (bawaan), lalu klik dua kali mulai.bat.",
          "Tunggu sampai jendela hitam menampilkan “Nalar siap”.",
          "Kembali ke halaman ini dan tekan Coba lagi.",
          "Kalau muncul izin Local Network Access, pilih Izinkan.",
        ],
      };
    case "helper-unauthorized":
      return {
        kind,
        title: "Password tidak cocok",
        detail:
          detail ??
          "Helper menolak password ini. Gunakan password yang tampil saat setup pertama.",
        steps: [
          "Periksa huruf besar/kecil dan spasi di akhir password.",
          "Kalau lupa, buka Command Prompt di laptop lalu jalankan: nalar-helper doctor.",
          "Ikuti petunjuk untuk membuat password baru, lalu sambungkan ulang.",
        ],
      };
    case "helper-cors":
      return {
        kind,
        title: "Alamat situs ini belum diizinkan helper",
        detail:
          detail ??
          "Helper hanya menerima permintaan dari alamat Nalar yang terdaftar. Ini melindungi laptopmu dari situs lain.",
        steps: [
          "Buka Command Prompt di laptop.",
          "Jalankan perintah yang ditampilkan di bawah, dengan alamat situs ini.",
          "Tutup jendela Nalar, lalu jalankan mulai.bat lagi.",
        ],
      };
    case "opencode-offline":
      return {
        kind,
        title: "OpenCode belum menyala",
        detail:
          detail ??
          "Helper berjalan, tetapi mesin OpenCode belum bisa dihubungi. Biasanya ini terjadi karena proses OpenCode berhenti.",
        steps: [
          "Tutup jendela helper, lalu klik dua kali mulai.bat lagi.",
          "Tunggu 10–20 detik agar OpenCode siap.",
          "Tekan Coba lagi.",
        ],
      };
    case "opencode-unauthorized":
      return {
        kind,
        title: "Password helper benar, tetapi OpenCode menolak",
        detail:
          detail ??
          "Password yang tersimpan di helper berbeda dengan password OpenCode yang sedang berjalan.",
        steps: [
          "Tutup jendela helper.",
          "Jalankan nalar-helper doctor di Command Prompt.",
          "Ikuti petunjuk untuk menyelaraskan password, lalu mulai lagi.",
        ],
      };
    case "opencode-cors":
      return {
        kind,
        title: "Browser memblokir koneksi ke OpenCode",
        detail:
          detail ??
          "Alamat situs Nalar belum diizinkan OpenCode, atau izin Local Network Access belum diberikan.",
        steps: [
          "Pada bilah alamat, klik ikon di sebelah kiri alamat situs.",
          "Atur izin “Local network access” menjadi Izinkan, lalu muat ulang halaman.",
          "Kalau masih gagal, jalankan: nalar-helper allow <alamat situs ini>.",
          "Mulai ulang helper, lalu coba lagi.",
        ],
      };
    case "no-free-model":
      return {
        kind,
        title: "Model gratis belum aktif",
        detail:
          detail ??
          "OpenCode terhubung, tetapi tidak menemukan model gratis yang bisa dipakai. Nalar sengaja tidak memakai model berbayar.",
        steps: [
          "Buka Command Prompt di laptop.",
          "Jalankan: nalar-helper login",
          "Ikuti proses login OpenCode di browser yang terbuka.",
          "Kembali ke Nalar dan tekan Coba lagi.",
        ],
      };
    case "invalid-url":
      return {
        kind,
        title: "Alamat tidak valid",
        detail: detail ?? "Gunakan alamat http://127.0.0.1 dengan port yang benar.",
        steps: ["Salin alamat yang ditampilkan helper saat mulai."],
      };
    default:
      return {
        kind: "unknown",
        title: "Koneksi belum berhasil",
        detail: detail ?? "Terjadi kesalahan yang belum dikenali.",
        steps: [
          "Pastikan helper dan OpenCode masih berjalan.",
          "Muat ulang halaman ini.",
          "Buka /stage0 untuk melihat pemeriksaan yang lebih rinci.",
        ],
      };
  }
}

export function describeSessionError(error: MessageError | undefined): string | null {
  if (!error) return null;
  switch (error.name) {
    case "ProviderAuthError":
      return "Model gratis perlu diaktifkan. Jalankan nalar-helper login di laptopmu, lalu coba lagi.";
    case "MessageAbortedError":
      return null;
    case "MessageOutputLengthError":
      return "Balasan terpotong karena mencapai batas panjang. Coba minta ringkasan atau lanjutkan percakapan.";
    case "ContextOverflowError":
      return "Percakapan terlalu panjang untuk model ini. Mulai percakapan baru atau minta ringkasan.";
    case "ContentFilterError":
      return "Permintaan ini ditolak oleh penyedia model. Coba ubah kata-kata atau lampiranmu.";
    case "APIError": {
      const status = error.data?.statusCode;
      if (status === 429) return "Kuota gratis sedang habis. Tunggu sebentar, lalu coba lagi.";
      if (status === 401 || status === 403) return "Model menolak kredensial. Jalankan nalar-helper login.";
      if (status === 402) return "Model ini meminta pembayaran. Nalar hanya memakai model gratis.";
      return error.data?.message ?? "Penyedia model mengembalikan kesalahan.";
    }
    case "UnknownError":
      return error.data?.message ?? "Terjadi kesalahan yang tidak diketahui.";
    default:
      return error.data?.message ?? `Kesalahan model: ${error.name}`;
  }
}

export function describeStatus(status: SessionStatus | undefined): string | null {
  if (!status) return null;
  if (status.type === "retry") {
    return `Mencoba lagi (${status.attempt + 1}). ${status.message}`;
  }
  if (status.type === "busy") return "Nalar sedang bekerja…";
  return null;
}
