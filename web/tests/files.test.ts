import { describe, expect, it } from "vitest";

import {
  MAX_UPLOAD_BYTES,
  encodePathForQuery,
  extensionOf,
  fileKind,
  fileKindLabel,
  isWorkspaceImage,
  sanitizeDownloadName,
  validateUpload,
  workspacePathFromUrl,
} from "@/lib/files";

function fakeFile(name: string, size: number, type = ""): File {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

describe("extensionOf", () => {
  it("mengambil ekstensi huruf kecil tanpa query atau fragmen", () => {
    expect(extensionOf("Laporan.XLSX")).toBe("xlsx");
    expect(extensionOf("foto.jpeg?size=large#top")).toBe("jpeg");
    expect(extensionOf("tanpa-ekstensi")).toBe("");
    expect(extensionOf("arsip.tar.gz")).toBe("gz");
  });
});

describe("fileKind", () => {
  it("mengenali jenis dari ekstensi lebih dulu", () => {
    expect(fileKind("laporan.pdf", "application/octet-stream")).toBe("document");
    expect(fileKind("data.csv")).toBe("spreadsheet");
    expect(fileKind("foto.webp")).toBe("image");
    expect(fileKind("index.tsx")).toBe("code");
    expect(fileKind("catatan.md")).toBe("text");
  });

  it("memakai mime sebagai cadangan", () => {
    expect(fileKind("lampiran.bin", "image/png")).toBe("image");
    expect(fileKind("lampiran.bin", "text/plain")).toBe("text");
    expect(fileKind("lampiran.bin", "application/pdf")).toBe("document");
    expect(fileKind("lampiran.bin", "application/zip")).toBe("other");
  });
});

describe("validateUpload", () => {
  it("menerima berkas wajar", () => {
    expect(validateUpload(fakeFile("laporan.xlsx", 1024))).toBeNull();
    expect(validateUpload(fakeFile("foto.png", MAX_UPLOAD_BYTES))).toBeNull();
  });

  it("menolak berkas kosong, terlalu besar, dan program", () => {
    expect(validateUpload(fakeFile("kosong.txt", 0))).toContain("kosong");
    expect(validateUpload(fakeFile("besar.pdf", MAX_UPLOAD_BYTES + 1))).toContain("20 MB");
    expect(validateUpload(fakeFile("setup.exe", 10))).toContain("tidak diizinkan");
    expect(validateUpload(fakeFile("SKRIP.PS1", 10))).toContain("tidak diizinkan");
    expect(validateUpload(fakeFile("pintasan.lnk", 10))).toContain("tidak diizinkan");
  });
});

describe("label dan util berkas", () => {
  it("memberi label bahasa Indonesia", () => {
    expect(fileKindLabel("document")).toBe("Dokumen");
    expect(fileKindLabel("spreadsheet")).toBe("Data");
    expect(fileKindLabel("image")).toBe("Gambar");
    expect(fileKindLabel("text")).toBe("Teks");
    expect(fileKindLabel("code")).toBe("Kode");
    expect(fileKindLabel("other")).toBe("File");
  });

  it("meng-encode path per segmen", () => {
    expect(encodePathForQuery("uploads/data penjualan #1.csv")).toBe(
      "uploads/data%20penjualan%20%231.csv",
    );
  });

  it("membersihkan nama unduhan berbahaya", () => {
    expect(sanitizeDownloadName('laporan: "akhir"?.xlsx')).toBe("laporan- -akhir--.xlsx");
    expect(sanitizeDownloadName("  ...  ")).toBe("berkas-nalar");
    expect(sanitizeDownloadName("a/b\\c.txt")).toBe("a-b-c.txt");
    expect(sanitizeDownloadName("x".repeat(200))).toHaveLength(120);
  });
});

describe("workspacePathFromUrl", () => {
  it("menerima path relatif di tiga folder kerja", () => {
    expect(workspacePathFromUrl("outputs/laporan.xlsx")).toBe("outputs/laporan.xlsx");
    expect(workspacePathFromUrl("./uploads/data%20penjualan.csv")).toBe(
      "uploads/data penjualan.csv",
    );
    expect(workspacePathFromUrl("/projects/web/index.html")).toBe("projects/web/index.html");
    expect(workspacePathFromUrl("outputs\\grafik.png")).toBe("outputs/grafik.png");
  });

  it("mengambil bagian folder kerja dari tautan file:// absolut", () => {
    expect(
      workspacePathFromUrl("file:///C:/Users/Arifi/Documents/Nalar/outputs/ringkasan%20uji.xlsx"),
    ).toBe("outputs/ringkasan uji.xlsx");
    expect(workspacePathFromUrl("file:///C:/Users/Arifi/Nalar/projects/web-uji/index.html")).toBe(
      "projects/web-uji/index.html",
    );
    expect(workspacePathFromUrl("file:///home/arifi/Nalar/uploads/a.csv")).toBe("uploads/a.csv");
  });

  it("menolak URL eksternal, traversal, dan folder lain", () => {
    expect(workspacePathFromUrl("https://contoh.com/outputs/a.txt")).toBeNull();
    expect(workspacePathFromUrl("data:text/plain;base64,QQ==")).toBeNull();
    expect(workspacePathFromUrl("mailto:a@b.c")).toBeNull();
    expect(workspacePathFromUrl("#bagian")).toBeNull();
    expect(workspacePathFromUrl("")).toBeNull();
    expect(workspacePathFromUrl("../helper.json")).toBeNull();
    expect(workspacePathFromUrl("outputs/../uploads/a.txt")).toBeNull();
    expect(workspacePathFromUrl("outputs/%2e%2e/helper.json")).toBeNull();
    expect(workspacePathFromUrl("file:///C:/Users/Arifi/Nalar/outputs/%2e%2e/helper.json")).toBeNull();
    expect(workspacePathFromUrl("file:///C:/Users/Arifi/.config/opencode/opencode.json")).toBeNull();
    expect(workspacePathFromUrl("config/opencode.json")).toBeNull();
  });

  it("mengenali gambar di folder kerja saja", () => {
    expect(isWorkspaceImage("outputs/grafik.png")).toBe(true);
    expect(isWorkspaceImage("projects/web/logo.svg")).toBe(true);
    expect(isWorkspaceImage("uploads/data.csv")).toBe(false);
    expect(isWorkspaceImage("https://contoh.com/foto.png")).toBe(false);
  });
});
