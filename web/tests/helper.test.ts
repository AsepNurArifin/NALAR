import { afterEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULT_HELPER_URL,
  HELPER_PORTS,
  HelperError,
  discoverHelper,
  getHelperStatus,
  listWorkspaceFiles,
  normalizeHelperUrl,
  probeHelper,
} from "@/lib/helper";
import { basicAuthHeader } from "@/lib/opencode/client";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("normalizeHelperUrl", () => {
  it("menerima loopback dan menormalkan localhost ke 127.0.0.1", () => {
    expect(normalizeHelperUrl("127.0.0.1:4097")).toBe("http://127.0.0.1:4097");
    expect(normalizeHelperUrl("http://localhost:4097/")).toBe("http://127.0.0.1:4097");
    expect(normalizeHelperUrl("http://[::1]:4097")).toBe("http://127.0.0.1:4097");
    expect(normalizeHelperUrl(" https://127.0.0.1:4097 ")).toBe("https://127.0.0.1:4097");
  });

  it("menolak alamat yang bukan helper lokal", () => {
    for (const value of [
      "",
      "https://contoh.com",
      "http://192.168.0.2:4097",
      "http://127.0.0.1:4097/status",
      "http://127.0.0.1:4097/?x=1",
      "http://127.0.0.1:4097/#a",
    ]) {
      expect(() => normalizeHelperUrl(value)).toThrow(HelperError);
    }
  });
});

describe("probeHelper & discoverHelper", () => {
  it("mengenali /health helper yang sah", async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL) =>
      new Response(
        JSON.stringify({ ok: true, service: "web-opencode-helper", version: "0.1.0" }),
        { status: 200 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(probeHelper(DEFAULT_HELPER_URL)).resolves.toEqual({
      ok: true,
      service: "web-opencode-helper",
      version: "0.1.0",
    });
    expect(String(fetchMock.mock.calls[0][0])).toBe("http://127.0.0.1:4097/health");
  });

  it("menolak layanan lain, status gagal, dan gangguan jaringan", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ ok: true, service: "lain" }))),
    );
    await expect(probeHelper(DEFAULT_HELPER_URL)).resolves.toBeNull();

    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 500 })));
    await expect(probeHelper(DEFAULT_HELPER_URL)).resolves.toBeNull();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("offline");
      }),
    );
    await expect(probeHelper(DEFAULT_HELPER_URL)).resolves.toBeNull();
  });

  it("memindai semua port yang lazim dan memilih helper pertama yang menjawab", async () => {
    const probed: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        probed.push(url);
        if (url === "http://127.0.0.1:4099/health") {
          return new Response(
            JSON.stringify({ ok: true, service: "web-opencode-helper", version: "0.1.0" }),
          );
        }
        throw new TypeError("offline");
      }),
    );
    const found = await discoverHelper();
    expect(found?.url).toBe("http://127.0.0.1:4099");
    expect(HELPER_PORTS).toContain(4099);
    expect(probed).toHaveLength(HELPER_PORTS.length);
  });

  it("mengembalikan null bila tidak ada helper", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("offline");
      }),
    );
    await expect(discoverHelper()).resolves.toBeNull();
  });
});

describe("permintaan berpassword ke helper", () => {
  it("mengirim Basic auth dan membaca status", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("http://127.0.0.1:4097/status");
      expect(new Headers(init?.headers).get("Authorization")).toBe(
        basicAuthHeader("opencode", "rahasia"),
      );
      return new Response(
        JSON.stringify({ ok: true, service: "web-opencode-helper", version: "0.1.0" }),
        { status: 200 },
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    const status = await getHelperStatus("http://localhost:4097", "rahasia");
    expect(status.ok).toBe(true);
  });

  it("membedakan 401 dan penolakan lain", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    await expect(getHelperStatus(DEFAULT_HELPER_URL, "salah")).rejects.toMatchObject({
      kind: "unauthorized",
      status: 401,
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "Asal tidak diizinkan." }), { status: 403 })),
    );
    await expect(getHelperStatus(DEFAULT_HELPER_URL, "pw")).rejects.toMatchObject({
      kind: "rejected",
      status: 403,
      message: "Asal tidak diizinkan.",
    });
  });

  it("mengubah kegagalan jaringan menjadi HelperError offline", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    await expect(getHelperStatus(DEFAULT_HELPER_URL, "pw")).rejects.toMatchObject({
      kind: "offline",
    });
  });

  it("menyusun query /files dengan since dan limit", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      expect(String(input)).toBe("http://127.0.0.1:4097/files?since=1234&limit=5");
      return new Response(JSON.stringify({ files: [], truncated: false }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      listWorkspaceFiles(DEFAULT_HELPER_URL, "pw", { since: 1234, limit: 5 }),
    ).resolves.toEqual({ files: [], truncated: false });
  });
});
