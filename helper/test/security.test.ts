import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  assertRealPathInsideWorkspace,
  blockedExtensionMessage,
  contentDisposition,
  extensionOf,
  fileKind,
  generatePassword,
  isBlockedFilename,
  isOriginAllowed,
  mimeFor,
  normalizeOrigin,
  normalizeWorkspaceRelativePath,
  resolveWorkspaceFile,
  sanitizeFilename,
  uniqueFilename,
  verifyBasicAuth,
} from "../src/security.js";

describe("normalizeOrigin", () => {
  it("menerima HTTPS dan menghapus path", () => {
    expect(normalizeOrigin("https://nalar-anda.vercel.app")).toBe("https://nalar-anda.vercel.app");
    expect(normalizeOrigin("https://nalar-anda.vercel.app/")).toBe("https://nalar-anda.vercel.app");
    expect(normalizeOrigin("https://nalar-anda.vercel.app/chat")).toBe(
      "https://nalar-anda.vercel.app",
    );
    expect(normalizeOrigin("  https://NALAR-Anda.Vercel.App  ")).toBe(
      "https://nalar-anda.vercel.app",
    );
  });

  it("menambahkan https:// untuk domain tanpa skema dan mempertahankan port", () => {
    expect(normalizeOrigin("nalar-anda.vercel.app")).toBe("https://nalar-anda.vercel.app");
    expect(normalizeOrigin("https://example.com:8443/path")).toBe("https://example.com:8443");
  });

  it("mengizinkan http hanya untuk loopback", () => {
    expect(normalizeOrigin("http://localhost:3000")).toBe("http://localhost:3000");
    expect(normalizeOrigin("localhost:3000")).toBe("http://localhost:3000");
    expect(normalizeOrigin("http://127.0.0.1:3000")).toBe("http://127.0.0.1:3000");
    expect(normalizeOrigin("http://[::1]:3000")).toBe("http://[::1]:3000");
    expect(() => normalizeOrigin("http://nalar-anda.vercel.app")).toThrow(/https/i);
    expect(() => normalizeOrigin("http://192.168.1.5:3000")).toThrow(/https/i);
  });

  it("menolak wildcard, null, kredensial, dan alamat tidak valid", () => {
    expect(() => normalizeOrigin("*")).toThrow();
    expect(() => normalizeOrigin("null")).toThrow();
    expect(() => normalizeOrigin("")).toThrow();
    expect(() => normalizeOrigin("https://nalar-anda.vercel.app/chat?x=1")).toThrow(/tanda tanya/i);
    expect(() => normalizeOrigin("https://nalar-anda.vercel.app/#bagian")).toThrow(/pagar/i);
    expect(() => normalizeOrigin("https://user:pass@example.com")).toThrow(/password|nama pengguna/i);
    expect(() => normalizeOrigin("ftp://example.com")).toThrow();
    expect(() => normalizeOrigin("https://")).toThrow();
    expect(() => normalizeOrigin("javascript:alert(1)")).toThrow();
  });
});

describe("isOriginAllowed", () => {
  const allowed = ["https://nalar-anda.vercel.app", "http://localhost:3000"];
  it("mencocokkan origin yang dinormalisasi", () => {
    expect(isOriginAllowed("https://nalar-anda.vercel.app", allowed)).toBe(true);
    expect(isOriginAllowed("http://localhost:3000", allowed)).toBe(true);
  });
  it("menolak origin lain dan header kosong", () => {
    expect(isOriginAllowed("https://nalar-anda.vercel.app.evil.com", allowed)).toBe(false);
    expect(isOriginAllowed("https://evil.example", allowed)).toBe(false);
    expect(isOriginAllowed("http://localhost:3001", allowed)).toBe(false);
    expect(isOriginAllowed(undefined, allowed)).toBe(false);
    expect(isOriginAllowed("null", allowed)).toBe(false);
    expect(isOriginAllowed("https://nalar-anda.vercel.app", [])).toBe(false);
  });
});

