import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  addOrigin,
  atomicWriteFile,
  buildOpencodeConfig,
  ensureHelperConfig,
  inspectOpencodeConfig,
  loadHelperConfig,
  pickBestWebUrl,
  saveHelperConfig,
  writeOpencodeConfig,
} from "../src/config.js";
import { DEFAULT_OPENCODE_MODEL, NALAR_AGENT_NAMES } from "../src/constants.js";
import { ensureDataDirs, resolvePaths, type NalarPaths } from "../src/paths.js";

const tempDirs: string[] = [];

function tempPaths(env: Record<string, string> = {}): NalarPaths {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "nalar-config-"));
  tempDirs.push(root);
  return resolvePaths({
    ...process.env,
    NALAR_HOME: path.join(root, "data"),
    NALAR_WORKSPACE: path.join(root, "work"),
    ...env,
  });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("resolvePaths", () => {
  it("mengikuti folder data dan folder kerja dari environment", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "nalar-paths-"));
    tempDirs.push(root);
    const data = path.join(root, "data");
    const work = path.join(root, "work");
    const paths = resolvePaths({ ...process.env, NALAR_HOME: data, NALAR_WORKSPACE: work });
    expect(paths.dataDir).toBe(path.resolve(data));
    expect(paths.workspaceDir).toBe(path.resolve(work));
    expect(paths.workspaceName).toBe("work");
    expect(paths.isolatedHomeDir).toBe(path.join(path.resolve(data), "home"));
    expect(paths.tmpDir).toBe(path.join(path.resolve(data), "tmp"));
    expect(paths.configDir).toBe(path.join(path.resolve(data), "config"));
    expect(paths.engineDir).toBe(path.join(path.resolve(data), "engine", "opencode", "1.19.6"));
    expect(paths.engineBinary.endsWith(process.platform === "win32" ? "opencode.exe" : "opencode")).toBe(true);
    expect(paths.uvBinary.endsWith(process.platform === "win32" ? "uv.exe" : "uv")).toBe(true);
    expect(paths.venvPython).toContain("venv");
    expect(paths.xdgDataDir.startsWith(path.resolve(data))).toBe(true);
    expect(paths.extractScriptPath).toBe(path.join(path.resolve(data), "python", "extract_docs.py"));
  });

  it("memakai lokasi bawaan per platform saat env tidak diatur", () => {
    const base = {
      ...process.env,
      USERPROFILE: "C:\\Users\\Contoh",
      HOME: "/home/contoh",
      LOCALAPPDATA: "C:\\Users\\Contoh\\AppData\\Local",
      XDG_DATA_HOME: "/home/contoh/.local/share",
    };
    delete base.NALAR_HOME;
    delete base.NALAR_WORKSPACE;
    const paths = resolvePaths(base);
    if (process.platform === "win32") {
      expect(paths.dataDir).toBe(path.resolve("C:\\Users\\Contoh\\AppData\\Local", "Nalar"));
      expect(paths.workspaceDir).toBe(path.resolve("C:\\Users\\Contoh", "Documents", "Nalar"));
    } else {
      expect(paths.dataDir).toBe(path.resolve("/home/contoh/.local/share", "nalar"));
      expect(paths.workspaceDir).toBe(path.resolve("/home/contoh", "Nalar"));
    }
    expect(paths.workspaceName).toBe("Nalar");
  });
});

