import { describe, expect, it } from "vitest";

import { createSseParser, type SseEvent } from "@/lib/opencode/sse";

describe("createSseParser", () => {
  it("merakit event yang terpotong di tengah baris", () => {
    const events: SseEvent[] = [];
    const parser = createSseParser((event) => events.push(event));
    parser.push('data: {"type":"server.conn');
    parser.push('ected"}\n\n');
    expect(events).toHaveLength(1);
    expect(events[0].data).toBe('{"type":"server.connected"}');
  });

  it("menangani CRLF, komentar, dan beberapa event sekaligus", () => {
    const events: SseEvent[] = [];
    const parser = createSseParser((event) => events.push(event));
    parser.push(": keep-alive\r\n\r\ndata: satu\r\n\r\ndata: dua\r\n\r\n");
    expect(events.map((event) => event.data)).toEqual(["satu", "dua"]);
  });

  it("menggabungkan multi-line data dan menyimpan id serta nama event", () => {
    const events: SseEvent[] = [];
    const parser = createSseParser((event) => events.push(event));
    parser.push("id: 42\nevent: pesan\ndata: baris 1\ndata: baris 2\n\n");
    expect(events).toEqual([
      { id: "42", event: "pesan", data: "baris 1\nbaris 2", retry: undefined },
    ]);
  });

  it("mengabaikan blok tanpa field data dan event kosong", () => {
    const events: SseEvent[] = [];
    const parser = createSseParser((event) => events.push(event));
    parser.push("\n\n: komentar\nevent: tanpa-data\n\n");
    expect(events).toHaveLength(0);
  });

  it("menyelesaikan baris terakhir yang belum diakhiri newline saat flush", () => {
    const events: SseEvent[] = [];
    const parser = createSseParser((event) => events.push(event));
    parser.push("retry: 1500\ndata: akhir");
    parser.flush();
    expect(events).toHaveLength(1);
    expect(events[0].data).toBe("akhir");
    expect(events[0].retry).toBe(1500);
  });

  it("membuang satu spasi pemisah setelah titik dua", () => {
    const events: SseEvent[] = [];
    const parser = createSseParser((event) => events.push(event));
    parser.push("data:no-space\n\ndata:  dua-spasi\n\n");
    expect(events.map((event) => event.data)).toEqual(["no-space", " dua-spasi"]);
  });
});