describe("verifyBasicAuth", () => {
  const password = "rahasia-uji-123";
  const header = (user: string, pass: string) =>
    `Basic ${Buffer.from(`${user}:${pass}`, "utf8").toString("base64")}`;

  it("menerima username opencode dan password yang benar", () => {
    expect(verifyBasicAuth(header("opencode", password), password)).toBe(true);
    expect(verifyBasicAuth(`basic ${Buffer.from(`opencode:${password}`).toString("base64")}`, password)).toBe(
      true,
    );
  });

  it("menolak password salah, username salah, dan header rusak", () => {
    expect(verifyBasicAuth(header("opencode", "salah"), password)).toBe(false);
    expect(verifyBasicAuth(header("admin", password), password)).toBe(false);
    expect(verifyBasicAuth(header("opencode", `${password}x`), password)).toBe(false);
    expect(verifyBasicAuth(undefined, password)).toBe(false);
    expect(verifyBasicAuth("", password)).toBe(false);
    expect(verifyBasicAuth("Bearer abc", password)).toBe(false);
    expect(verifyBasicAuth("Basic !!!", password)).toBe(false);
    expect(verifyBasicAuth(`Basic ${Buffer.from("opencode").toString("base64")}`, password)).toBe(false);
  });

  it("mendukung password yang mengandung titik dua", () => {
    const pass = "a:b:c";
    expect(verifyBasicAuth(header("opencode", pass), pass)).toBe(true);
  });
});

