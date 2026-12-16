import { fileKindLabel, type FileKind } from "@/lib/files";
import type { PromptInput, UploadedFile } from "@/lib/opencode/types";
import type { SelectedModel } from "@/lib/opencode/models";
import { formatBytes } from "@/lib/format";

export function defaultPromptForFiles(files: UploadedFile[], mode: string): string {
  if (mode === "tanya-dokumen") {
    return files.length === 1
      ? "Tolong baca dokumen ini dan beri ringkasan serta poin pentingnya."
      : "Tolong baca dokumen-dokumen ini, lalu bandingkan dan beri poin pentingnya.";
  }
  if (mode === "olah-data") {
    return "Tolong periksa data ini, bersihkan kalau perlu, dan buat ringkasan awalnya.";
  }
  if (mode === "buat-web") {
    return "Tolong lihat berkas ini sebagai bahan, lalu buat hasilnya di folder projects.";
  }
  return "Tolong lihat berkas yang saya lampirkan.";
}

export function buildFileContext(files: UploadedFile[]): string {
  const lines = files.map((file) => {
    const kind = fileKindLabel(file.kind as FileKind);
    const text = file.textPath
      ? ` Teks hasil ekstraksi ada di ${file.textPath}.`
      : file.extracted
        ? " Teks sudah diekstrak ke berkas pendamping."
        : "";
    return `- ${file.path} — ${kind}, ${formatBytes(file.size)}.${text}`;
  });

  return [
    "[Berkas dari pengguna]",
    ...lines,
    "",
    "Gunakan jalur relatif di atas dari folder kerja. Jangan mengubah berkas asli di folder uploads; salin dulu bila perlu diubah.",
    "Untuk PDF/DOCX, utamakan berkas teks pendamping bila tersedia. Untuk Excel/CSV, gunakan Python yang tersedia.",
  ].join("\n");
}

export function buildPromptInput(
  text: string,
  files: UploadedFile[],
  mode: string,
  model: SelectedModel | null,
  agentName?: string,
): PromptInput {
  const userText = text.trim() || defaultPromptForFiles(files, mode);
  const parts: PromptInput["parts"] = [];

  if (files.length > 0) {
    parts.push({ type: "text", text: buildFileContext(files), synthetic: true });
  }
  parts.push({ type: "text", text: userText });

  return {
    agent: agentName ?? mode,
    model: model ? { providerID: model.providerID, modelID: model.modelID } : undefined,
    parts,
  };
}

export function deriveTitle(text: string, files: UploadedFile[]): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean) return clean.length > 52 ? `${clean.slice(0, 51).trimEnd()}…` : clean;
  if (files.length === 1) return files[0].name;
  if (files.length > 1) return `${files.length} berkas`;
  return "Percakapan baru";
}
