import { describe, expect, it } from "vitest";
import { modelSchema } from "@/types/model";
import { anthropicModels } from "./anthropic-models";
import { deepseekModels } from "./deepseek-models";
import { googleModels } from "./google-models";
import {
  allModels,
  getModelById,
  getModelsByProvider,
  getModelsByQualityTier,
} from "./model-registry";
import { mistralModels } from "./mistral-models";
import { openWeightModels } from "./open-weight-models";
import { openAIModels } from "./models";

describe("model registry", () => {
  it("includes all six provider catalogues and is non-empty", () => {
    expect(allModels).toEqual([
      ...openAIModels,
      ...anthropicModels,
      ...googleModels,
      ...mistralModels,
      ...deepseekModels,
      ...openWeightModels,
    ]);
    expect(allModels.length).toBeGreaterThan(0);
  });

  it("contains unique model IDs across catalogues", () => {
    const ids = allModels.map((model) => model.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("validates every registered model against the shared schema", () => {
    for (const model of allModels) {
      expect(modelSchema.safeParse(model).success).toBe(true);
    }
  });

  it("looks up models by ID and returns undefined for unknown IDs", () => {
    expect(getModelById("gpt-6.3-astra")).toEqual(openAIModels[0]);
    expect(getModelById("unknown-model")).toBeUndefined();
  });

  it("filters models by provider and returns an empty result for unknown providers", () => {
    expect(getModelsByProvider("OpenAI")).toEqual(openAIModels);
    expect(getModelsByProvider("Unknown provider")).toEqual([]);
  });

  it("filters models by quality tier and returns an empty result for unknown tiers", () => {
    expect(getModelsByQualityTier("low").map((model) => model.id)).toEqual([
      "gpt-6-luna",
      "claude-haiku-5-5",
      "gemini-helium",
      "ministral-3b-instruct-2512",
      "Qwen/Qwen3.5-9B",
    ]);
    expect(getModelsByQualityTier("unknown tier")).toEqual([]);
  });
});