describe("nama dan jenis berkas", () => {
  it("mengambil ekstensi dengan benar", () => {
    expect(extensionOf("Laporan.XLSX")).toBe("xlsx");
    expect(extensionOf("foto.akhir.jpeg?x=1")).toBe("jpeg");
    expect(extensionOf("C:\\folder\\data.csv")).toBe("csv");
    expect(extensionOf("README")).toBe("");
    expect(extensionOf(".env")).toBe("");
  });

  it("mengelompokkan jenis berkas", () => {
    expect(fileKind("dok.pdf")).toBe("document");
    expect(fileKind("data.XLSX")).toBe("spreadsheet");
    expect(fileKind("foto.png")).toBe("image");
    expect(fileKind("catatan.md")).toBe("text");
    expect(fileKind("app.py")).toBe("code");
    expect(fileKind("tak-dikenal.bin")).toBe("other");
    expect(fileKind("foto", "image/jpeg")).toBe("image");
    expect(fileKind("tanpa-ekstensi", "text/plain")).toBe("text");
  });

  it("mengembalikan MIME berdasarkan ekstensi", () => {
    expect(mimeFor("a.pdf")).toBe("application/pdf");
    expect(mimeFor("a.xlsx")).toBe("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    expect(mimeFor("a.csv", "text/plain")).toBe("text/plain");
    expect(mimeFor("a.csv", "application/octet-stream")).toBe("text/csv");
    expect(mimeFor("a.bin")).toBe("application/octet-stream");
  });

  it("memblokir ekstensi program", () => {
    for (const name of ["virus.exe", "run.BAT", "script.ps1", "x.msi", "a.dll", "shortcut.lnk"]) {
      expect(isBlockedFilename(name)).toBe(true);
    }
    for (const name of ["laporan.pdf", "data.xlsx", "foto.png", "index.js", "catatan.txt"]) {
      expect(isBlockedFilename(name)).toBe(false);
    }
    expect(blockedExtensionMessage("virus.exe")).toMatch(/\.exe.*tidak diizinkan/i);
  });

  it("membersihkan nama berkas berbahaya", () => {
    expect(sanitizeFilename("../../evil.txt")).toBe("evil.txt");
    expect(sanitizeFilename("C:\\Users\\x\\laporan.xlsx")).toBe("laporan.xlsx");
    expect(sanitizeFilename("bad<>:\"|?*name.txt")).toBe("bad-------name.txt");
    expect(sanitizeFilename("   ...   ")).toBe("berkas");
    expect(sanitizeFilename("CON.txt")).toBe("CON_.txt");
    expect(sanitizeFilename("nul")).toBe("nul_");
    expect(sanitizeFilename("")).toBe("berkas");
    expect(sanitizeFilename("a\u0000b\nc.txt")).toBe("abc.txt");
    expect(sanitizeFilename("x".repeat(200) + ".pdf").length).toBeLessThanOrEqual(100);
  });

  it("membuat nama unik saat bentrok", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nalar-names-"));
    try {
      expect(uniqueFilename(dir, "laporan.xlsx")).toBe("laporan.xlsx");
      fs.writeFileSync(path.join(dir, "laporan.xlsx"), "a");
      expect(uniqueFilename(dir, "laporan.xlsx")).toBe("laporan-2.xlsx");
      fs.writeFileSync(path.join(dir, "laporan-2.xlsx"), "b");
      expect(uniqueFilename(dir, "laporan.xlsx")).toBe("laporan-3.xlsx");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("path folder kerja", () => {
  const workspace = path.resolve(os.tmpdir(), "nalar-ws-uji");

  it("menerima path relatif yang sah", () => {
    expect(normalizeWorkspaceRelativePath("outputs/laporan.xlsx")).toBe("outputs/laporan.xlsx");
    expect(normalizeWorkspaceRelativePath("outputs\\sub\\grafik.png")).toBe("outputs/sub/grafik.png");
    expect(normalizeWorkspaceRelativePath("./projects/web/index.html")).toBe("projects/web/index.html");
    expect(normalizeWorkspaceRelativePath("uploads//data.csv")).toBe("uploads/data.csv");
    expect(normalizeWorkspaceRelativePath("  outputs/laporan.xlsx  ")).toBe("outputs/laporan.xlsx");
  });

  it("menolak traversal, path absolut, tersembunyi, dan folder lain", () => {
    const bad = [
      "",
      ".",
      "..",
      "../secret.txt",
      "outputs/../../secret.txt",
      "outputs/../uploads/a.txt",
      "outputs/./a.txt",
      "outputs/",
      "/etc/passwd",
      "C:\\Windows\\win.ini",
      "C:/Windows/win.ini",
      "~/secret.txt",
      "uploads/.nalar/a.txt",
      "outputs/.hidden.txt",
      "PANDUAN.txt",
      "lain/file.txt",
      "outputs/a:b.txt",
      "outputs/file.txt\u0000.png",
      "outputs/.. /secret.txt",
      "outputs/name./x.txt",
    ];
    for (const candidate of bad) {
      expect(() => normalizeWorkspaceRelativePath(candidate), candidate).toThrow();
    }
  });

  it("resolveWorkspaceFile mengembalikan path absolut di dalam folder kerja", () => {
    const r = resolveWorkspaceFile(workspace, "outputs/sub/a.xlsx");
    expect(r.relative).toBe("outputs/sub/a.xlsx");
    expect(r.absolute).toBe(path.join(workspace, "outputs", "sub", "a.xlsx"));
    expect(() => resolveWorkspaceFile(workspace, "../a.txt")).toThrow();
  });

  it("assertRealPathInsideWorkspace menolak symlink keluar folder", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "nalar-real-"));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "nalar-outside-"));
    try {
      fs.mkdirSync(path.join(root, "outputs"), { recursive: true });
      const insideFile = path.join(root, "outputs", "ok.txt");
      fs.writeFileSync(insideFile, "ok");
      expect(assertRealPathInsideWorkspace(root, insideFile)).toBe(fs.realpathSync(insideFile));

      const secret = path.join(outside, "rahasia.txt");
      fs.writeFileSync(secret, "rahasia");
      const link = path.join(root, "outputs", "tautan.txt");
      try {
        fs.symlinkSync(secret, link);
      } catch {
        return; // Windows tanpa izin symlink: lewati bagian ini
      }
      expect(() => assertRealPathInsideWorkspace(root, link)).toThrow(/keluar/i);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});

describe("utilitas lain", () => {
  it("generatePassword membuat password acak yang kuat", () => {
    const a = generatePassword();
    const b = generatePassword();
    expect(a).toHaveLength(20);
    expect(a).toMatch(/^[A-Za-z2-9]+$/);
    expect(a).not.toBe(b);
    expect(a).not.toMatch(/[0O1lI]/);
  });

  it("contentDisposition mengimbangi nama non-ASCII", () => {
    const header = contentDisposition("laporan keuangan ✓.xlsx");
    expect(header).toMatch(/^attachment; filename="laporan keuangan _.xlsx"; filename\*=UTF-8''/);
    expect(header).toContain(encodeURIComponent("laporan keuangan ✓.xlsx"));
  });
});
