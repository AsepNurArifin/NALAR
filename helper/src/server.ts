import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pipeline } from "node:stream/promises";

import multipart from "@fastify/multipart";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";

import {
  HELPER_SERVICE_ID,
  HELPER_VERSION,
  MAX_FILES_PER_MESSAGE,
  MAX_UPLOAD_BYTES,
} from "./constants.js";
import type { HelperConfig } from "./config.js";
import type { EngineModel } from "./engine.js";
import { HttpError, NalarError, errorMessage } from "./errors.js";
import type { Logger } from "./logger.js";
import type { NalarPaths } from "./paths.js";
import { needsTextExtraction, extractDocumentText } from "./python.js";
import {
  assertRealPathInsideWorkspace,
  blockedExtensionMessage,
  contentDisposition,
  extensionOf,
  fileKind,
  isBlockedFilename,
  isOriginAllowed,
  mimeFor,
  resolveWorkspaceFile,
  sanitizeFilename,
  uniqueFilename,
  verifyBasicAuth,
} from "./security.js";
import { listWorkspaceFiles } from "./workspace.js";

export interface HelperRuntime {
  paths: NalarPaths;
  config: HelperConfig;
  version: string;
  startedAt: string;
  opencode: {
    url: string;
    running: boolean;
    version: string | null;
    healthCheck?: () => Promise<{ running: boolean; version: string | null }>;
  };
  python: {
    available: boolean;
    version: string | null;
  };
  model: EngineModel | null;
  log: Logger;
}

export interface UploadedFileResponse {
  name: string;
  path: string;
  size: number;
  mime: string;
  kind: ReturnType<typeof fileKind>;
  extracted?: boolean;
  textPath?: string;
  warning?: string;
}

const LEGACY_OFFICE_WARNINGS: Record<string, string> = {
  doc: "Dokumen Word format lama (.doc) belum bisa diekstrak otomatis. Simpan ulang sebagai .docx atau PDF bila ingin Nalar membaca isinya.",
  xls: "Berkas Excel format lama (.xls) belum bisa diekstrak otomatis. Simpan ulang sebagai .xlsx atau CSV bila ingin Nalar membacanya.",
  ppt: "Presentasi format lama (.ppt) belum didukung. Simpan ulang sebagai PDF bila perlu dibaca.",
  pptx: "Presentasi .pptx belum diekstrak otomatis. Simpan sebagai PDF bila perlu dibaca.",
  odt: "Dokumen .odt belum diekstrak otomatis. Simpan sebagai .docx atau PDF bila perlu dibaca.",
  ods: "Spreadsheet .ods belum diekstrak otomatis. Simpan sebagai .xlsx atau CSV bila perlu dibaca.",
};

function applyCorsHeaders(reply: FastifyReply, origin: string): void {
  reply.header("Access-Control-Allow-Origin", origin);
  reply.header("Vary", "Origin");
  reply.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  reply.header("Access-Control-Allow-Headers", "Authorization, Content-Type, Accept");
  reply.header("Access-Control-Expose-Headers", "Content-Disposition, Content-Length");
  reply.header("Access-Control-Max-Age", "86400");
}

function originErrorMessage(origin: string): string {
  return `Origin ${origin} belum diizinkan helper. Jalankan “nalar-helper allow ${origin}” lalu mulai ulang helper.`;
}

/**
 * Membuat aplikasi Fastify helper. Dipisahkan dari perintah `start` agar bisa
 * diuji dengan app.inject() / listen() tanpa menyalakan OpenCode.
 */
