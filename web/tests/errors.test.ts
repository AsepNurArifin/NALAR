import { describe, expect, it } from "vitest";

import { connectError, describeSessionError, describeStatus } from "@/lib/opencode/errors";
import type { MessageError, SessionStatus } from "@/lib/opencode/types";

describe("connectError", () => {
  const kinds = [
    "helper-offline",
    "helper-unauthorized",
    "helper-cors",
    "opencode-offline",
    "opencode-unauthorized",
    "opencode-cors",
    "no-free-model",
    "invalid-url",
    "unknown",
  ] as const;

  it("menyediakan judul, detail, dan langkah perbaikan untuk semua jenis", () => {
    for (const kind of kinds) {
      const info = connectError(kind);
      expect(info.kind).toBe(kind);
      expect(info.title.length).toBeGreaterThan(3);
      expect(info.detail.length).toBeGreaterThan(10);
      expect(info.steps.length).toBeGreaterThan(0);
    }
  });

  it("memakai detail tambahan bila diberikan", () => {
    expect(connectError("helper-offline", "Detail khusus").detail).toBe("Detail khusus");
  });

  it("mengarahkan masalah CORS ke perintah allow yang benar", () => {
    const info = connectError("helper-cors");
    expect(info.title).toContain("belum diizinkan");
    expect(info.steps.join(" ")).toContain("perintah yang ditampilkan");
    expect(info.steps.join(" ")).toContain("mulai.bat");
  });
});

describe("describeSessionError", () => {
  it("mengembalikan null untuk error kosong atau dibatalkan", () => {
    expect(describeSessionError(undefined)).toBeNull();
    expect(describeSessionError({ name: "MessageAbortedError" })).toBeNull();
  });

  it("memberi pesan bahasa awam untuk error umum", () => {
    expect(describeSessionError({ name: "ProviderAuthError" })).toContain("nalar-helper login");
    expect(describeSessionError({ name: "MessageOutputLengthError" })).toContain("terpotong");
    expect(describeSessionError({ name: "ContextOverflowError" })).toContain("terlalu panjang");
    expect(describeSessionError({ name: "ContentFilterError" })).toContain("ditolak");
  });

  it("menjelaskan APIError berdasarkan status", () => {
    const api = (statusCode?: number, message?: string): MessageError => ({
      name: "APIError",
      data: { statusCode, message },
    });
    expect(describeSessionError(api(429))).toContain("Kuota gratis");
    expect(describeSessionError(api(401))).toContain("nalar-helper login");
    expect(describeSessionError(api(402))).toContain("hanya memakai model gratis");
    expect(describeSessionError(api(500, "Server sibuk"))).toBe("Server sibuk");
  });

  it("menangani UnknownError dan nama lain", () => {
    expect(describeSessionError({ name: "UnknownError", data: { message: "Aneh" } })).toBe("Aneh");
    expect(describeSessionError({ name: "CustomError", data: { message: "Pesan" } })).toBe("Pesan");
    expect(describeSessionError({ name: "CustomError" })).toContain("CustomError");
  });
});

describe("describeStatus", () => {
  it("menjelaskan status sibuk dan mencoba lagi", () => {
    expect(describeStatus(undefined)).toBeNull();
    expect(describeStatus({ type: "idle" })).toBeNull();
    expect(describeStatus({ type: "busy" })).toContain("sedang bekerja");
    const retry: SessionStatus = {
      type: "retry",
      attempt: 2,
      message: "Koneksi terputus",
      next: 0,
    };
    expect(describeStatus(retry)).toBe("Mencoba lagi (3). Koneksi terputus");
  });
});
