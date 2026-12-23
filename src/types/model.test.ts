import { describe, expect, it } from "vitest";
import { modelSchema } from "./model";

const validModel = {
  id: "test-model",
  name: "Test model",
  provider: "OpenAI",
  qualityTier: "standard",
  inputPricePerMillionTokens: 0,
  outputPricePerMillionTokens: 0,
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
  ])("rejects %s", (_description, invalidFields) => {
    expect(modelSchema.safeParse({ ...validModel, ...invalidFields }).success).toBe(
      false,
    );
  });
});
