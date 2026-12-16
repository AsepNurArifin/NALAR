import type { PermissionRequest, ToolPart } from "@/lib/opencode/types";

export interface PermissionCopy {
  title: string;
  description: string;
  subjectLabel: string;
  subjects: string[];
  risk: "low" | "medium" | "high";
  allowOnce: string;
  allowAlways: string;
  reject: string;
}

const PERMISSION_LABELS: Record<string, string> = {
  bash: "menjalankan perintah di laptopmu",
  edit: "mengubah file di folder kerja",
  write: "menulis file baru",
  read: "membaca file",
  glob: "mencari file",
  grep: "mencari isi file",
  list: "melihat daftar file",
  webfetch: "membuka situs web",
  websearch: "mencari di web",
  task: "menjalankan subagen",
  external_directory: "membuka folder di luar folder kerja",
  lsp: "menggunakan alat bahasa",
  skill: "menjalankan skill",
};

export function describePermission(request: PermissionRequest): PermissionCopy {
  const type = request.permission;
  const subjects = request.patterns.length > 0 ? request.patterns : ["(tanpa detail)"];
  const always = request.always.length > 0;

  if (type === "bash") {
    return {
      title: "Nalar ingin menjalankan perintah",
      description:
        "Perintah akan berjalan di laptopmu dengan izin akunmu. Periksa isinya dulu; jangan setujui perintah yang tidak kamu pahami.",
      subjectLabel: "Perintah",
      subjects,
      risk: "high",
      allowOnce: "Izinkan sekali",
      allowAlways: always ? "Selalu izinkan perintah ini" : "",
      reject: "Tolak",
    };
  }

  if (type === "edit" || type === "write") {
    return {
      title: "Nalar ingin mengubah file",
      description:
        "Perubahan hanya boleh terjadi di folder kerja Nalar. Kamu bisa memeriksa hasilnya setelah selesai.",
      subjectLabel: "File",
      subjects,
      risk: "medium",
      allowOnce: "Izinkan sekali",
      allowAlways: always ? "Selalu izinkan file ini" : "",
      reject: "Tolak",
    };
  }

  if (type === "external_directory") {
    return {
      title: "Nalar ingin keluar dari folder kerja",
      description:
        "Ini memungkinkan Nalar membaca atau mengubah file di luar folder Nalar. Sebaiknya tolak kecuali kamu benar-benar membutuhkannya.",
      subjectLabel: "Folder",
      subjects,
      risk: "high",
      allowOnce: "Tetap izinkan sekali",
      allowAlways: always ? "Selalu izinkan folder ini" : "",
      reject: "Tolak",
    };
  }

  if (type === "webfetch" || type === "websearch") {
    return {
      title: "Nalar ingin membuka internet",
      description:
        "Nalar akan mengambil informasi dari alamat di bawah. Alamat tujuan akan terlihat oleh penyedia jaringanmu.",
      subjectLabel: "Alamat",
      subjects,
      risk: "medium",
      allowOnce: "Izinkan sekali",
      allowAlways: always ? "Selalu izinkan situs ini" : "",
      reject: "Tolak",
    };
  }

  if (type === "read" || type === "glob" || type === "grep" || type === "list") {
    return {
      title: "Nalar ingin membaca file",
      description: "Nalar hanya akan membaca, tidak mengubah apa pun.",
      subjectLabel: "File",
      subjects,
      risk: "low",
      allowOnce: "Izinkan sekali",
      allowAlways: always ? "Selalu izinkan" : "",
      reject: "Tolak",
    };
  }

  const label = PERMISSION_LABELS[type] ?? `melakukan tindakan “${type}”`;
  return {
    title: `Nalar ingin ${label}`,
    description: "Periksa detail di bawah sebelum memberi izin.",
    subjectLabel: "Detail",
    subjects,
    risk: "medium",
    allowOnce: "Izinkan sekali",
    allowAlways: always ? "Selalu izinkan" : "",
    reject: "Tolak",
  };
}

export interface ToolCopy {
  label: string;
  icon:
    | "terminal"
    | "file-pen"
    | "file-plus"
    | "file-text"
    | "folder"
    | "search"
    | "globe"
    | "bot"
    | "checklist"
    | "wrench";
}

const TOOL_COPY: Record<string, ToolCopy> = {
  bash: { label: "Menjalankan perintah", icon: "terminal" },
  edit: { label: "Mengubah file", icon: "file-pen" },
  write: { label: "Menulis file", icon: "file-plus" },
  read: { label: "Membaca file", icon: "file-text" },
  glob: { label: "Mencari file", icon: "folder" },
  grep: { label: "Mencari isi file", icon: "search" },
  list: { label: "Melihat folder", icon: "folder" },
  webfetch: { label: "Membuka situs", icon: "globe" },
  websearch: { label: "Mencari di web", icon: "globe" },
  task: { label: "Menjalankan subagen", icon: "bot" },
  todowrite: { label: "Menyusun rencana", icon: "checklist" },
  question: { label: "Menanyakan sesuatu", icon: "wrench" },
};

export function describeTool(tool: string): ToolCopy {
  return TOOL_COPY[tool] ?? { label: `Menjalankan ${tool}`, icon: "wrench" };
}

export function toolSubject(part: ToolPart): string | null {
  const input = part.state.input ?? {};
  const candidates = [
    input.command,
    input.filePath,
    input.path,
    input.pattern,
    input.url,
    input.description,
    input.query,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  return null;
}
