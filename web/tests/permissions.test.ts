import { describe, expect, it } from "vitest";

import {
  describePermission,
  describeTool,
  toolSubject,
} from "@/lib/opencode/permissions";
import type { PermissionRequest, ToolPart } from "@/lib/opencode/types";

function request(overrides: Partial<PermissionRequest> = {}): PermissionRequest {
  return {
    id: "per_1",
    sessionID: "ses_1",
    permission: "bash",
    patterns: ["python olah.py"],
    metadata: {},
    always: ["python *"],
    ...overrides,
  };
}

describe("describePermission", () => {
  it("menjelaskan perintah bash sebagai risiko tinggi dengan opsi selalu", () => {
    const copy = describePermission(request());
    expect(copy.title).toContain("menjalankan perintah");
    expect(copy.risk).toBe("high");
    expect(copy.subjectLabel).toBe("Perintah");
    expect(copy.subjects).toEqual(["python olah.py"]);
    expect(copy.allowOnce).toBe("Izinkan sekali");
    expect(copy.allowAlways).toBeTruthy();
    expect(copy.reject).toBe("Tolak");
  });

  it("menyembunyikan opsi selalu bila server tidak mengizinkan", () => {
    const copy = describePermission(request({ permission: "edit", patterns: [], always: [] }));
    expect(copy.risk).toBe("medium");
    expect(copy.subjects).toEqual(["(tanpa detail)"]);
    expect(copy.allowAlways).toBe("");
  });

  it("memperingatkan akses folder luar dan internet", () => {
    const external = describePermission(request({ permission: "external_directory" }));
    expect(external.risk).toBe("high");
    expect(external.description).toContain("di luar folder Nalar");
    const web = describePermission(request({ permission: "webfetch" }));
    expect(web.risk).toBe("medium");
    expect(web.title).toContain("membuka internet");
  });

  it("menganggap baca file sebagai risiko rendah", () => {
    const read = describePermission(request({ permission: "read", patterns: ["outputs/a.csv"] }));
    expect(read.risk).toBe("low");
    expect(read.description).toContain("tidak mengubah");
  });

  it("menangani jenis izin yang tidak dikenal", () => {
    const copy = describePermission(request({ permission: "mcp_aneh" }));
    expect(copy.title).toContain("mcp_aneh");
    expect(copy.risk).toBe("medium");
  });
});

describe("describeTool", () => {
  it("memberi label bahasa Indonesia dan ikon", () => {
    expect(describeTool("bash")).toEqual({ label: "Menjalankan perintah", icon: "terminal" });
    expect(describeTool("edit").label).toBe("Mengubah file");
    expect(describeTool("tool-baru")).toEqual({
      label: "Menjalankan tool-baru",
      icon: "wrench",
    });
  });
});

describe("toolSubject", () => {
  function part(input: Record<string, unknown>): ToolPart {
    return {
      id: "prt_1",
      sessionID: "ses_1",
      messageID: "msg_1",
      type: "tool",
      callID: "call_1",
      tool: "bash",
      state: { status: "running", input, time: { start: 1 } },
    };
  }

  it("memilih detail paling relevan secara berurutan", () => {
    expect(
      toolSubject(part({ description: "Menjalankan skrip", command: "python x.py", path: "a" })),
    ).toBe("python x.py");
    expect(toolSubject(part({ filePath: "outputs/a.xlsx", description: "x" }))).toBe(
      "outputs/a.xlsx",
    );
    expect(toolSubject(part({ url: "https://contoh.com", query: "x" }))).toBe(
      "https://contoh.com",
    );
    expect(toolSubject(part({ deskripsi: "tidak dikenal" }))).toBeNull();
    expect(toolSubject(part({ command: "   " }))).toBeNull();
  });
});
