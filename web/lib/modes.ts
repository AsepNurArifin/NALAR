export type ModeIcon = "chat" | "document" | "spreadsheet" | "code";

export interface ModeDefinition {
  id: string;
  number: string;
  label: string;
  short: string;
  description: string;
  icon: ModeIcon;
  placeholder: string;
  acceptsFiles: boolean;
  emptyTitle: string;
  examples: string[];
  allowDrop: boolean;
}

export const MODES: ModeDefinition[] = [
  {
    id: "chat-umum",
    number: "01",
    label: "Chat Umum",
    short: "Ngobrol & berpikir",
    description: "Menjawab pertanyaan, membantu menulis, dan menimbang pilihan.",
    icon: "chat",
    placeholder: "Tulis pertanyaan atau ide yang sedang kamu pikirkan…",
    acceptsFiles: true,
    emptyTitle: "Mulai dari pertanyaan apa pun.",
    examples: [
      "Jelaskan konsep ini dengan bahasa yang sederhana.",
      "Bantu saya menulis email yang sopan tapi tegas.",
      "Bandingkan dua pilihan ini dan beri rekomendasi.",
    ],
    allowDrop: true,
  },
  {
    id: "tanya-dokumen",
    number: "02",
    label: "Tanya Dokumen",
    short: "Baca & ringkas",
    description: "Membaca PDF, Word, dan teks, lalu menjawab berdasarkan isinya.",
    icon: "document",
    placeholder: "Lampirkan dokumen, lalu tanyakan isinya…",
    acceptsFiles: true,
    emptyTitle: "Tanyakan apa saja tentang dokumenmu.",
    examples: [
      "Ringkas dokumen ini dalam lima poin.",
      "Apa kesimpulan dan rekomendasi utamanya?",
      "Temukan angka dan tanggal penting di dokumen ini.",
    ],
    allowDrop: true,
  },
  {
    id: "olah-data",
    number: "03",
    label: "Olah Data",
    short: "Excel, CSV, laporan",
    description: "Membersihkan data, menghitung, membuat tabel, dan menyusun laporan.",
    icon: "spreadsheet",
    placeholder: "Lampirkan Excel/CSV, lalu jelaskan ingin diolah bagaimana…",
    acceptsFiles: true,
    emptyTitle: "Ubah data mentah menjadi jawaban.",
    examples: [
      "Bersihkan data ini dan buat ringkasan per kategori.",
      "Hitung total penjualan per bulan, lalu buat grafiknya.",
      "Buat laporan Excel dengan pivot dan format yang rapi.",
    ],
    allowDrop: true,
  },
  {
    id: "buat-web",
    number: "04",
    label: "Buat Web/Script",
    short: "Halaman & otomasi",
    description: "Membuat halaman web sederhana atau script yang bisa langsung dicoba.",
    icon: "code",
    placeholder: "Ceritakan apa yang ingin dibuat…",
    acceptsFiles: true,
    emptyTitle: "Dari ide menjadi file yang bisa dibuka.",
    examples: [
      "Buat halaman profil sederhana dengan HTML dan CSS.",
      "Buat script Python untuk merapikan nama file.",
      "Buat dashboard satu halaman dari data yang saya lampirkan.",
    ],
    allowDrop: true,
  },
];

export function getMode(id: string | undefined): ModeDefinition {
  return MODES.find((mode) => mode.id === id) ?? MODES[0];
}

export function isNalarAgent(name: string): boolean {
  return MODES.some((mode) => mode.id === name);
}
