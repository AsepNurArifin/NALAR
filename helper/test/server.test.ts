import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HELPER_SERVICE_ID, HELPER_VERSION, MAX_UPLOAD_BYTES } from "../src/constants.js";
import type { HelperConfig } from "../src/config.js";
import { silentLogger } from "../src/logger.js";
import { ensureDataDirs, ensureWorkspaceDirs, resolvePaths, type NalarPaths } from "../src/paths.js";
import { createHelperApp, type HelperRuntime } from "../src/server.js";

const PASSWORD = "password-uji-1234567890";
const ALLOWED = "https://nalar-anda.vercel.app";
const EVIL = "https://situs-jahat.example";

const authHeader = (password = PASSWORD) =>
  `Basic ${Buffer.from(`opencode:${password}`, "utf8").toString("base64")}`;

const tempDirs: string[] = [];
const apps: FastifyInstance[] = [];

interface Harness {
  app: FastifyInstance;
  paths: NalarPaths;
  runtime: HelperRuntime;
  config: HelperConfig;
}

async function createHarness(overrides: Partial<HelperRuntime> = {}): Promise<Harness> {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nalar-server-"));
  tempDirs.push(root);
  const paths = resolvePaths({
    ...process.env,
    NALAR_HOME: path.join(root, "data"),
    NALAR_WORKSPACE: path.join(root, "Nalar"),
  });
  ensureDataDirs(paths);
  ensureWorkspaceDirs(paths);
  const config: HelperConfig = {
    version: 1,
    password: PASSWORD,
    allowedOrigins: [ALLOWED],
    webUrl: ALLOWED,
    createdAt: new Date().toISOString(),
  };
  const runtime: HelperRuntime = {
    paths,
    config,
    version: HELPER_VERSION,
    startedAt: new Date().toISOString(),
    opencode: {
      url: "http://127.0.0.1:51234",
      running: true,
      version: "1.19.6",
    },
    python: { available: false, version: null },
    model: { providerID: "opencode", modelID: "deepseek-v4.1-flash-free", name: "DeepSeek V4.1 Flash" },
    log: silentLogger,
    ...overrides,
  };
  const app = await createHelperApp(runtime);
  apps.push(app);
  return { app, paths, runtime, config };
}

