import { describe, expect, it } from "vitest";

import {
  freeModels,
  isFreeModel,
  isUsableChatModel,
  modelKey,
  modelLabel,
  selectFreeModel,
} from "@/lib/opencode/models";
import type { Model, Provider, ProvidersResponse } from "@/lib/opencode/types";

function model(id: string, overrides: Partial<Model> = {}, providerID = "opencode"): Model {
  return {
    id,
    providerID,
    name: `Model ${id}`,
    capabilities: {
      temperature: true,
      reasoning: true,
      attachment: true,
      toolcall: true,
      input: { text: true, audio: false, image: false, video: false, pdf: true },
      output: { text: true, audio: false, image: false, video: false, pdf: false },
    },
    cost: { input: 0, output: 0 },
    limit: { context: 128_000, output: 16_000 },
    status: "active",
    ...overrides,
  };
}

function provider(id: string, models: Model[]): Provider {
  return {
    id,
    name: id,
    source: "api",
    models: Object.fromEntries(models.map((item) => [item.id, item])),
  };
}

function providers(...list: Provider[]): ProvidersResponse {
  return {
    all: list,
    default: {},
    connected: list.map((item) => item.id),
  };
}

describe("isFreeModel & isUsableChatModel", () => {
  it("hanya model biaya nol yang dianggap gratis", () => {
    expect(isFreeModel(model("a"))).toBe(true);
    expect(isFreeModel(model("b", { cost: { input: 0.1, output: 0 } }))).toBe(false);
    expect(isFreeModel(model("c", { cost: { input: 0, output: 0.2 } }))).toBe(false);
  });

  it("membutuhkan toolcall, input/output teks, dan tidak deprecated", () => {
    expect(isUsableChatModel(model("a"))).toBe(true);
    expect(
      isUsableChatModel(
        model("b", {
          capabilities: {
            ...model("x").capabilities,
            toolcall: false,
          },
        }),
      ),
    ).toBe(false);
    expect(isUsableChatModel(model("c", { status: "deprecated" }))).toBe(false);
  });
});

describe("selectFreeModel", () => {
  it("mengutamakan deepseek-v4.1-flash-free dari penyedia opencode", () => {
    const response = providers(
      provider("opencode", [
        model("model-gratis-lain-free", { name: "Lain" }),
        model("deepseek-v4.1-flash-free", { name: "DeepSeek V4.1 Flash Free" }),
      ]),
      provider("anthropic", [model("claude", {}, "anthropic")]),
    );
    expect(selectFreeModel(response)).toEqual({
      providerID: "opencode",
      modelID: "deepseek-v4.1-flash-free",
      name: "DeepSeek V4.1 Flash Free",
      contextLimit: 128_000,
    });
  });

  it("tidak pernah memilih model berbayar, deprecated, non-toolcall, atau non-opencode", () => {
    const response = providers(
      provider("anthropic", [model("claude-free-ish", { name: "Claude" }, "anthropic")]),
      provider("opencode", [
        model("deepseek-v4.1-flash-free", { status: "deprecated" }),
        model("model-berbayar", { cost: { input: 1, output: 2 } }),
        model("tanpa-tool", {
          capabilities: { ...model("x").capabilities, toolcall: false },
        }),
        model("embedding-free"),
      ]),
    );
    expect(selectFreeModel(response)).toBeNull();
  });

  it("jatuh ke model gratis lain yang layak", () => {
    const response = providers(
      provider("opencode", [
        model("embedding-free"),
        model("lain-biasa-free", { name: "Lain Biasa" }),
        model("lain-flash-free", { name: "Lain Flash" }),
      ]),
    );
    expect(selectFreeModel(response)?.modelID).toBe("lain-flash-free");

    const urutanPilihan = providers(
      provider("opencode", [
        model("qwen4-max-free", { name: "Qwen Max" }),
        model("glm-5.3-flash-free", { name: "GLM Flash" }),
      ]),
    );
    expect(selectFreeModel(urutanPilihan)?.modelID).toBe("glm-5.3-flash-free");
  });

  it("mengembalikan null bila data penyedia belum ada", () => {
    expect(selectFreeModel(null)).toBeNull();
    expect(selectFreeModel(providers())).toBeNull();
  });
});

describe("util model", () => {
  it("mengumpulkan semua model gratis yang bisa dipakai", () => {
    const response = providers(
      provider("opencode", [model("a"), model("b", { cost: { input: 1, output: 1 } })]),
      provider("lain", [model("c", {}, "lain"), model("d", { status: "deprecated" }, "lain")]),
    );
    expect(freeModels(response).map(modelKey)).toEqual(["opencode/a", "lain/c"]);
    expect(freeModels(null)).toEqual([]);
  });

  it("memberi label model", () => {
    expect(modelLabel(null)).toBe("Belum ada model gratis");
    expect(
      modelLabel({ providerID: "opencode", modelID: "x", name: "Model X" }),
    ).toBe("Model X");
  });
});
