import { describe, expect, it } from "vitest";
import { modelSchema } from "@/types/model";
import { mistralModels } from "./mistral-models";

describe("mistralModels", () => {
  it("contains three documented Mistral models", () => {
    expect(mistralModels.map((model) => model.id)).toEqual([
      "mistral-large-4-0-8",
      "mistral-small-2603",
      "ministral-3b-instruct-2512",
    ]);
  });

  it("uses Mistral as the provider for every model", () => {
    expect(
      mistralModels.every((model) => model.provider === "Mistral"),
    ).toBe(true);
  });

  it("has unique model IDs", () => {
    const ids = mistralModels.map((model) => model.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("validates every model against the schema", () => {
    for (const model of mistralModels) {
      expect(modelSchema.safeParse(model).success).toBe(true);
    }
  });

  it("uses documented prices and pricing metadata", () => {
    expect(
      mistralModels.map((model) => ({
        id: model.id,
        apiModelIdStatus: model.apiModelIdStatus,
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
        id: "mistral-large-4-0-8",
        apiModelIdStatus: "needs-review",
        input: 0.7,
        output: 2.1,
        cachedInput: 0.07,
        cachedInputPricingStatus: "documented-discount",
        batchInput: 0.35,
        batchOutput: 1.05,
        pricingSourceUrl: "https://docs.mistral.ai/inference/pricing",
        pricingVerifiedAt: "2026-12-24T00:00:00.000Z",
        currency: "USD",
        supportsPromptCaching: true,
        supportsBatch: true,
      },
      {
        id: "mistral-small-2603",
        apiModelIdStatus: "needs-review",
        input: 0.15,
        output: 0.6,
        cachedInput: undefined,
        cachedInputPricingStatus: "unknown",
        batchInput: 0.075,
        batchOutput: 0.3,
        pricingSourceUrl: "https://docs.mistral.ai/inference/pricing",
        pricingVerifiedAt: "2026-12-24T00:00:00.000Z",
        currency: "USD",
        supportsPromptCaching: "unknown",
        supportsBatch: true,
      },
      {
        id: "ministral-3b-instruct-2512",
        apiModelIdStatus: "needs-review",
        input: 0.1,
        output: 0.1,
        cachedInput: undefined,
        cachedInputPricingStatus: "unknown",
        batchInput: 0.05,
        batchOutput: 0.05,
        pricingSourceUrl: "https://docs.mistral.ai/inference/pricing",
        pricingVerifiedAt: "2026-12-24T00:00:00.000Z",
        currency: "USD",
        supportsPromptCaching: "unknown",
        supportsBatch: true,
      },
    ]);
  });

  it("records the verified regional surcharge without guessing unverified API IDs", () => {
    for (const model of mistralModels) {
      expect(model.apiModelIdStatus).toBe("needs-review");
      expect(model.pricingModifiers).toContainEqual(
        expect.objectContaining({
          name: "Regional inference",
          multiplier: 1.1,
        }),
      );
    }
    expect(mistralModels[0].supportsPromptCaching).toBe(true);
    expect(mistralModels[1].supportsPromptCaching).toBe("unknown");
    expect(mistralModels[2].supportsPromptCaching).toBe("unknown");
  });
});
