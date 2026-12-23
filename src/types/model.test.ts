import { describe, expect, it } from "vitest";
import { modelSchema } from "./model";

const validModel = {
  id: "test-model",
  name: "Test model",
  provider: "OpenAI",
  qualityTier: "standard",
  inputPricePerMillionTokens: 0,
  outputPricePerMillionTokens: 0,
  pricingSourceUrl: "https://provider.example/pricing",
  pricingVerifiedAt: "2026-12-23T00:00:00.000Z",
  currency: "USD",
  supportsPromptCaching: true,
  supportsBatch: false,
};

describe("modelSchema", () => {
  it("accepts valid model data", () => {
    expect(modelSchema.safeParse(validModel).success).toBe(true);
  });

  it.each([
    ["negative input price", { inputPricePerMillionTokens: -0.01 }],
    ["negative output price", { outputPricePerMillionTokens: -0.01 }],
    ["infinite input price", { inputPricePerMillionTokens: Number.POSITIVE_INFINITY }],
    ["infinite output price", { outputPricePerMillionTokens: Number.POSITIVE_INFINITY }],
    ["NaN input price", { inputPricePerMillionTokens: Number.NaN }],
    ["NaN output price", { outputPricePerMillionTokens: Number.NaN }],
    ["unsupported provider", { provider: "Unsupported" }],
    ["unsupported quality tier", { qualityTier: "premium" }],
    ["invalid pricing source URL", { pricingSourceUrl: "not-a-url" }],
    ["valid HTTP pricing source URL", { pricingSourceUrl: "http://provider.example/pricing" }],
    ["invalid pricing verification date", { pricingVerifiedAt: "not-a-date" }],
    ["impossible pricing verification date", { pricingVerifiedAt: "2026-02-30T00:00:00.000Z" }],
    ["unsupported currency", { currency: "EUR" }],
  ])("rejects %s", (_description, invalidFields) => {
    expect(modelSchema.safeParse({ ...validModel, ...invalidFields }).success).toBe(
      false,
    );
  });
});
