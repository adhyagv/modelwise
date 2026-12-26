import { describe, expect, it } from "vitest";
import { modelSchema } from "@/types/model";
import { openWeightModels } from "./open-weight-models";

describe("openWeightModels", () => {
  it("contains three documented Together AI serverless models", () => {
    expect(openWeightModels).toHaveLength(3);
    expect(openWeightModels.map((model) => model.id)).toEqual([
      "Qwen/Qwen3.5-9B",
      "zai-org/GLM-5.3-Flash",
      "zai-org/GLM-5.3",
    ]);
  });

  it("has unique API model IDs", () => {
    const ids = openWeightModels.map((model) => model.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("uses the existing hosted open-weight provider category", () => {
    expect(
      openWeightModels.every(
        (model) => model.provider === "Hosted open-weight models",
      ),
    ).toBe(true);
  });

  it("validates every model against the schema", () => {
    for (const model of openWeightModels) {
      expect(modelSchema.safeParse(model).success).toBe(true);
    }
  });

  it("records documented prices, cache support, batch rates, and host names", () => {
    expect(
      openWeightModels.map((model) => ({
        id: model.id,
        name: model.name,
        apiModelIdStatus: model.apiModelIdStatus,
        qualityTier: model.qualityTier,
        input: model.inputPricePerMillionTokens,
        output: model.outputPricePerMillionTokens,
        cachedInput: model.cachedInputPricePerMillionTokens,
        cachedInputPricingStatus: model.cachedInputPricingStatus,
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
        id: "Qwen/Qwen3.5-9B",
        name: "Together AI - Qwen3.5 9B",
        apiModelIdStatus: "verified",
        qualityTier: "low",
        input: 0.17,
        output: 0.25,
        cachedInput: undefined,
        cachedInputPricingStatus: "standard-rate",
        batchInput: 0.17,
        batchOutput: 0.25,
        pricingSourceUrl: "https://docs.together.ai/docs/serverless/models",
        pricingVerifiedAt: "2026-12-24T00:00:00.000Z",
        currency: "USD",
        supportsPromptCaching: true,
        supportsBatch: "unknown",
      },
      {
        id: "zai-org/GLM-5.3-Flash",
        name: "Together AI - GLM-5.3 Flash",
        apiModelIdStatus: "verified",
        qualityTier: "standard",
        input: 0.15,
        output: 0.5,
        cachedInput: 0.03,
        cachedInputPricingStatus: "documented-discount",
        batchInput: 0.15,
        batchOutput: 0.5,
        pricingSourceUrl: "https://docs.together.ai/docs/glm-5.3-quickstart",
        pricingVerifiedAt: "2026-12-24T00:00:00.000Z",
        currency: "USD",
        supportsPromptCaching: true,
        supportsBatch: "unknown",
      },
      {
        id: "zai-org/GLM-5.3",
        name: "Together AI - GLM-5.3",
        apiModelIdStatus: "verified",
        qualityTier: "high",
        input: 1.26,
        output: 3.96,
        cachedInput: 0.234,
        cachedInputPricingStatus: "documented-discount",
        batchInput: 1.26,
        batchOutput: 3.96,
        pricingSourceUrl: "https://docs.together.ai/docs/glm-5.3-quickstart",
        pricingVerifiedAt: "2026-12-24T00:00:00.000Z",
        currency: "USD",
        supportsPromptCaching: true,
        supportsBatch: "unknown",
      },
    ]);
  });

  it("marks undocumented Batch support unknown and records Together's US-only GLM surcharge", () => {
    for (const model of openWeightModels) {
      expect(model.supportsBatch).toBe("unknown");
    }
    expect(openWeightModels[0].supportsPromptCaching).toBe(true);
    expect(openWeightModels[0].cachedInputPricePerMillionTokens).toBeUndefined();
    for (const model of openWeightModels.slice(1)) {
      expect(model.pricingModifiers).toContainEqual(
        expect.objectContaining({
          name: "Together AI US-only inference",
          multiplier: 1.25,
        }),
      );
    }
  });
});
