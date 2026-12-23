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
  it("accepts valid optional pricing fields", () => {
    expect(
      modelSchema.safeParse({
        ...validModel,
        cachedInputPricePerMillionTokens: 0,
        cacheWritePricePerMillionTokens: 0,
        cacheWrite1HourPricePerMillionTokens: 0,
        cacheReadPricePerMillionTokens: 0,
        batchInputPricePerMillionTokens: 0,
        batchOutputPricePerMillionTokens: 0,
      }).success,
    ).toBe(true);
  });

  it("accepts model data without optional pricing fields", () => {
    expect(modelSchema.safeParse(validModel).success).toBe(true);
  });

  it.each([
    ["negative input price", { inputPricePerMillionTokens: -0.01 }],
    ["negative output price", { outputPricePerMillionTokens: -0.01 }],
    ["negative cached input price", { cachedInputPricePerMillionTokens: -0.01 }],
    ["negative cache write price", { cacheWritePricePerMillionTokens: -0.01 }],
    ["negative one-hour cache write price", { cacheWrite1HourPricePerMillionTokens: -0.01 }],
    ["negative cache read price", { cacheReadPricePerMillionTokens: -0.01 }],
    ["negative batch input price", { batchInputPricePerMillionTokens: -0.01 }],
    ["negative batch output price", { batchOutputPricePerMillionTokens: -0.01 }],
    ["infinite input price", { inputPricePerMillionTokens: Number.POSITIVE_INFINITY }],
    ["infinite output price", { outputPricePerMillionTokens: Number.POSITIVE_INFINITY }],
    ["infinite cached input price", { cachedInputPricePerMillionTokens: Number.POSITIVE_INFINITY }],
    ["infinite cache write price", { cacheWritePricePerMillionTokens: Number.POSITIVE_INFINITY }],
    ["infinite one-hour cache write price", { cacheWrite1HourPricePerMillionTokens: Number.POSITIVE_INFINITY }],
    ["infinite cache read price", { cacheReadPricePerMillionTokens: Number.POSITIVE_INFINITY }],
    ["infinite batch input price", { batchInputPricePerMillionTokens: Number.POSITIVE_INFINITY }],
    ["infinite batch output price", { batchOutputPricePerMillionTokens: Number.POSITIVE_INFINITY }],
    ["NaN input price", { inputPricePerMillionTokens: Number.NaN }],
    ["NaN output price", { outputPricePerMillionTokens: Number.NaN }],
    ["NaN cached input price", { cachedInputPricePerMillionTokens: Number.NaN }],
    ["NaN cache write price", { cacheWritePricePerMillionTokens: Number.NaN }],
    ["NaN one-hour cache write price", { cacheWrite1HourPricePerMillionTokens: Number.NaN }],
    ["NaN cache read price", { cacheReadPricePerMillionTokens: Number.NaN }],
    ["NaN batch input price", { batchInputPricePerMillionTokens: Number.NaN }],
    ["NaN batch output price", { batchOutputPricePerMillionTokens: Number.NaN }],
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
