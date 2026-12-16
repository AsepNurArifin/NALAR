import { describe, expect, it } from "vitest";

import {
  buildFileContext,
  buildPromptInput,
  defaultPromptForFiles,
  deriveTitle,
} from "@/lib/prompt";
import type { UploadedFile } from "@/lib/opencode/types";

function uploaded(overrides: Partial<UploadedFile> = {}): UploadedFile {
  return {
    name: "penjualan.csv",
    path: "uploads/penjualan.csv",
    size: 2048,
    mime: "text/csv",
    kind: "spreadsheet",
    extracted: true,
    textPath: "uploads/.nalar/penjualan.csv.txt",
    ...overrides,
  };
}

describe("defaultPromptForFiles", () => {
  it("memilih kalimat bawaan sesuai mode", () => {
    expect(defaultPromptForFiles([uploaded()], "tanya-dokumen")).toContain("ringkasan");
    expect(defaultPromptForFiles([uploaded(), uploaded()], "tanya-dokumen")).toContain(
      "bandingkan",
    );
    expect(defaultPromptForFiles([uploaded()], "olah-data")).toContain("ringkasan");
    expect(defaultPromptForFiles([uploaded()], "buat-web")).toContain("projects");
    expect(defaultPromptForFiles([uploaded()], "chat-umum")).toContain("lampirkan");
  });
});

describe("buildFileContext", () => {
  it("menyebut path, jenis, ukuran, dan teks pendamping", () => {
    const context = buildFileContext([
      uploaded(),
      uploaded({
        name: "dokumen.pdf",
        path: "uploads/dokumen.pdf",
        size: 1_572_864,
        kind: "document",
        textPath: undefined,
        extracted: false,
      }),
    ]);
    expect(context).toContain("[Berkas dari pengguna]");
    expect(context).toContain("- uploads/penjualan.csv — Data, 2.0 KB.");
    expect(context).toContain("uploads/.nalar/penjualan.csv.txt");
    expect(context).toContain("- uploads/dokumen.pdf — Dokumen, 1.5 MB.");
    expect(context).toContain("Jangan mengubah berkas asli di folder uploads");
    expect(context).toContain("Python yang tersedia");
  });
});

describe("buildPromptInput", () => {
  const model = { providerID: "opencode", modelID: "deepseek-v4.1-flash-free", name: "Flash" };

  it("menyisipkan konteks berkas sebagai part synthetic di depan", () => {
    const input = buildPromptInput("Hitung totalnya", [uploaded()], "olah-data", model);
    expect(input.agent).toBe("olah-data");
    expect(input.model).toEqual({
      providerID: "opencode",
      modelID: "deepseek-v4.1-flash-free",
    });
    expect(input.parts).toHaveLength(2);
    expect(input.parts[0]).toMatchObject({ type: "text", synthetic: true });
    expect(input.parts[0].type === "text" && input.parts[0].text).toContain(
      "uploads/penjualan.csv",
    );
    expect(input.parts[1]).toEqual({ type: "text", text: "Hitung totalnya" });
  });

  it("memakai prompt bawaan jika teks kosong dan tetap mengirim teks pengguna", () => {
    const input = buildPromptInput("   ", [uploaded()], "tanya-dokumen", model);
    const last = input.parts.at(-1);
    expect(last?.type === "text" && last.text).toBe(defaultPromptForFiles([uploaded()], "tanya-dokumen"));
  });

  it("tidak mengirim model null dan menghormati agent khusus", () => {
    const input = buildPromptInput("Halo", [], "chat-umum", null, "chat-umum");
    expect(input.agent).toBe("chat-umum");
    expect(input.model).toBeUndefined();
    expect(input.parts).toEqual([{ type: "text", text: "Halo" }]);
  });
});

describe("deriveTitle", () => {
  it("meringkas teks pengguna", () => {
    expect(deriveTitle("  Halo   dunia  ", [])).toBe("Halo dunia");
    const long = deriveTitle("a".repeat(80), []);
    expect(long).toHaveLength(52);
    expect(long.endsWith("…")).toBe(true);
  });

  it("memakai nama berkas bila teks kosong", () => {
    expect(deriveTitle("", [uploaded()])).toBe("penjualan.csv");
    expect(deriveTitle("", [uploaded(), uploaded()])).toBe("2 berkas");
    expect(deriveTitle("", [])).toBe("Percakapan baru");
  });
});
