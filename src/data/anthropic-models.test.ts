import { describe, expect, it } from "vitest";
import { modelSchema } from "@/types/model";
import { anthropicModels } from "./anthropic-models";

describe("anthropicModels", () => {
  it("contains the three documented Claude models", () => {
    expect(anthropicModels.map((model) => model.id)).toEqual([
      "claude-opus-5-5",
      "claude-sonnet-5-5",
      "claude-haiku-5-5",
    ]);
  });

  it("uses Anthropic as the provider for every model", () => {
    expect(
      anthropicModels.every((model) => model.provider === "Anthropic"),
    ).toBe(true);
  });

  it("has unique model IDs", () => {
    const ids = anthropicModels.map((model) => model.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("validates every model against the schema", () => {
    for (const model of anthropicModels) {
      expect(modelSchema.safeParse(model).success).toBe(true);
    }
  });

  it("uses batch rates equal to 50% of standard input and output prices", () => {
    for (const model of anthropicModels) {
      expect(model.batchInputPricePerMillionTokens).toBe(
        model.inputPricePerMillionTokens * 0.5,
      );
      expect(model.batchOutputPricePerMillionTokens).toBe(
        model.outputPricePerMillionTokens * 0.5,
      );
    }
  });

  it("records cache TTLs, Batch cache-read rates, Haiku's long-context tier, and US pricing", () => {
    expect(
      anthropicModels.map((model) => ({
        id: model.id,
        cacheWrites: model.cacheWritePricesPerMillionTokens,
        batchCachedInput: model.batchCachedInputPricePerMillionTokens,
      })),
    ).toEqual([
      {
        id: "claude-opus-5-5",
        cacheWrites: [
          { ttlMinutes: 5, pricePerMillionTokens: 5 },
          { ttlMinutes: 60, pricePerMillionTokens: 8 },
        ],
        batchCachedInput: 0.1,
      },
      {
        id: "claude-sonnet-5-5",
        cacheWrites: [
          { ttlMinutes: 5, pricePerMillionTokens: 2.5 },
          { ttlMinutes: 60, pricePerMillionTokens: 4 },
        ],
        batchCachedInput: 0.05,
      },
      {
        id: "claude-haiku-5-5",
        cacheWrites: [
          { ttlMinutes: 5, pricePerMillionTokens: 0.125 },
          { ttlMinutes: 60, pricePerMillionTokens: 0.2 },
        ],
        batchCachedInput: 0.005,
      },
    ]);

    expect(anthropicModels[2].contextPricingTiers).toEqual([
      {
        inputTokensAbove: 100_000,
        rates: {
          inputPricePerMillionTokens: 0.5,
          outputPricePerMillionTokens: 2.5,
          cacheReadPricePerMillionTokens: 0.05,
          cacheWritePricesPerMillionTokens: [
            { ttlMinutes: 5, pricePerMillionTokens: 0.625 },
            { ttlMinutes: 60, pricePerMillionTokens: 1 },
          ],
          batchInputPricePerMillionTokens: 0.25,
          batchOutputPricePerMillionTokens: 1.25,
          batchCachedInputPricePerMillionTokens: 0.025,
        },
      },
    ]);
    for (const model of anthropicModels) {
      expect(model.batchCacheWritePricesPerMillionTokens).toBeUndefined();
      expect(model.pricingModifiers).toContainEqual(
        expect.objectContaining({
          name: "US-only inference",
          multiplier: 1.1,
        }),
      );
    }
  });
});
