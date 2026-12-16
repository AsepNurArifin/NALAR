import { afterEach, describe, expect, it, vi } from "vitest";

import {
  OpenCodeClient,
  OpenCodeError,
  base64Utf8,
  basicAuthHeader,
  isLoopbackHost,
  normalizeOpenCodeUrl,
} from "@/lib/opencode/client";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("normalizeOpenCodeUrl", () => {
  it("menerima loopback dengan atau tanpa skema dan merapikan garis miring", () => {
    expect(normalizeOpenCodeUrl("127.0.0.1:4097")).toBe("http://127.0.0.1:4097");
    expect(normalizeOpenCodeUrl(" http://127.0.0.1:4097/ ")).toBe("http://127.0.0.1:4097");
    expect(normalizeOpenCodeUrl("http://localhost:4097")).toBe("http://localhost:4097");
    expect(normalizeOpenCodeUrl("http://[::1]:4097")).toBe("http://[::1]:4097");
  });

  it("menolak alamat kosong, non-loopback, kredensial, dan path", () => {
    const invalid = (value: string) => {
      try {
        normalizeOpenCodeUrl(value);
        return false;
      } catch (error) {
        return error instanceof OpenCodeError && error.kind === "invalid";
      }
    };
    expect(invalid("")).toBe(true);
    expect(invalid("https://contoh.com")).toBe(true);
    expect(invalid("http://192.168.1.5:4097")).toBe(true);
    expect(invalid("http://user:pass@127.0.0.1:4097")).toBe(true);
    expect(invalid("http://127.0.0.1:4097/session")).toBe(true);
    expect(invalid("http://127.0.0.1:4097?x=1")).toBe(true);
    expect(invalid("ftp://127.0.0.1")).toBe(true);
  });

  it("mengenali host loopback", () => {
    expect(isLoopbackHost("127.0.0.1")).toBe(true);
    expect(isLoopbackHost("localhost")).toBe(true);
    expect(isLoopbackHost("[::1]")).toBe(true);
    expect(isLoopbackHost("127.0.0.2")).toBe(false);
    expect(isLoopbackHost("localhost.evil.com")).toBe(false);
  });
});

describe("basicAuthHeader", () => {
  it("meng-encode kredensial sebagai Basic base64 UTF-8", () => {
    const header = basicAuthHeader("opencode", "rahasia");
    expect(header).toBe(`Basic ${btoa("opencode:rahasia")}`);
    expect(atob(header.slice(6))).toBe("opencode:rahasia");
  });

  it("mendukung karakter non-ASCII", () => {
    expect(base64Utf8("é")).toBe(btoa(String.fromCharCode(0xc3, 0xa9)));
    const header = basicAuthHeader("opencode", "sandi-é");
    const decoded = new TextDecoder().decode(
      Uint8Array.from(atob(header.slice(6)), (char) => char.charCodeAt(0)),
    );
    expect(decoded).toBe("opencode:sandi-é");
  });
});

describe("OpenCodeClient", () => {
  it("mengirim header Authorization dan menerima JSON", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe("http://127.0.0.1:4097/global/health");
      expect(new Headers(init?.headers).get("Authorization")).toBe(basicAuthHeader("opencode", "pw"));
      return new Response(JSON.stringify({ healthy: true, version: "1.19.6" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    const client = new OpenCodeClient("127.0.0.1:4097", "pw");
    await expect(client.health()).resolves.toEqual({ healthy: true, version: "1.19.6" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("mengembalikan undefined untuk balasan 204", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(null, { status: 204 })),
    );
    const client = new OpenCodeClient("http://127.0.0.1:4097", "pw");
    await expect(
      client.promptAsync("ses_1", { parts: [{ type: "text", text: "Halo" }] }),
    ).resolves.toBeUndefined();
  });

  it("memetakan status HTTP menjadi jenis error yang tepat", async () => {
    for (const [status, kind] of [
      [401, "unauthorized"],
      [403, "forbidden"],
      [404, "not_found"],
      [409, "busy"],
      [500, "server"],
      [422, "invalid"],
    ] as const) {
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => new Response(JSON.stringify({ message: "pesan" }), { status })),
      );
      const client = new OpenCodeClient("http://127.0.0.1:4097", "pw");
      await expect(client.agents()).rejects.toMatchObject({
        name: "OpenCodeError",
        kind,
        status,
        message: "pesan",
      });
    }
  });

  it("mengubah kegagalan jaringan menjadi error network", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Failed to fetch");
      }),
    );
    const client = new OpenCodeClient("http://127.0.0.1:4097", "pw");
    await expect(client.health()).rejects.toMatchObject({ kind: "network" });
  });

  it("menyaring sesi anak dari daftar sesi", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify([
            { id: "ses_1", time: { created: 1, updated: 2 } },
            { id: "ses_2", parentID: "ses_1", time: { created: 1, updated: 2 } },
          ]),
          { status: 200 },
        ),
      ),
    );
    const client = new OpenCodeClient("http://127.0.0.1:4097", "pw");
    const sessions = await client.sessions();
    expect(sessions.map((session) => session.id)).toEqual(["ses_1"]);
  });

  it("mengirim balasan izin dan pertanyaan dengan bentuk yang benar", async () => {
    const calls: Array<{ url: string; body: unknown }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        calls.push({ url: String(input), body: JSON.parse(String(init?.body ?? "null")) });
        return new Response("true", { status: 200 });
      }),
    );
    const client = new OpenCodeClient("http://127.0.0.1:4097", "pw");
    await client.replyPermission("per_1", "once");
    await client.replyPermission("per_2", "reject", "Tidak perlu");
    await client.replyQuestion("que_1", [["Pilihan A"]]);
    await client.rejectQuestion("que_2");
    expect(calls).toEqual([
      { url: "http://127.0.0.1:4097/permission/per_1/reply", body: { reply: "once" } },
      {
        url: "http://127.0.0.1:4097/permission/per_2/reply",
        body: { reply: "reject", message: "Tidak perlu" },
      },
      {
        url: "http://127.0.0.1:4097/question/que_1/reply",
        body: { answers: [["Pilihan A"]] },
      },
      { url: "http://127.0.0.1:4097/question/que_2/reject", body: null },
    ]);
  });
});
