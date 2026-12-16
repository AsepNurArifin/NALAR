import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { buildOpencodeEnv, engineAssetCandidates, pickFreeModel } from "../src/engine.js";
import { downloadFile, findFileRecursive } from "../src/download.js";
import { ensureHelperConfig, type HelperConfig } from "../src/config.js";
import { resolvePaths } from "../src/paths.js";
import { uvAssetCandidates } from "../src/python.js";
import { HELPER_USERNAME, OPENCODE_VERSION } from "../src/constants.js";

const tempDirs: string[] = [];

function makeTemp(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("aset rilis", () => {
  it("memilih aset OpenCode 1.19.6 sesuai platform", () => {
    expect(engineAssetCandidates("win32", "x64")).toEqual([
      "opencode-windows-x64.zip",
      "opencode-windows-x64-baseline.zip",
    ]);
    expect(engineAssetCandidates("win32", "arm64")).toEqual(["opencode-windows-arm64.zip"]);
    expect(engineAssetCandidates("darwin", "arm64")).toEqual(["opencode-darwin-arm64.zip"]);
    expect(engineAssetCandidates("darwin", "x64")).toEqual([
      "opencode-darwin-x64.zip",
      "opencode-darwin-x64-baseline.zip",
    ]);
    expect(engineAssetCandidates("linux", "x64")).toEqual([
      "opencode-linux-x64.tar.gz",
      "opencode-linux-x64-baseline.tar.gz",
    ]);
    expect(engineAssetCandidates("linux", "arm64")).toEqual(["opencode-linux-arm64.tar.gz"]);
    expect(() => engineAssetCandidates("aix", "ppc64")).toThrow(/belum didukung/i);
  });

  it("memilih aset uv 0.12.9 sesuai platform", () => {
    expect(uvAssetCandidates("win32", "x64")).toEqual(["uv-x86_64-pc-windows-msvc.zip"]);
    expect(uvAssetCandidates("win32", "arm64")).toEqual(["uv-aarch64-pc-windows-msvc.zip"]);
    expect(uvAssetCandidates("darwin", "arm64")).toEqual(["uv-aarch64-apple-darwin.tar.gz"]);
    expect(uvAssetCandidates("darwin", "x64")).toEqual(["uv-x86_64-apple-darwin.tar.gz"]);
    expect(uvAssetCandidates("linux", "x64")).toEqual(["uv-x86_64-unknown-linux-gnu.tar.gz"]);
    expect(uvAssetCandidates("linux", "arm64")).toEqual(["uv-aarch64-unknown-linux-gnu.tar.gz"]);
  });
});

describe("isolasi lingkungan OpenCode", () => {
  it("memisahkan XDG, config, kunci versi, password, dan PATH Python", () => {
    const root = makeTemp("nalar-env-");
    const paths = resolvePaths({
      ...process.env,
      NALAR_HOME: path.join(root, "data"),
      NALAR_WORKSPACE: path.join(root, "work"),
    });
    fs.mkdirSync(path.dirname(paths.venvPython), { recursive: true });
    fs.writeFileSync(paths.venvPython, "");
    fs.mkdirSync(paths.uvDir, { recursive: true });
    fs.writeFileSync(paths.uvBinary, "");

    const { config } = ensureHelperConfig(paths);
    const env = buildOpencodeEnv(paths, config, {
      ...process.env,
      PATH: "/usr/bin",
      OPENCODE_CONFIG_CONTENT: '{"model":"mahal"}',
    });

    expect(env.XDG_DATA_HOME).toBe(paths.xdgDataDir);
    expect(env.XDG_CONFIG_HOME).toBe(paths.xdgConfigDir);
    expect(env.XDG_STATE_HOME).toBe(paths.xdgStateDir);
    expect(env.XDG_CACHE_HOME).toBe(paths.xdgCacheDir);
    expect(env.OPENCODE_TEST_HOME).toBe(paths.isolatedHomeDir);
    expect(paths.isolatedHomeDir.startsWith(paths.dataDir)).toBe(true);
    expect(paths.tmpDir.startsWith(paths.dataDir)).toBe(true);
    expect(env.TEMP).toBe(paths.tmpDir);
    expect(env.TMP).toBe(paths.tmpDir);
    expect(env.TMPDIR).toBe(paths.tmpDir);
    expect(fs.existsSync(paths.tmpDir)).toBe(true);
    expect(env.OPENCODE_DISABLE_EXTERNAL_SKILLS).toBe("true");
    expect(env.OPENCODE_DISABLE_CLAUDE_CODE).toBe("true");
    expect(env.OPENCODE_CONFIG_DIR).toBe(paths.configDir);
    expect(env.OPENCODE_CONFIG).toBe(paths.opencodeConfigPath);
    expect(env.OPENCODE_DISABLE_PROJECT_CONFIG).toBe("true");
    expect(env.OPENCODE_DISABLE_AUTOUPDATE).toBe("true");
    expect(env.OPENCODE_CONFIG_CONTENT).toBeUndefined();
    expect(env.OPENCODE_SERVER_USERNAME).toBe(HELPER_USERNAME);
    expect(env.OPENCODE_SERVER_PASSWORD).toBe(config.password);
    expect(env.VIRTUAL_ENV).toBe(paths.venvDir);
    expect(env.NALAR_PYTHON).toBe(paths.venvPython);
    expect(env.NALAR_HOME).toBe(paths.dataDir);
    expect(env.NALAR_WORKSPACE).toBe(paths.workspaceDir);
    expect(env.UV_PYTHON_INSTALL_DIR).toBe(paths.pythonInstallDir);
    expect(env.UV_CACHE_DIR).toBe(paths.uvCacheDir);
    expect(env.PYTHONUTF8).toBe("1");

    const pathKey = Object.keys(env).find((key) => key.toLowerCase() === "path") ?? "PATH";
    const entries = (env[pathKey] ?? "").split(path.delimiter);
    expect(entries).toContain(path.dirname(paths.venvPython));
    expect(entries).toContain(paths.uvDir);
    expect(entries).toContain("/usr/bin");

    // Tanpa venv dan uv, PATH tidak diubah dan VIRTUAL_ENV tidak diisi.
    const freshRoot = makeTemp("nalar-env-baru-");
    const freshPaths = resolvePaths({
      ...process.env,
      NALAR_HOME: path.join(freshRoot, "data"),
      NALAR_WORKSPACE: path.join(freshRoot, "work"),
    });
    const freshConfig: HelperConfig = {
      version: 1,
      password: "password-uji-123456",
      allowedOrigins: [],
      webUrl: null,
      createdAt: new Date().toISOString(),
    };
    const freshEnv = buildOpencodeEnv(freshPaths, freshConfig, { PATH: "/bin" });
    expect(freshEnv.VIRTUAL_ENV).toBeUndefined();
    expect(freshEnv.NALAR_PYTHON).toBeUndefined();
    const freshPathKey = Object.keys(freshEnv).find((key) => key.toLowerCase() === "path") ?? "PATH";
    expect(freshEnv[freshPathKey]).toBe("/bin");
  });
});

describe("pickFreeModel", () => {
  const baseModel = (overrides: Record<string, unknown> = {}) => ({
    name: "Model",
    cost: { input: 0, output: 0 },
    capabilities: { toolcall: true, input: { text: true }, output: { text: true } },
    status: "active",
    ...overrides,
  });

  it("memilih deepseek-v4.1-flash-free lebih dulu", () => {
    const picked = pickFreeModel({
      all: [
        {
          id: "opencode",
          models: {
            "bayar-mahal": baseModel({ cost: { input: 5, output: 15 } }),
            "teks-embed": baseModel({ id: "text-embedding-3" }),
            "glm-5.3-flash-free": baseModel({ name: "GLM" }),
            "deepseek-v4.1-flash-free": baseModel({ name: "DeepSeek V4.1 Flash" }),
          },
        },
      ],
    });
    expect(picked).toEqual({
      providerID: "opencode",
      modelID: "deepseek-v4.1-flash-free",
      name: "DeepSeek V4.1 Flash",
    });
  });

  it("tidak pernah memilih model berbayar atau non-chat", () => {
    const onlyPaid = pickFreeModel({
      all: [
        {
          id: "opencode",
          models: {
            "model-bayar": baseModel({ cost: { input: 1, output: 2 } }),
            "model-tanpa-tool": baseModel({ capabilities: { toolcall: false } }),
            "model-gambar": baseModel({ id: "dall-e-image" }),
            "model-lama": baseModel({ id: "lama-free", status: "deprecated" }),
          },
        },
      ],
    });
    expect(onlyPaid).toBeNull();
    expect(pickFreeModel(null)).toBeNull();
    expect(pickFreeModel({ all: [] })).toBeNull();
  });

  it("jatuh ke model gratis lain bila model utama tidak tersedia", () => {
    const picked = pickFreeModel({
      all: [
        {
          id: "opencode",
          models: {
            "model-berbayar": baseModel({ cost: { input: 3, output: 3 } }),
            "glm-5.3-flash-free": baseModel({ name: "GLM 5.3 Flash" }),
          },
        },
        { id: "provider-lain", models: { "gratis-lain": baseModel() } },
      ],
    });
    expect(picked?.providerID).toBe("opencode");
    expect(picked?.modelID).toBe("glm-5.3-flash-free");
  });
});

describe("download.ts", () => {
  const big = Buffer.alloc(1024 * 1024 + 12345);
  for (let index = 0; index < big.length; index += 1) big[index] = index % 251;

  async function withServer(
    handler: (req: http.IncomingMessage, res: http.ServerResponse) => void,
    run: (url: string) => Promise<void>,
  ): Promise<void> {
    const server = http.createServer(handler);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    const port = typeof address === "object" && address ? address.port : 0;
    try {
      await run(`http://127.0.0.1:${port}/berkas.bin`);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  it("mengunduh paralel dengan Range dan menyusun hasil utuh", async () => {
    let rangeRequests = 0;
    await withServer(
      (req, res) => {
        const range = req.headers.range;
        if (range) {
          rangeRequests += 1;
          const match = /bytes=(\d+)-(\d+)/.exec(range);
          if (match) {
            const start = Number(match[1]);
            const end = Math.min(Number(match[2]), big.length - 1);
            res.writeHead(206, {
              "Content-Range": `bytes ${start}-${end}/${big.length}`,
              "Content-Length": end - start + 1,
              "Accept-Ranges": "bytes",
            });
            res.end(big.subarray(start, end + 1));
            return;
          }
        }
        res.writeHead(200, { "Content-Length": big.length });
        res.end(big);
      },
      async (url) => {
        const dir = makeTemp("nalar-dl-");
        const dest = path.join(dir, "hasil.bin");
        const progress: number[] = [];
        await downloadFile(url, dest, {
          connections: 3,
          chunkSize: 256 * 1024,
          onProgress: (received) => progress.push(received),
        });
        expect(rangeRequests).toBeGreaterThanOrEqual(4);
        expect(fs.readFileSync(dest).equals(big)).toBe(true);
        expect(progress.at(-1)).toBe(big.length);
      },
    );
  });

  it("kembali ke unduhan satu aliran bila server tidak mendukung Range", async () => {
    let rangeRequests = 0;
    await withServer(
      (req, res) => {
        if (req.headers.range) rangeRequests += 1;
        res.writeHead(200, { "Content-Length": big.length });
        res.end(big);
      },
      async (url) => {
        const dir = makeTemp("nalar-dl-single-");
        const dest = path.join(dir, "hasil.bin");
        await downloadFile(url, dest, { connections: 4, chunkSize: 256 * 1024 });
        expect(rangeRequests).toBe(1); // hanya probe awal
        expect(fs.readFileSync(dest).equals(big)).toBe(true);
      },
    );
  });

  it("menghapus berkas gagal saat server membalas 404", async () => {
    await withServer(
      (_req, res) => {
        res.writeHead(404);
        res.end("tidak ada");
      },
      async (url) => {
        const dir = makeTemp("nalar-dl-404-");
        const dest = path.join(dir, "hasil.bin");
        await expect(downloadFile(url, dest, { chunkSize: 256 * 1024 })).rejects.toThrow(/404/);
        expect(fs.existsSync(dest)).toBe(false);
      },
    );
  });
});

describe("findFileRecursive", () => {
  it("menemukan berkas di subfolder dan menghormati batas kedalaman", () => {
    const dir = makeTemp("nalar-find-");
    fs.mkdirSync(path.join(dir, "a", "b"), { recursive: true });
    fs.writeFileSync(path.join(dir, "a", "b", "opencode.exe"), "x");
    expect(findFileRecursive(dir, ["opencode.exe"], 3)).toBe(path.join(dir, "a", "b", "opencode.exe"));
    expect(findFileRecursive(dir, ["opencode.exe"], 1)).toBeNull();
    expect(findFileRecursive(dir, ["tidak-ada"])).toBeNull();
  });
});

describe("konstanta versi", () => {
  it("mengunci OpenCode 1.19.6", () => {
    expect(OPENCODE_VERSION).toBe("1.19.6");
  });
});
