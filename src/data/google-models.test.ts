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
        apiModelIdStatus: model.apiModelIdStatus,
        input: model.inputPricePerMillionTokens,
        output: model.outputPricePerMillionTokens,
        cachedInput: model.cachedInputPricePerMillionTokens,
        cachedInputPricingStatus: model.cachedInputPricingStatus,
        batchInput: model.batchInputPricePerMillionTokens,
        batchOutput: model.batchOutputPricePerMillionTokens,
        batchCachedInput: model.batchCachedInputPricePerMillionTokens,
        pricingSourceUrl: model.pricingSourceUrl,
        pricingVerifiedAt: model.pricingVerifiedAt,
        currency: model.currency,
        supportsPromptCaching: model.supportsPromptCaching,
        supportsBatch: model.supportsBatch,
      })),
    ).toEqual([
      {
        id: "gemini-4-carbon",
        apiModelIdStatus: "verified",
        input: 4,
        output: 20,
        cachedInput: 0.2,
        cachedInputPricingStatus: "implicit-only",
        batchInput: 2,
        batchOutput: 10,
        batchCachedInput: 0.1,
        pricingSourceUrl: "https://aistudio.google.com/docs/pricing",
        pricingVerifiedAt: "2026-12-24T00:00:00.000Z",
        currency: "USD",
        supportsPromptCaching: true,
        supportsBatch: true,
      },
      {
        id: "gemini-4-neon",
        apiModelIdStatus: "verified",
        input: 3,
        output: 15,
        cachedInput: 0.15,
        cachedInputPricingStatus: "implicit-only",
        batchInput: 1.5,
        batchOutput: 7.5,
        batchCachedInput: 0.075,
        pricingSourceUrl: "https://aistudio.google.com/docs/pricing",
        pricingVerifiedAt: "2026-12-24T00:00:00.000Z",
        currency: "USD",
        supportsPromptCaching: true,
        supportsBatch: true,
      },
      {
        id: "gemini-helium",
        apiModelIdStatus: "verified",
        input: 1.5,
        output: 7.5,
        cachedInput: 0.075,
        cachedInputPricingStatus: "implicit-only",
        batchInput: 0.75,
        batchOutput: 3.75,
        batchCachedInput: 0.0375,
        pricingSourceUrl: "https://aistudio.google.com/docs/pricing",
        pricingVerifiedAt: "2026-12-24T00:00:00.000Z",
        currency: "USD",
        supportsPromptCaching: true,
        supportsBatch: true,
      },
    ]);
  });

  it("records service-tier prices and the effective Gemini 4 cache-write change", () => {
    for (const model of googleModels) {
      expect(model.pricingModifiers).toContainEqual(
        expect.objectContaining({
          name: "Flex tier",
          multiplier: 0.5,
        }),
      );
      expect(model.pricingModifiers).toContainEqual(
        expect.objectContaining({
          name: "Priority tier",
          multiplier: 1.8,
        }),
      );
      expect(model.pricingModifiers).toContainEqual(
        expect.objectContaining({
          name: "Gemini 4 cache-write pricing change",
          multiplier: 1.25,
          effectiveFrom: "2027-01-12",
          ttlMinutes: 5,
        }),
      );
    }
    expect(googleModels[2].pricingModifiers).toContainEqual(
      expect.objectContaining({ name: "Free tier", multiplier: 0 }),
    );
  });
});
