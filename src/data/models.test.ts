import { describe, expect, it } from "vitest";
import { modelSchema } from "@/types/model";
import { openAIModels } from "./models";

describe("openAIModels", () => {
  it("contains four models", () => {
    expect(openAIModels).toHaveLength(4);
  });

  it("uses OpenAI as the provider for every model", () => {
    expect(openAIModels.every((model) => model.provider === "OpenAI")).toBe(true);
  });

  it("has unique model IDs", () => {
    const ids = openAIModels.map((model) => model.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("validates nonnegative prices and 50% batch rates", () => {
    for (const model of openAIModels) {
      expect(model.inputPricePerMillionTokens).toBeGreaterThanOrEqual(0);
      expect(model.outputPricePerMillionTokens).toBeGreaterThanOrEqual(0);
      expect(model.cachedInputPricePerMillionTokens).toBeGreaterThanOrEqual(0);
      expect(model.batchInputPricePerMillionTokens).toBe(
        model.inputPricePerMillionTokens * 0.5,
      );
      expect(model.batchOutputPricePerMillionTokens).toBe(
        model.outputPricePerMillionTokens * 0.5,
      );
    }
  });

  it("records cache-write TTLs and leaves undocumented Batch cache writes unknown", () => {
    expect(
      openAIModels.map((model) => ({
        cacheWrites: model.cacheWritePricesPerMillionTokens,
        batchCachedInput: model.batchCachedInputPricePerMillionTokens,
      })),
    ).toEqual([
      {
        cacheWrites: [
          { ttlMinutes: 30, pricePerMillionTokens: 10 },
          { ttlMinutes: 720, pricePerMillionTokens: 20 },
        ],
        batchCachedInput: 0.2,
      },
      {
        cacheWrites: [
          { ttlMinutes: 30, pricePerMillionTokens: 2.5 },
          { ttlMinutes: 720, pricePerMillionTokens: 5 },
        ],
        batchCachedInput: 0.05,
      },
      {
        cacheWrites: [
          { ttlMinutes: 30, pricePerMillionTokens: 1.25 },
          { ttlMinutes: 720, pricePerMillionTokens: 2.5 },
        ],
        batchCachedInput: 0.025,
      },
      {
        cacheWrites: [
          { ttlMinutes: 30, pricePerMillionTokens: 0.125 },
          { ttlMinutes: 720, pricePerMillionTokens: 0.25 },
        ],
        batchCachedInput: 0.005,
      },
    ]);
    expect(
      openAIModels.every(
        (model) => model.batchCacheWritePricesPerMillionTokens === undefined,
      ),
    ).toBe(true);
  });

  it("records long-context rates and their input threshold", () => {
    expect(
      openAIModels.map((model) => model.contextPricingTiers),
    ).toEqual([
      [
        {
          inputTokensAbove: 272_000,
          rates: {
            inputPricePerMillionTokens: 16,
            outputPricePerMillionTokens: 60,
            cachedInputPricePerMillionTokens: 0.8,
            cacheWritePricesPerMillionTokens: [
              { ttlMinutes: 30, pricePerMillionTokens: 20 },
              { ttlMinutes: 720, pricePerMillionTokens: 40 },
            ],
            batchInputPricePerMillionTokens: 8,
            batchOutputPricePerMillionTokens: 30,
            batchCachedInputPricePerMillionTokens: 0.4,
          },
        },
      ],
      [
        {
          inputTokensAbove: 272_000,
          rates: {
            inputPricePerMillionTokens: 4,
            outputPricePerMillionTokens: 15,
            cachedInputPricePerMillionTokens: 0.2,
            cacheWritePricesPerMillionTokens: [
              { ttlMinutes: 30, pricePerMillionTokens: 5 },
              { ttlMinutes: 720, pricePerMillionTokens: 10 },
            ],
            batchInputPricePerMillionTokens: 2,
            batchOutputPricePerMillionTokens: 7.5,
            batchCachedInputPricePerMillionTokens: 0.1,
          },
        },
      ],
      [
        {
          inputTokensAbove: 272_000,
          rates: {
            inputPricePerMillionTokens: 2,
            outputPricePerMillionTokens: 7.5,
            cachedInputPricePerMillionTokens: 0.1,
            cacheWritePricesPerMillionTokens: [
              { ttlMinutes: 30, pricePerMillionTokens: 2.5 },
              { ttlMinutes: 720, pricePerMillionTokens: 5 },
            ],
            batchInputPricePerMillionTokens: 1,
            batchOutputPricePerMillionTokens: 3.75,
            batchCachedInputPricePerMillionTokens: 0.05,
          },
        },
      ],
      [
        {
          inputTokensAbove: 272_000,
          rates: {
            inputPricePerMillionTokens: 0.2,
            outputPricePerMillionTokens: 0.75,
            cachedInputPricePerMillionTokens: 0.02,
            cacheWritePricesPerMillionTokens: [
              { ttlMinutes: 30, pricePerMillionTokens: 0.25 },
              { ttlMinutes: 720, pricePerMillionTokens: 0.5 },
            ],
            batchInputPricePerMillionTokens: 0.1,
            batchOutputPricePerMillionTokens: 0.375,
            batchCachedInputPricePerMillionTokens: 0.01,
          },
        },
      ],
    ]);
  });

  it("records documented processing and regional pricing conditions", () => {
    expect(openAIModels[0].pricingModifiers).toContainEqual(
      expect.objectContaining({
        name: "FedRAMP",
        multiplier: 1.1,
        combinedMultiplier: 1.1,
        stacking: "special-case",
      }),
    );
    expect(openAIModels[1].pricingModifiers).toContainEqual(
      expect.objectContaining({
        name: "Ultrafast promotional rate",
        multiplier: 3,
        effectiveThrough: "2027-02-28",
      }),
    );
    expect(openAIModels[1].pricingModifiers).toContainEqual(
      expect.objectContaining({
        name: "Ultrafast rate after promotion",
        multiplier: 6,
        effectiveFrom: "2027-03-01",
      }),
    );
    expect(openAIModels[2].pricingModifiers).toContainEqual(
      expect.objectContaining({
        name: "Eligible background request, 8-hour window",
        multiplier: 0.6,
        windowHours: 8,
      }),
    );
  });

  it("validates every model and its prices against the schema", () => {
    for (const model of openAIModels) {
      expect(modelSchema.safeParse(model).success).toBe(true);
    }
  });
});
