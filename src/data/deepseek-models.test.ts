import { describe, expect, it } from "vitest";
import { modelSchema } from "@/types/model";
import { deepseekModels } from "./deepseek-models";

describe("deepseekModels", () => {
  it("contains the two currently documented DeepSeek API models", () => {
    expect(deepseekModels.map((model) => model.id)).toEqual([
      "deepseek-flash",
      "deepseek-v4-pro",
    ]);
  });

  it("uses DeepSeek as the provider for every model", () => {
    expect(
      deepseekModels.every((model) => model.provider === "DeepSeek"),
    ).toBe(true);
  });

  it("has unique model IDs", () => {
    const ids = deepseekModels.map((model) => model.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("validates every model against the schema", () => {
    for (const model of deepseekModels) {
      expect(modelSchema.safeParse(model).success).toBe(true);
    }
  });

  it("uses documented peak rates, cache-hit prices, and capability metadata", () => {
    expect(
      deepseekModels.map((model) => ({
        id: model.id,
        name: model.name,
        qualityTier: model.qualityTier,
        input: model.inputPricePerMillionTokens,
        output: model.outputPricePerMillionTokens,
        cachedInput: model.cachedInputPricePerMillionTokens,
        batchInput: model.batchInputPricePerMillionTokens,
        batchOutput: model.batchOutputPricePerMillionTokens,
        pricingSourceUrl: model.pricingSourceUrl,
        pricingVerifiedAt: model.pricingVerifiedAt,
        currency: model.currency,
        supportsPromptCaching: model.supportsPromptCaching,
        supportsBatch: model.supportsBatch,
      })),
    ).toEqual([
      {
        id: "deepseek-flash",
        name: "DeepSeek V4.1 Flash 1214",
        qualityTier: "standard",
        input: 0.3,
        output: 1.2,
        cachedInput: 0.006,
        batchInput: undefined,
        batchOutput: undefined,
        pricingSourceUrl: "https://api-docs.deepseek.com/quick_start/pricing/",
        pricingVerifiedAt: "2026-12-23T00:00:00.000Z",
        currency: "USD",
        supportsPromptCaching: true,
        supportsBatch: false,
      },
      {
        id: "deepseek-v4-pro",
        name: "DeepSeek V4 Pro 0813",
        qualityTier: "high",
        input: 1.32,
        output: 3.96,
        cachedInput: 0.044,
        batchInput: undefined,
        batchOutput: undefined,
        pricingSourceUrl: "https://api-docs.deepseek.com/quick_start/pricing/",
        pricingVerifiedAt: "2026-12-23T00:00:00.000Z",
        currency: "USD",
        supportsPromptCaching: true,
        supportsBatch: false,
      },
    ]);
  });
});