describe("helper.json", () => {
  it("membuat password acak 20 karakter dan menyimpannya", () => {
    const paths = tempPaths();
    const first = ensureHelperConfig(paths);
    expect(first.created).toBe(true);
    expect(first.config.password).toHaveLength(20);
    expect(first.config.allowedOrigins).toEqual([]);
    expect(first.config.webUrl).toBeNull();
    expect(fs.existsSync(paths.helperConfigPath)).toBe(true);

    const loaded = loadHelperConfig(paths);
    expect(loaded).toEqual(first.config);

    const second = ensureHelperConfig(paths);
    expect(second.created).toBe(false);
    expect(second.config.password).toBe(first.config.password);
  });

  it("mengembalikan null bila berkas belum ada dan melempar pesan jelas bila rusak", () => {
    const paths = tempPaths();
    expect(loadHelperConfig(paths)).toBeNull();
    fs.mkdirSync(path.dirname(paths.helperConfigPath), { recursive: true });
    fs.writeFileSync(paths.helperConfigPath, "{rusak");
    expect(() => loadHelperConfig(paths)).toThrow(/nalar-helper setup/);
    fs.writeFileSync(paths.helperConfigPath, JSON.stringify({ version: 1, password: "pendek" }));
    expect(() => loadHelperConfig(paths)).toThrow(/tidak valid/);
  });

  it("saveHelperConfig menulis JSON dan atomicWriteFile mengganti isi", () => {
    const paths = tempPaths();
    ensureDataDirs(paths);
    const file = path.join(paths.configDir, "contoh.txt");
    atomicWriteFile(file, "pertama");
    atomicWriteFile(file, "kedua");
    expect(fs.readFileSync(file, "utf8")).toBe("kedua");
    const leftovers = fs.readdirSync(paths.configDir).filter((name) => name.includes(".tmp-"));
    expect(leftovers).toEqual([]);

    const { config } = ensureHelperConfig(paths);
    saveHelperConfig(paths, { ...config, allowedOrigins: ["https://contoh.vercel.app"] });
    expect(loadHelperConfig(paths)?.allowedOrigins).toEqual(["https://contoh.vercel.app"]);
  });

  it("addOrigin menormalkan, menolak duplikat, dan memilih webUrl", () => {
    const paths = tempPaths();
    const base = ensureHelperConfig(paths).config;
    const local = addOrigin(base, "http://localhost:3000");
    expect(local.added).toBe(true);
    expect(local.origin).toBe("http://localhost:3000");
    expect(local.config.allowedOrigins).toEqual(["http://localhost:3000"]);
    expect(local.config.webUrl).toBeNull();

    const vercel = addOrigin(local.config, "nalar-anda.vercel.app/");
    expect(vercel.origin).toBe("https://nalar-anda.vercel.app");
    expect(vercel.config.webUrl).toBe("https://nalar-anda.vercel.app");
    expect(pickBestWebUrl(vercel.config)).toBe("https://nalar-anda.vercel.app");

    const again = addOrigin(vercel.config, "https://nalar-anda.vercel.app");
    expect(again.added).toBe(false);
    expect(again.config.allowedOrigins).toHaveLength(2);

    // Origin lokal tidak menimpa webUrl produksi.
    const anotherLocal = addOrigin(again.config, "http://127.0.0.1:5173");
    expect(anotherLocal.config.webUrl).toBe("https://nalar-anda.vercel.app");

    expect(() => addOrigin(base, "http://bukan-localhost.example")).toThrow(/https/i);
    expect(pickBestWebUrl(base)).toBeNull();
  });
});

describe("konfigurasi OpenCode empat mode", () => {
  it("memuat model gratis bawaan dan keempat agen primary dengan izin yang benar", () => {
    const config = buildOpencodeConfig();
    expect(config.model).toBe(DEFAULT_OPENCODE_MODEL);
    expect(config.model).toBe("opencode/deepseek-v4.1-flash-free");
    expect(Object.keys(config.agent).sort()).toEqual([...NALAR_AGENT_NAMES].sort());

    for (const name of NALAR_AGENT_NAMES) {
      const agent = config.agent[name];
      expect(agent.mode).toBe("primary");
      expect(agent.description.length).toBeGreaterThan(3);
      expect(agent.prompt).toMatch(/bahasa Indonesia/i);
      expect(agent.permission.external_directory).toBe("deny");
    }

    for (const name of ["chat-umum", "tanya-dokumen"] as const) {
      expect(config.agent[name].permission).toEqual({
        edit: "deny",
        bash: "deny",
        webfetch: "deny",
        external_directory: "deny",
      });
    }
    for (const name of ["olah-data", "buat-web"] as const) {
      expect(config.agent[name].permission).toEqual({
        edit: "allow",
        bash: "ask",
        webfetch: "ask",
        external_directory: "deny",
      });
    }
    expect(config.agent["olah-data"].prompt).toContain("python");
    expect(config.agent["olah-data"].prompt).toContain("outputs/");
    expect(config.agent["buat-web"].prompt).toContain("projects/");
    expect(config.agent["tanya-dokumen"].prompt).toContain("uploads/");
  });

  it("menulis dan memeriksa opencode.json", () => {
    const paths = tempPaths();
    expect(inspectOpencodeConfig(paths)).toMatchObject({
      exists: false,
      missing: [...NALAR_AGENT_NAMES],
    });
    writeOpencodeConfig(paths);
    const written = JSON.parse(fs.readFileSync(paths.opencodeConfigPath, "utf8"));
    expect(written.model).toBe(DEFAULT_OPENCODE_MODEL);
    expect(inspectOpencodeConfig(paths)).toMatchObject({
      exists: true,
      agents: [...NALAR_AGENT_NAMES],
      missing: [],
    });

    fs.writeFileSync(
      paths.opencodeConfigPath,
      JSON.stringify({ agent: { "chat-umum": { mode: "primary" } } }),
    );
    const partial = inspectOpencodeConfig(paths);
    expect(partial.missing.sort()).toEqual(["buat-web", "olah-data", "tanya-dokumen"]);

    fs.writeFileSync(paths.opencodeConfigPath, "{rusak");
    expect(inspectOpencodeConfig(paths).missing).toHaveLength(4);
  });
});