function multipart(options: {
  content: string | Buffer;
  filename?: string;
  fieldName?: string;
  contentType?: string;
}): { payload: Buffer; headers: Record<string, string> } {
  const boundary = `----NalarTest${Math.random().toString(16).slice(2)}`;
  const field = options.fieldName ?? "file";
  const filename = options.filename ?? "berkas.txt";
  const contentType = options.contentType ?? "text/plain";
  const head = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="${field}"; filename="${filename}"\r\n` +
      `Content-Type: ${contentType}\r\n\r\n`,
    "utf8",
  );
  const body = Buffer.isBuffer(options.content) ? options.content : Buffer.from(options.content, "utf8");
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, "utf8");
  return {
    payload: Buffer.concat([head, body, tail]),
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
  };
}

async function upload(
  harness: Harness,
  options: Parameters<typeof multipart>[0],
  extraHeaders: Record<string, string> = {},
) {
  const { payload, headers } = multipart(options);
  return harness.app.inject({
    method: "POST",
    url: "/upload",
    payload,
    headers: {
      authorization: authHeader(),
      origin: ALLOWED,
      ...headers,
      ...extraHeaders,
    },
  });
}

afterEach(async () => {
  while (apps.length > 0) {
    const app = apps.pop();
    try {
      await app?.close();
    } catch {
      // abaikan
    }
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // abaikan (Windows kadang menahan handle sebentar)
      }
    }
  }
});

/* ------------------------------------------------------------------ */
/* /health, CORS, autentikasi                                          */
/* ------------------------------------------------------------------ */

describe("/health", () => {
  it("publik tanpa password dan mengizinkan origin apa pun", async () => {
    const { app } = await createHarness();
    const res = await app.inject({ method: "GET", url: "/health", headers: { origin: EVIL } });
    expect(res.statusCode).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe("*");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.json()).toEqual({ ok: true, service: HELPER_SERVICE_ID, version: HELPER_VERSION });
  });

  it("preflight /health dijawab 204", async () => {
    const { app } = await createHarness();
    const res = await app.inject({ method: "OPTIONS", url: "/health", headers: { origin: EVIL } });
    expect(res.statusCode).toBe(204);
    expect(res.headers["access-control-allow-origin"]).toBe("*");
  });
});

describe("autentikasi Basic", () => {
  it("menolak permintaan tanpa password dengan 401 dan WWW-Authenticate", async () => {
    const { app } = await createHarness();
    const res = await app.inject({ method: "GET", url: "/status" });
    expect(res.statusCode).toBe(401);
    expect(String(res.headers["www-authenticate"])).toMatch(/^Basic realm="Nalar Helper"/);
    expect(res.json().error).toMatch(/password/i);
  });

  it("menolak password yang salah, termasuk di /upload, /files, /download", async () => {
    const { app } = await createHarness();
    for (const url of ["/status", "/files", "/download?path=outputs/a.txt"]) {
      const res = await app.inject({
        method: "GET",
        url,
        headers: { authorization: authHeader("password-salah") },
      });
      expect(res.statusCode, url).toBe(401);
    }
    const res = await app.inject({
      method: "POST",
      url: "/upload",
      headers: { authorization: authHeader("password-salah") },
      payload: multipart({ content: "x" }).payload,
    });
    expect(res.statusCode).toBe(401);
  });

  it("menerima password benar dengan atau tanpa Origin (CLI)", async () => {
    const { app } = await createHarness();
    const res = await app.inject({
      method: "GET",
      url: "/status",
      headers: { authorization: authHeader() },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });
});

describe("CORS allowlist", () => {
  it("memberi header CORS untuk origin yang diizinkan", async () => {
    const { app } = await createHarness();
    const res = await app.inject({
      method: "GET",
      url: "/status",
      headers: { authorization: authHeader(), origin: ALLOWED },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers["access-control-allow-origin"]).toBe(ALLOWED);
    expect(res.headers["vary"]).toContain("Origin");
    expect(String(res.headers["access-control-allow-headers"])).toContain("Authorization");
    expect(String(res.headers["access-control-expose-headers"])).toContain("Content-Disposition");
  });

  it("menolak origin lain dengan 403 tanpa Access-Control-Allow-Origin", async () => {
    const { app } = await createHarness();
    for (const headers of [{ origin: EVIL, authorization: authHeader() }, { origin: EVIL }]) {
      const res = await app.inject({ method: "GET", url: "/status", headers });
      expect(res.statusCode).toBe(403);
      expect(res.headers["access-control-allow-origin"]).toBeUndefined();
      expect(res.json().error).toContain("nalar-helper allow https://situs-jahat.example");
    }
  });

  it("menjawab preflight OPTIONS yang diizinkan tanpa password", async () => {
    const { app } = await createHarness();
    const res = await app.inject({
      method: "OPTIONS",
      url: "/upload",
      headers: {
        origin: ALLOWED,
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization,content-type",
      },
    });
    expect(res.statusCode).toBe(204);
    expect(res.headers["access-control-allow-origin"]).toBe(ALLOWED);
    expect(String(res.headers["access-control-allow-methods"])).toContain("POST");
    expect(String(res.headers["access-control-allow-headers"])).toContain("Authorization");
    expect(res.headers["access-control-allow-headers"]).toContain("Content-Type");
    expect(res.headers["access-control-max-age"]).toBe("86400");
  });

  it("menolak preflight dari origin lain", async () => {
    const { app } = await createHarness();
    const res = await app.inject({
      method: "OPTIONS",
      url: "/upload",
      headers: { origin: EVIL, "access-control-request-method": "POST" },
    });
    expect(res.statusCode).toBe(403);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("respons 401 untuk origin yang diizinkan tetap membawa header CORS", async () => {
    const { app } = await createHarness();
    const res = await app.inject({ method: "GET", url: "/status", headers: { origin: ALLOWED } });
    expect(res.statusCode).toBe(401);
    expect(res.headers["access-control-allow-origin"]).toBe(ALLOWED);
  });

  it("menolak origin tidak valid (null) dan tidak membocorkan ACAO", async () => {
    const { app } = await createHarness();
    const res = await app.inject({
      method: "GET",
      url: "/status",
      headers: { origin: "null", authorization: authHeader() },
    });
    expect(res.statusCode).toBe(403);
    expect(res.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("404 untuk endpoint tak dikenal tetap butuh password", async () => {
    const { app } = await createHarness();
    const unauthorized = await app.inject({ method: "GET", url: "/tidak-ada" });
    expect(unauthorized.statusCode).toBe(401);
    const res = await app.inject({
      method: "GET",
      url: "/tidak-ada",
      headers: { authorization: authHeader() },
    });
    expect(res.statusCode).toBe(404);
    expect(res.json().error).toMatch(/tidak ditemukan/i);
  });
});

/* ------------------------------------------------------------------ */
/* /status                                                             */
/* ------------------------------------------------------------------ */

describe("GET /status", () => {
  it("mengembalikan bentuk HelperStatus yang dipakai web", async () => {
    const healthCheck = vi.fn(async () => ({ running: true, version: "1.19.6" }));
    const { app, paths } = await createHarness({
      opencode: {
        url: "http://127.0.0.1:51234",
        running: false,
        version: null,
        healthCheck,
      },
    });
    const res = await app.inject({
      method: "GET",
      url: "/status",
      headers: { authorization: authHeader(), origin: ALLOWED },
    });
    expect(res.statusCode).toBe(200);
    expect(healthCheck).toHaveBeenCalledTimes(1);
    const body = res.json();
    expect(body).toMatchObject({
      ok: true,
      service: "web-opencode-helper",
      version: HELPER_VERSION,
      opencode: { url: "http://127.0.0.1:51234", running: true, version: "1.19.6" },
      workspace: paths.workspaceDir,
      workspaceName: "Nalar",
      python: { available: false, version: null },
      model: {
        providerID: "opencode",
        modelID: "deepseek-v4.1-flash-free",
        name: "DeepSeek V4.1 Flash",
      },
      limits: { maxUploadBytes: MAX_UPLOAD_BYTES, maxFilesPerMessage: 5 },
      allowedOrigins: [ALLOWED],
    });
    expect(typeof body.startedAt).toBe("string");
    expect(Number.isNaN(Date.parse(body.startedAt))).toBe(false);
  });

  it("tetap membalas 200 saat pemeriksaan OpenCode gagal", async () => {
    const { app } = await createHarness({
      opencode: {
        url: "http://127.0.0.1:51234",
        running: true,
        version: "1.19.6",
        healthCheck: async () => {
          throw new Error("tidak bisa dihubungi");
        },
      },
    });
    const res = await app.inject({
      method: "GET",
      url: "/status",
      headers: { authorization: authHeader() },
    });
    expect(res.statusCode).toBe(200);
  });
});

/* ------------------------------------------------------------------ */
/* /upload                                                             */
/* ------------------------------------------------------------------ */

describe("POST /upload", () => {
  it("menyimpan berkas teks ke uploads/ dan mengembalikan UploadedFile", async () => {
    const harness = await createHarness();
    const res = await upload(harness, { content: "halo nalar", filename: "catatan.txt" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      name: "catatan.txt",
      path: "uploads/catatan.txt",
      size: 10,
      mime: "text/plain",
      kind: "text",
    });
    expect(
      fs.readFileSync(path.join(harness.paths.workspaceDir, "uploads", "catatan.txt"), "utf8"),
    ).toBe("halo nalar");
    // tidak meninggalkan berkas sementara
    const leftovers = fs
      .readdirSync(path.join(harness.paths.workspaceDir, "uploads"))
      .filter((name) => name.endsWith(".tmp"));
    expect(leftovers).toEqual([]);
  });

  it("mempertahankan nama unik saat nama sama diunggah lagi", async () => {
    const harness = await createHarness();
    const first = await upload(harness, { content: "satu", filename: "data.csv", contentType: "text/csv" });
    const second = await upload(harness, { content: "dua", filename: "data.csv", contentType: "text/csv" });
    expect(first.json().path).toBe("uploads/data.csv");
    expect(second.json().path).toBe("uploads/data-2.csv");
    expect(second.json().kind).toBe("spreadsheet");
    expect(fs.readFileSync(path.join(harness.paths.workspaceDir, "uploads", "data-2.csv"), "utf8")).toBe(
      "dua",
    );
  });

  it("membersihkan nama file yang mencoba keluar folder uploads", async () => {
    const harness = await createHarness();
    const res = await upload(harness, { content: "jahat", filename: "../../evil.txt" });
    expect(res.statusCode).toBe(200);
    expect(res.json().path).toBe("uploads/evil.txt");
    expect(fs.existsSync(path.join(harness.paths.workspaceDir, "uploads", "evil.txt"))).toBe(true);
    expect(fs.existsSync(path.join(harness.paths.workspaceDir, "evil.txt"))).toBe(false);
    expect(fs.existsSync(path.join(harness.paths.dataDir, "evil.txt"))).toBe(false);
  });

  it("menolak ekstensi program yang bisa dijalankan", async () => {
    const harness = await createHarness();
    for (const filename of ["virus.exe", "skrip.bat", "jalankan.ps1", "pasang.msi"]) {
      const res = await upload(harness, { content: "MZ", filename });
      expect(res.statusCode, filename).toBe(400);
      expect(res.json().error).toMatch(/tidak diizinkan/i);
    }
    const files = fs.readdirSync(path.join(harness.paths.workspaceDir, "uploads"));
    expect(files.filter((name) => !name.startsWith("."))).toEqual([]);
  });

  it("menerima file biner kecil apa adanya", async () => {
    const harness = await createHarness();
    const bytes = Buffer.from([0, 1, 2, 3, 250, 251, 252, 253, 254, 255]);
    const res = await upload(harness, { content: bytes, filename: "foto.png", contentType: "image/png" });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({ name: "foto.png", path: "uploads/foto.png", size: 10, kind: "image", mime: "image/png" });
    const saved = fs.readFileSync(path.join(harness.paths.workspaceDir, "uploads", "foto.png"));
    expect(saved.equals(bytes)).toBe(true);
  });

  it("menolak berkas kosong", async () => {
    const harness = await createHarness();
    const res = await upload(harness, { content: "", filename: "kosong.txt" });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/kosong/i);
  });

  it("menolak berkas lebih dari 20 MB dengan 413", async () => {
    const harness = await createHarness();
    const res = await upload(harness, {
      content: Buffer.alloc(MAX_UPLOAD_BYTES + 16, 0x61),
      filename: "besar.txt",
    });
    expect(res.statusCode).toBe(413);
    expect(res.json().error).toMatch(/20 MB/);
    const files = fs.readdirSync(path.join(harness.paths.workspaceDir, "uploads"));
    expect(files.filter((name) => !name.startsWith("."))).toEqual([]);
  });

  it("menolak field upload yang bukan “file”", async () => {
    const harness = await createHarness();
    const res = await upload(harness, { content: "x", filename: "a.txt", fieldName: "berkas" });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/field.*file/i);
  });

  it("menolak permintaan yang bukan multipart", async () => {
    const harness = await createHarness();
    const res = await harness.app.inject({
      method: "POST",
      url: "/upload",
      headers: { authorization: authHeader(), "content-type": "application/json" },
      payload: JSON.stringify({ file: "x" }),
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/multipart\/form-data/);
  });

  it("memberi peringatan jujur saat Python portabel belum terpasang untuk PDF", async () => {
    const harness = await createHarness();
    const res = await upload(harness, {
      content: "%PDF-1.4 palsu",
      filename: "laporan.pdf",
      contentType: "application/pdf",
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({ path: "uploads/laporan.pdf", kind: "document", extracted: false });
    expect(body.warning).toMatch(/Python portabel belum terpasang/);
    expect(body.textPath).toBeUndefined();
    expect(fs.existsSync(path.join(harness.paths.workspaceDir, "uploads", ".nalar"))).toBe(false);
  });

  it("memberi peringatan untuk format Office lama", async () => {
    const harness = await createHarness();
    const res = await upload(harness, {
      content: "dokumen lama",
      filename: "lama.doc",
      contentType: "application/msword",
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().extracted).toBe(false);
    expect(res.json().warning).toMatch(/\.docx/i);
  });

  it("mengembalikan 401 tanpa menyimpan berkas saat password salah", async () => {
    const harness = await createHarness();
    const res = await upload(
      harness,
      { content: "rahasia", filename: "a.txt" },
      { authorization: authHeader("salah") },
    );
    expect(res.statusCode).toBe(401);
    expect(fs.existsSync(path.join(harness.paths.workspaceDir, "uploads", "a.txt"))).toBe(false);
  });
});

/* ------------------------------------------------------------------ */
/* /files                                                              */
/* ------------------------------------------------------------------ */

describe("GET /files", () => {
  function seed(paths: NalarPaths) {
    const ws = paths.workspaceDir;
    const write = (rel: string, content: string, mtime?: Date) => {
      const file = path.join(ws, ...rel.split("/"));
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, content);
      if (mtime) fs.utimesSync(file, mtime, mtime);
    };
    write("PANDUAN.txt", "panduan", new Date("2026-12-16T07:00:00Z"));
    write("outputs/laporan.xlsx", "xlsx", new Date("2026-12-16T10:00:00Z"));
    write("outputs/sub/grafik.png", "png", new Date("2026-12-16T11:00:00Z"));
    write("projects/web/index.html", "<html>", new Date("2026-12-16T09:00:00Z"));
    write("projects/web/node_modules/pkg/index.js", "x", new Date("2026-12-16T12:00:00Z"));
    write("uploads/catatan.txt", "halo", new Date("2026-12-16T08:00:00Z"));
    write("uploads/.nalar/catatan.txt.txt", "teks", new Date("2026-12-16T13:00:00Z"));
    write("outputs/.hidden.txt", "tersembunyi", new Date("2026-12-16T14:00:00Z"));
    write("outputs/~$sementara.xlsx", "kunci", new Date("2026-12-16T15:00:00Z"));
    write("outputs/kosong.txt", "", new Date("2026-12-16T06:00:00Z"));
  }

  it("mendaftar berkas folder kerja, mengabaikan tersembunyi dan node_modules", async () => {
    const harness = await createHarness();
    seed(harness.paths);
    const res = await harness.app.inject({
      method: "GET",
      url: "/files",
      headers: { authorization: authHeader(), origin: ALLOWED },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.truncated).toBe(false);
    const paths = body.files.map((file: { path: string }) => file.path);
    expect(paths).toEqual([
      "outputs/sub/grafik.png",
      "outputs/laporan.xlsx",
      "projects/web/index.html",
      "uploads/catatan.txt",
      "PANDUAN.txt",
      "outputs/kosong.txt",
    ]);
    const first = body.files[0];
    expect(first).toMatchObject({
      name: "grafik.png",
      dir: "outputs",
      kind: "image",
      size: 3,
    });
    expect(first.mtime).toBe(Date.parse("2026-12-16T11:00:00Z"));
    const root = body.files.find((file: { path: string }) => file.path === "PANDUAN.txt");
    expect(root.dir).toBe("root");
    expect(body.files.some((file: { path: string }) => file.path.includes("node_modules"))).toBe(false);
    expect(body.files.some((file: { path: string }) => file.path.includes(".nalar"))).toBe(false);
  });

  it("mendukung since, limit, dan truncated", async () => {
    const harness = await createHarness();
    seed(harness.paths);
    const since = Date.parse("2026-12-16T09:30:00Z");
    const filtered = await harness.app.inject({
      method: "GET",
      url: `/files?since=${since}&limit=50`,
      headers: { authorization: authHeader() },
    });
    expect(filtered.statusCode).toBe(200);
    const filteredPaths = filtered.json().files.map((file: { path: string }) => file.path);
    expect(filteredPaths).toEqual([
      "outputs/sub/grafik.png",
      "outputs/laporan.xlsx",
    ]);

    const limited = await harness.app.inject({
      method: "GET",
      url: "/files?limit=2",
      headers: { authorization: authHeader() },
    });
    expect(limited.json().files).toHaveLength(2);
    expect(limited.json().truncated).toBe(true);

    const huge = await harness.app.inject({
      method: "GET",
      url: "/files?limit=9999",
      headers: { authorization: authHeader() },
    });
    expect(huge.json().files).toHaveLength(6);
    expect(huge.json().truncated).toBe(false);
  });

  it("menolak parameter since/limit yang tidak valid", async () => {
    const harness = await createHarness();
    for (const url of ["/files?since=abc", "/files?since=-5", "/files?limit=0", "/files?limit=abc"]) {
      const res = await harness.app.inject({
        method: "GET",
        url,
        headers: { authorization: authHeader() },
      });
      expect(res.statusCode, url).toBe(400);
      expect(typeof res.json().error).toBe("string");
    }
  });
});

/* ------------------------------------------------------------------ */
/* /download                                                           */
/* ------------------------------------------------------------------ */

describe("GET /download", () => {
  async function download(harness: Harness, relPath: string, headers: Record<string, string> = {}) {
    return harness.app.inject({
      method: "GET",
      url: `/download?path=${encodeURIComponent(relPath)}`,
      headers: { authorization: authHeader(), origin: ALLOWED, ...headers },
    });
  }

  it("mengirim berkas outputs dan uploads utuh dengan header unduhan", async () => {
    const harness = await createHarness();
    const ws = harness.paths.workspaceDir;
    fs.mkdirSync(path.join(ws, "outputs"), { recursive: true });
    fs.mkdirSync(path.join(ws, "uploads"), { recursive: true });
    const binary = Buffer.from(Array.from({ length: 256 }, (_, index) => index));
    fs.writeFileSync(path.join(ws, "outputs", "laporan.xlsx"), binary);
    fs.writeFileSync(path.join(ws, "uploads", "foto.png"), binary);

    const xlsx = await download(harness, "outputs/laporan.xlsx");
    expect(xlsx.statusCode).toBe(200);
    expect(xlsx.rawPayload.equals(binary)).toBe(true);
    expect(xlsx.headers["content-type"]).toContain("spreadsheetml.sheet");
    expect(xlsx.headers["content-length"]).toBe(String(binary.length));
    expect(xlsx.headers["content-disposition"]).toMatch(/^attachment; filename="laporan.xlsx"/);
    expect(xlsx.headers["access-control-expose-headers"]).toContain("Content-Disposition");
    expect(xlsx.headers["access-control-allow-origin"]).toBe(ALLOWED);
    expect(xlsx.headers["x-content-type-options"]).toBe("nosniff");

    const png = await download(harness, "uploads/foto.png");
    expect(png.statusCode).toBe(200);
    expect(png.rawPayload.equals(binary)).toBe(true);
    expect(png.headers["content-type"]).toBe("image/png");
  });

  it("menerima path dengan garis miring ter-encode dan subfolder", async () => {
    const harness = await createHarness();
    const ws = harness.paths.workspaceDir;
    fs.mkdirSync(path.join(ws, "projects", "web"), { recursive: true });
    fs.writeFileSync(path.join(ws, "projects", "web", "index.html"), "<h1>Halo</h1>");
    const res = await download(harness, "projects\\web\\index.html");
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe("<h1>Halo</h1>");
    expect(res.headers["content-type"]).toContain("text/html");
  });

  it("mengembalikan 404 untuk berkas yang tidak ada", async () => {
    const harness = await createHarness();
    const res = await download(harness, "outputs/tidak-ada.txt");
    expect(res.statusCode).toBe(404);
    expect(res.json().error).toMatch(/tidak ditemukan/i);
  });

  it("menolak segala bentuk path traversal dan folder terlarang", async () => {
    const harness = await createHarness();
    const ws = harness.paths.workspaceDir;
    // Berkas rahasia di luar folder kerja dan di akar folder kerja.
    fs.writeFileSync(path.join(harness.paths.dataDir, "helper.json"), JSON.stringify({ password: "x" }));
    fs.writeFileSync(path.join(ws, "PANDUAN.txt"), "panduan");
    fs.mkdirSync(path.join(ws, "outputs", ".nalar"), { recursive: true });
    fs.writeFileSync(path.join(ws, "outputs", ".nalar", "a.txt"), "x");

    const bad = [
      "../helper.json",
      "outputs/../../helper.json",
      "outputs/../uploads/catatan.txt",
      "/etc/passwd",
      "C:\\Windows\\win.ini",
      "..\\helper.json",
      "PANDUAN.txt",
      "uploads/.nalar/a.txt",
      "outputs/.nalar/a.txt",
      "outputs/.. /helper.json",
      "",
    ];
    for (const rel of bad) {
      const res = await download(harness, rel);
      expect(res.statusCode, rel).toBe(400);
      expect(typeof res.json().error).toBe("string");
    }

    // Tanpa parameter path
    const missing = await harness.app.inject({
      method: "GET",
      url: "/download",
      headers: { authorization: authHeader() },
    });
    expect(missing.statusCode).toBe(400);
  });

  it("menolak symlink di dalam workspace yang mengarah keluar", async () => {
    const harness = await createHarness();
    const ws = harness.paths.workspaceDir;
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), "nalar-luar-"));
    tempDirs.push(outside);
    const secret = path.join(outside, "rahasia.txt");
    fs.writeFileSync(secret, "rahasia");
    const link = path.join(ws, "outputs", "tautan.txt");
    try {
      fs.symlinkSync(secret, link);
    } catch {
      return; // butuh izin symlink di Windows
    }
    const res = await download(harness, "outputs/tautan.txt");
    expect(res.statusCode).toBe(400);
    expect(res.body).not.toContain("rahasia");
  });
});

/* ------------------------------------------------------------------ */
/* Alur penuh: upload → files → download                               */
/* ------------------------------------------------------------------ */

describe("alur upload → files → download", () => {
  it("berkas yang diunggah langsung terdaftar di /files dan bisa diunduh utuh", async () => {
    const harness = await createHarness();
    const content = "kolom1,kolom2\n1,dua\n3,empat\n";
    const uploaded = await upload(harness, {
      content,
      filename: "data penjualan.csv",
      contentType: "text/csv",
    });
    expect(uploaded.statusCode).toBe(200);
    expect(uploaded.json().path).toBe("uploads/data penjualan.csv");

    const files = await harness.app.inject({
      method: "GET",
      url: "/files?limit=10",
      headers: { authorization: authHeader(), origin: ALLOWED },
    });
    const entry = files.json().files.find((file: { path: string }) => file.path === "uploads/data penjualan.csv");
    expect(entry).toMatchObject({ dir: "uploads", kind: "spreadsheet", size: Buffer.byteLength(content) });

    const res = await fetchDownload(harness, "uploads/data penjualan.csv");
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe(content);
    expect(res.headers["content-disposition"]).toContain(
      `filename*=UTF-8''${encodeURIComponent("data penjualan.csv")}`,
    );
  });
});

async function fetchDownload(harness: Harness, relPath: string) {
  return harness.app.inject({
    method: "GET",
    url: `/download?path=${encodeURIComponent(relPath)}`,
    headers: { authorization: authHeader(), origin: ALLOWED },
  });
}