export async function createHelperApp(runtime: HelperRuntime): Promise<FastifyInstance> {
  const app = Fastify({
    logger: false,
    bodyLimit: 1024 * 1024,
    trustProxy: false,
  });

  await app.register(multipart, {
    limits: {
      fieldNameSize: 200,
      fieldSize: 1024 * 1024,
      fields: 4,
      fileSize: MAX_UPLOAD_BYTES,
      files: 1,
      headerPairs: 2000,
      parts: 8,
    },
    throwFileSizeLimit: true,
  });

  app.addHook("onRequest", async (request, reply) => {
    reply.header("Cache-Control", "no-store");
    reply.header("X-Content-Type-Options", "nosniff");

    const pathname = request.url.split("?")[0] ?? "/";
    const rawOrigin = request.headers.origin;
    const origin = typeof rawOrigin === "string" ? rawOrigin : undefined;

    // /health publik (tanpa password) agar halaman web bisa menemukan helper.
    // Isinya hanya nama layanan dan versi; tidak ada data pengguna.
    if (pathname === "/health") {
      reply.header("Access-Control-Allow-Origin", "*");
      if (request.method === "OPTIONS") {
        reply.header("Access-Control-Allow-Methods", "GET, OPTIONS");
        reply.header("Access-Control-Allow-Headers", "Content-Type");
        reply.header("Access-Control-Max-Age", "86400");
        return reply.code(204).send();
      }
      return;
    }

    if (request.method === "OPTIONS") {
      if (origin && !isOriginAllowed(origin, runtime.config.allowedOrigins)) {
        return reply.code(403).send({ error: originErrorMessage(origin) });
      }
      if (origin) applyCorsHeaders(reply, origin);
      reply.header("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      reply.header("Access-Control-Allow-Headers", "Authorization, Content-Type, Accept");
      reply.header("Access-Control-Max-Age", "86400");
      return reply.code(204).send();
    }

    if (origin) {
      if (!isOriginAllowed(origin, runtime.config.allowedOrigins)) {
        return reply.code(403).send({ error: originErrorMessage(origin) });
      }
      applyCorsHeaders(reply, origin);
    }

    if (!verifyBasicAuth(request.headers.authorization, runtime.config.password)) {
      reply.header("WWW-Authenticate", 'Basic realm="Nalar Helper", charset="UTF-8"');
      return reply.code(401).send({ error: "Password salah atau belum diisi." });
    }
  });

  app.addHook("onResponse", async (request, reply) => {
    const pathname = request.url.split("?")[0] ?? "/";
    if (pathname === "/health") return;
    runtime.log.debug(`${request.method} ${pathname} → ${reply.statusCode}`);
  });

  app.get("/health", async () => ({
    ok: true,
    service: HELPER_SERVICE_ID,
    version: runtime.version,
  }));

  app.get("/status", async () => {
    if (runtime.opencode.healthCheck) {
      try {
        const health = await runtime.opencode.healthCheck();
        runtime.opencode.running = health.running;
        runtime.opencode.version = health.version;
      } catch {
        // pertahankan status terakhir
      }
    }
    return {
      ok: true,
      service: HELPER_SERVICE_ID,
      version: runtime.version,
      opencode: {
        url: runtime.opencode.url,
        running: runtime.opencode.running,
        version: runtime.opencode.version,
      },
      workspace: runtime.paths.workspaceDir,
      workspaceName: runtime.paths.workspaceName,
      python: {
        available: runtime.python.available,
        version: runtime.python.version,
      },
      model: runtime.model,
      limits: {
        maxUploadBytes: MAX_UPLOAD_BYTES,
        maxFilesPerMessage: MAX_FILES_PER_MESSAGE,
      },
      allowedOrigins: runtime.config.allowedOrigins,
      startedAt: runtime.startedAt,
    };
  });

  app.post("/upload", async (request, reply) => {
    const uploadsDir = path.join(runtime.paths.workspaceDir, "uploads");
    const extractedDir = path.join(uploadsDir, ".nalar");
    fs.mkdirSync(uploadsDir, { recursive: true });

    let part: Awaited<ReturnType<FastifyRequest["file"]>>;
    try {
      part = await request.file();
    } catch (cause) {
      const code = (cause as { code?: string }).code;
      if (code === "FST_REQ_FILE_TOO_LARGE") {
        throw new HttpError(413, "Ukuran file melebihi batas 20 MB. Kecilkan dulu filenya.");
      }
      throw new HttpError(
        400,
        "Kirim file sebagai multipart/form-data dengan field “file”.",
      );
    }
    if (!part) {
      throw new HttpError(400, "Tidak ada file yang dikirim (field “file”).");
    }
    if (part.fieldname !== "file") {
      part.file.resume();
      throw new HttpError(400, "Field upload harus bernama “file”.");
    }

    const safeName = sanitizeFilename(part.filename || "berkas");
    if (isBlockedFilename(safeName)) {
      part.file.resume();
      throw new HttpError(400, blockedExtensionMessage(safeName));
    }

    const finalName = uniqueFilename(uploadsDir, safeName);
    const finalPath = path.join(uploadsDir, finalName);
    const tempPath = path.join(uploadsDir, `.upload-${crypto.randomUUID()}.tmp`);

    try {
      await pipeline(part.file, fs.createWriteStream(tempPath));
    } catch (cause) {
      fs.rmSync(tempPath, { force: true });
      const code = (cause as { code?: string }).code;
      if (code === "FST_REQ_FILE_TOO_LARGE" || part.file.truncated) {
        throw new HttpError(413, "Ukuran file melebihi batas 20 MB. Kecilkan dulu filenya.");
      }
      throw new HttpError(400, `Upload gagal disimpan: ${errorMessage(cause)}`);
    }

    if (part.file.truncated) {
      fs.rmSync(tempPath, { force: true });
      throw new HttpError(413, "Ukuran file melebihi batas 20 MB. Kecilkan dulu filenya.");
    }

    let size = 0;
    try {
      size = fs.statSync(tempPath).size;
    } catch {
      throw new HttpError(500, "Berkas sementara upload hilang.");
    }
    if (size <= 0) {
      fs.rmSync(tempPath, { force: true });
      throw new HttpError(400, "File kosong tidak bisa dilampirkan.");
    }
    if (size > MAX_UPLOAD_BYTES) {
      fs.rmSync(tempPath, { force: true });
      throw new HttpError(413, "Ukuran file melebihi batas 20 MB. Kecilkan dulu filenya.");
    }

    fs.renameSync(tempPath, finalPath);

    const ext = extensionOf(finalName);
    const mime = mimeFor(finalName, part.mimetype);
    const kind = fileKind(finalName, mime);
    const result: UploadedFileResponse = {
      name: finalName,
      path: `uploads/${finalName}`,
      size,
      mime,
      kind,
    };

    if (needsTextExtraction(finalName)) {
      const companionRel = `uploads/.nalar/${finalName}.txt`;
      const companionAbs = path.join(extractedDir, `${finalName}.txt`);
      const extraction = await extractDocumentText(
        runtime.paths,
        finalPath,
        companionAbs,
        120_000,
      );
      if (extraction.ok) {
        result.extracted = true;
        result.textPath = companionRel;
      } else {
        result.extracted = false;
        if (extraction.warning) result.warning = extraction.warning;
        fs.rmSync(companionAbs, { force: true });
      }
    } else if (LEGACY_OFFICE_WARNINGS[ext]) {
      result.extracted = false;
      result.warning = LEGACY_OFFICE_WARNINGS[ext];
    }

    runtime.log.info(
      `Lampiran diterima: ${result.path} (${size} bita${result.textPath ? ", teks diekstrak" : ""}${result.warning ? ", ada peringatan" : ""}).`,
    );

    return reply.code(200).send(result);
  });

  app.get("/files", async (request) => {
    const query = (request.query ?? {}) as Record<string, unknown>;
    let since: number | undefined;
    if (typeof query.since === "string" && query.since.trim() !== "") {
      const value = Number(query.since);
      if (!Number.isFinite(value) || value < 0) {
        throw new HttpError(400, "Parameter since harus berupa angka milidetik.");
      }
      since = value;
    }
    let limit: number | undefined;
    if (typeof query.limit === "string" && query.limit.trim() !== "") {
      const value = Number(query.limit);
      if (!Number.isFinite(value) || value < 1) {
        throw new HttpError(400, "Parameter limit harus berupa angka positif.");
      }
      limit = Math.min(200, Math.floor(value));
    }
    return listWorkspaceFiles(runtime.paths, { since, limit });
  });

  app.get("/download", async (request, reply) => {
    const query = (request.query ?? {}) as Record<string, unknown>;
    if (typeof query.path !== "string" || !query.path.trim()) {
      throw new HttpError(400, "Parameter path wajib diisi.");
    }

    let resolved: { relative: string; absolute: string };
    try {
      resolved = resolveWorkspaceFile(runtime.paths.workspaceDir, query.path);
    } catch (cause) {
      throw new HttpError(400, errorMessage(cause));
    }

    let stat: fs.Stats;
    try {
      stat = fs.statSync(resolved.absolute);
    } catch {
      throw new HttpError(404, "File tidak ditemukan di folder kerja.");
    }
    if (!stat.isFile()) {
      throw new HttpError(404, "File tidak ditemukan di folder kerja.");
    }

    let realPath: string;
    try {
      realPath = assertRealPathInsideWorkspace(runtime.paths.workspaceDir, resolved.absolute);
    } catch (cause) {
      throw new HttpError(400, errorMessage(cause));
    }

    const name = path.basename(resolved.relative);
    return reply
      .code(200)
      .header("Content-Type", mimeFor(name))
      .header("Content-Length", String(stat.size))
      .header("Content-Disposition", contentDisposition(name))
      .send(fs.createReadStream(realPath));
  });

  app.setNotFoundHandler((_request, reply) => {
    reply.code(404).send({ error: "Endpoint helper tidak ditemukan." });
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof HttpError) {
      return reply.code(error.statusCode).send({ error: error.message });
    }
    const code = (error as { code?: string }).code;
    const statusCode = (error as { statusCode?: number }).statusCode ?? 500;
    const errorText = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? (error.stack ?? error.message) : errorText;
    if (code === "FST_REQ_FILE_TOO_LARGE" || statusCode === 413) {
      return reply.code(413).send({ error: "Ukuran file melebihi batas 20 MB. Kecilkan dulu filenya." });
    }
    if (code === "FST_FILES_LIMIT" || code === "FST_PARTS_LIMIT") {
      return reply.code(400).send({ error: "Kirim satu file per upload pada field “file”." });
    }
    if (error instanceof NalarError) {
      return reply.code(400).send({ error: error.message });
    }
    if (
      code === "FST_INVALID_MULTIPART_CONTENT_TYPE" ||
      statusCode === 406 ||
      statusCode === 415 ||
      /multipart|boundary/i.test(errorText)
    ) {
      return reply
        .code(400)
        .send({ error: "Kirim file sebagai multipart/form-data dengan field “file”." });
    }
    if (statusCode >= 400 && statusCode < 500) {
      return reply.code(statusCode).send({ error: errorText });
    }
    runtime.log.error(`Kesalahan server pada ${request.method} ${request.url}: ${errorStack}`);
    return reply.code(500).send({ error: "Terjadi kesalahan di helper. Periksa jendela helper atau log." });
  });

  return app;
}

export function defaultRuntimeVersion(): string {
  return HELPER_VERSION;
}
