import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { ensureDataDirs, ensureWorkspaceDirs, resolvePaths, type NalarPaths } from "../src/paths.js";
import {
  listWorkspaceFiles,
  readRuntimeRecord,
  removeRuntimeRecord,
  writeMulaiBat,
  writeRuntimeRecord,
  writeWorkspaceGuide,
} from "../src/workspace.js";
import { EXTRACT_SCRIPT, writeExtractScript } from "../src/python.js";
import { collectDoctorChecks } from "../src/commands/doctor.js";

const tempDirs: string[] = [];

function tempPaths(): NalarPaths {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nalar-ws-"));
  tempDirs.push(root);
  const paths = resolvePaths({
    ...process.env,
    NALAR_HOME: path.join(root, "data"),
    NALAR_WORKSPACE: path.join(root, "Nalar"),
  });
  ensureDataDirs(paths);
  ensureWorkspaceDirs(paths);
  return paths;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("panduan folder kerja", () => {
  it("membuat PANDUAN.txt berbahasa Indonesia", () => {
    const paths = tempPaths();
    const file = writeWorkspaceGuide(paths);
    expect(file).toBe(path.join(paths.workspaceDir, "PANDUAN.txt"));
    const content = fs.readFileSync(file, "utf8");
    expect(content).toContain("uploads");
    expect(content).toContain("outputs");
    expect(content).toContain("projects");
    expect(content).toContain("nalar-helper login");
    expect(content).toContain("mulai.bat");
  });

  it("membuat mulai.bat hanya di Windows", () => {
    const paths = tempPaths();
    const file = writeMulaiBat(paths);
    if (process.platform === "win32") {
      expect(file).toBe(path.join(paths.workspaceDir, "mulai.bat"));
      const content = fs.readFileSync(file as string, "utf8");
      expect(content).toContain("@echo off");
      expect(content).toContain("chcp 65001");
      expect(content).toContain("nalar-helper start");
      expect(content).toContain("pause");
    } else {
      expect(file).toBeNull();
      expect(fs.existsSync(path.join(paths.workspaceDir, "mulai.bat"))).toBe(false);
    }
  });

  it("menulis, membaca, dan menghapus runtime.json", () => {
    const paths = tempPaths();
    const file = path.join(paths.runDir, "runtime.json");
    expect(readRuntimeRecord(file)).toBeNull();
    const record = {
      helperPort: 4097,
      helperUrl: "http://127.0.0.1:4097",
      opencodePort: 51234,
      opencodeUrl: "http://127.0.0.1:51234",
      pid: 1234,
      startedAt: new Date().toISOString(),
      webUrl: "https://nalar-anda.vercel.app",
    };
    writeRuntimeRecord(file, record);
    expect(readRuntimeRecord(file)).toEqual(record);
    removeRuntimeRecord(file);
    expect(fs.existsSync(file)).toBe(false);
    fs.writeFileSync(file, "{rusak");
    expect(readRuntimeRecord(file)).toBeNull();
  });
});

describe("listWorkspaceFiles", () => {
  it("mengabaikan folder yang belum ada dan berkas upload kosong", () => {
    const paths = tempPaths();
    fs.writeFileSync(path.join(paths.workspaceDir, "uploads", "kosong.txt"), "");
    fs.writeFileSync(path.join(paths.workspaceDir, "uploads", "isi.txt"), "a");
    const result = listWorkspaceFiles(paths);
    expect(result.files.map((file) => file.path)).toEqual(["uploads/isi.txt"]);
    expect(result.truncated).toBe(false);
  });

  it("menghitung berkas yang melebihi batas sebagai truncated", () => {
    const paths = tempPaths();
    for (let index = 0; index < 5; index += 1) {
      fs.writeFileSync(path.join(paths.workspaceDir, "outputs", `f${index}.txt`), `isi ${index}`);
    }
    const result = listWorkspaceFiles(paths, { limit: 3 });
    expect(result.files).toHaveLength(3);
    expect(result.truncated).toBe(true);
  });
});

describe("skrip Python", () => {
  it("menulis extract_docs.py dan mendukung format dokumen yang dijanjikan", () => {
    const paths = tempPaths();
    writeExtractScript(paths);
    const content = fs.readFileSync(paths.extractScriptPath, "utf8");
    expect(content).toBe(EXTRACT_SCRIPT);
    for (const marker of ["pypdf", "docx", "openpyxl", "csv", ".pdf", ".docx", ".xlsx", ".csv"]) {
      expect(content).toContain(marker);
    }
  });
});

describe("collectDoctorChecks", () => {
  it("melaporkan kegagalan jelas saat Nalar belum disiapkan", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "nalar-doctor-"));
    tempDirs.push(root);
    const paths = resolvePaths({
      ...process.env,
      NALAR_HOME: path.join(root, "data"),
      NALAR_WORKSPACE: path.join(root, "Nalar"),
    });
    const report = await collectDoctorChecks(paths);
    expect(report.ok).toBe(false);
    expect(report.config).toBeNull();
    const byLabel = new Map(report.checks.map((check) => [check.label, check]));
    expect(byLabel.get("Node.js")?.status).toBe("ok");
    expect(byLabel.get("Folder data")?.status).toBe("fail");
    expect(byLabel.get("Pengaturan helper")?.status).toBe("fail");
    expect(byLabel.get("Pengaturan helper")?.hint).toMatch(/nalar-helper setup/);
    expect(byLabel.get("Konfigurasi mode OpenCode")?.status).toBe("fail");
    expect(byLabel.get("OpenCode 1.19.6")?.status).toBe("fail");
  });

  it("menampilkan password di laporan saat helper.json ada", async () => {
    const paths = tempPaths();
    const { ensureHelperConfig, writeOpencodeConfig } = await import("../src/config.js");
    const { config } = ensureHelperConfig(paths);
    writeOpencodeConfig(paths);
    const report = await collectDoctorChecks(paths);
    const byLabel = new Map(report.checks.map((check) => [check.label, check]));
    expect(byLabel.get("Password Nalar")?.detail).toBe(config.password);
    expect(byLabel.get("Konfigurasi mode OpenCode")?.status).toBe("ok");
    // OpenCode belum dipasang di folder data sementara → tetap gagal.
    expect(byLabel.get("OpenCode 1.19.6")?.status).toBe("fail");
  });
});
