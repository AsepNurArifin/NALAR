import type { Model, ProvidersResponse } from "@/lib/opencode/types";

export interface SelectedModel {
  providerID: string;
  modelID: string;
  name: string;
  contextLimit?: number;
}

const PREFERRED_FREE_MODELS = [
  "deepseek-v4.1-flash-free",
  "deepseek-v4-flash-free",
  "glm-5.3-flash-free",
  "minimax-m3.1-flash-free",
  "mimo-v2.5-free",
  "hy4-flash-free",
  "qwen4-max-free",
  "muse-ember-1.1-free",
];

const EXCLUDED_ID_PARTS = [
  "embed",
  "embedding",
  "whisper",
  "tts",
  "audio",
  "speech",
  "image",
  "video",
  "moderation",
  "rerank",
];

export function isFreeModel(model: Model): boolean {
  const input = model.cost?.input;
  const output = model.cost?.output;
  return input === 0 && output === 0;
}

export function isUsableChatModel(model: Model): boolean {
  return (
    model.capabilities?.toolcall === true &&
    model.capabilities?.input?.text === true &&
    model.capabilities?.output?.text === true &&
    model.status !== "deprecated"
  );
}

export function modelKey(model: Pick<Model, "providerID" | "id">): string {
  return `${model.providerID}/${model.id}`;
}

export function freeModels(providers: ProvidersResponse | null): Model[] {
  if (!providers) return [];
  const list: Model[] = [];
  for (const provider of providers.all ?? []) {
    for (const model of Object.values(provider.models ?? {})) {
      if (isFreeModel(model) && isUsableChatModel(model)) list.push(model);
    }
  }
  return list;
}

/**
 * Memilih model gratis yang layak untuk chat. Tidak pernah mengembalikan
 * model berbayar; kalau tidak ada, UI menampilkan instruksi aktivasi.
 */
export function selectFreeModel(providers: ProvidersResponse | null): SelectedModel | null {
  if (!providers) return null;
  const opencode = (providers.all ?? []).find((provider) => provider.id === "opencode");
  if (!opencode) return null;

  const candidates = Object.values(opencode.models ?? {}).filter(
    (model) =>
      isFreeModel(model) &&
      isUsableChatModel(model) &&
      !EXCLUDED_ID_PARTS.some((part) => model.id.toLowerCase().includes(part)),
  );

  if (candidates.length === 0) return null;

  const rank = (model: Model) => {
    const preferred = PREFERRED_FREE_MODELS.indexOf(model.id);
    if (preferred !== -1) return preferred;
    const freeSuffix = model.id.endsWith("-free") ? 100 : 200;
    return freeSuffix + (model.id.includes("flash") ? 0 : 10);
  };

  const chosen = [...candidates].sort((a, b) => rank(a) - rank(b))[0];
  return {
    providerID: chosen.providerID,
    modelID: chosen.id,
    name: chosen.name,
    contextLimit: chosen.limit?.context,
  };
}

export function modelLabel(selected: SelectedModel | null): string {
  if (!selected) return "Belum ada model gratis";
  return selected.name;
}
