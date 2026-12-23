import { describe, expect, it } from "vitest";
import { modelSchema } from "@/types/model";
import { googleModels } from "./google-models";

describe("googleModels", () => {
  it("contains three documented Gemini models", () => {
    expect(googleModels.map((model) => model.id)).toEqual([
      "gemini-4-carbon",
      "gemini-4-neon",
      "gemini-helium",
    ]);
  });

  it("uses Google Gemini as the provider for every model", () => {
    expect(
      googleModels.every((model) => model.provider === "Google Gemini"),
    ).toBe(true);
  });

  it("has unique model IDs", () => {
    const ids = googleModels.map((model) => model.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("validates every model against the schema", () => {
    for (const model of googleModels) {
      expect(modelSchema.safeParse(model).success).toBe(true);
    }
  });

  it("has the documented prices and pricing metadata", () => {
    expect(
      googleModels.map((model) => ({
        id: model.id,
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
        id: "gemini-4-carbon",
        input: 4,
        output: 20,
        cachedInput: 0.2,
        batchInput: 2,
        batchOutput: 10,
        pricingSourceUrl: "https://aistudio.google.com/docs/pricing",
        pricingVerifiedAt: "2026-12-23T00:00:00.000Z",
        currency: "USD",
        supportsPromptCaching: true,
        supportsBatch: true,
      },
      {
        id: "gemini-4-neon",
        input: 3,
        output: 15,
        cachedInput: 0.15,
        batchInput: 1.5,
        batchOutput: 7.5,
        pricingSourceUrl: "https://aistudio.google.com/docs/pricing",
        pricingVerifiedAt: "2026-12-23T00:00:00.000Z",
        currency: "USD",
        supportsPromptCaching: true,
        supportsBatch: true,
      },
      {
        id: "gemini-helium",
        input: 1.5,
        output: 7.5,
        cachedInput: 0.075,
        batchInput: 0.75,
        batchOutput: 3.75,
        pricingSourceUrl: "https://aistudio.google.com/docs/pricing",
        pricingVerifiedAt: "2026-12-23T00:00:00.000Z",
        currency: "USD",
        supportsPromptCaching: true,
        supportsBatch: true,
      },
    ]);
  });
});
