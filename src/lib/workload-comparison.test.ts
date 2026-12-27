import { describe, expect, it } from "vitest";
import { openAIModels } from "@/data/models";
import { modelSchema, type Model } from "@/types/model";
import {
  workloadComparisonInputSchema,
  type WorkloadComparisonInput,
} from "@/types/workload-comparison";
import { compareWorkloadAcrossModels } from "./workload-comparison";

function input(
  overrides: Partial<WorkloadComparisonInput> = {},
): WorkloadComparisonInput {
  return {
    monthlyRequestVolume: 10,
    averageInputTokensPerRequest: 1_000,
    averageOutputTokensPerRequest: 500,
    requiredQualityTier: "standard",
    cachedInputTokensPerRequest: 0,
    cacheWriteTokensPerRequest: 0,
    batchProcessingPreference: "standard",
    baselineModelId: openAIModels[0].id,
    ...overrides,
  };
}

function model(
  id: string,
  inputPrice: number,
  qualityTier: Model["qualityTier"] = "standard",
  supportsBatch: Model["supportsBatch"] = true,
): Model {
  return modelSchema.parse({
    ...openAIModels[0],
    id,
    name: id,
    qualityTier,
    inputPricePerMillionTokens: inputPrice,
    outputPricePerMillionTokens: inputPrice,
    cachedInputPricingStatus: "standard-rate",
    cachedInputPricePerMillionTokens: undefined,
    cacheWritePricePerMillionTokens: undefined,
    cacheWrite1HourPricePerMillionTokens: undefined,
    cacheWritePricesPerMillionTokens: undefined,
    batchInputPricePerMillionTokens: inputPrice / 2,
    batchOutputPricePerMillionTokens: inputPrice / 2,
    batchCachedInputPricePerMillionTokens: undefined,
    batchCacheWritePricesPerMillionTokens: undefined,
    contextPricingTiers: undefined,
    pricingModifiers: [],
    supportsBatch,
  });
}

describe("workloadComparisonInputSchema", () => {
  it("rejects overlapping cache token counts and cache writes without a TTL", () => {
    expect(
      workloadComparisonInputSchema.safeParse(
        input({
          averageInputTokensPerRequest: 10,
          cachedInputTokensPerRequest: 8,
          cacheWriteTokensPerRequest: 3,
        }),
      ).success,
    ).toBe(false);
    expect(
      workloadComparisonInputSchema.safeParse(
        input({ cacheWriteTokensPerRequest: 1 }),
      ).success,
    ).toBe(false);
  });

  it("accepts explicit, disjoint cache counts and a write TTL", () => {
    expect(
      workloadComparisonInputSchema.safeParse(
        input({
          averageInputTokensPerRequest: 10,
          cachedInputTokensPerRequest: 4,
          cacheWriteTokensPerRequest: 3,
          cacheWriteTtlMinutes: 30,
        }),
      ).success,
    ).toBe(true);
  });

  it("requires unique routed models whose integer shares total 100%", () => {
    expect(
      workloadComparisonInputSchema.safeParse(
        input({
          routingAllocations: [
            { modelId: "one", percentage: 60 },
            { modelId: "two", percentage: 40 },
          ],
        }),
      ).success,
    ).toBe(true);
    expect(
      workloadComparisonInputSchema.safeParse(
        input({
          routingAllocations: [
            { modelId: "one", percentage: 60 },
            { modelId: "two", percentage: 30 },
          ],
        }),
      ).success,
    ).toBe(false);
    expect(
      workloadComparisonInputSchema.safeParse(
        input({
          routingAllocations: [
            { modelId: "one", percentage: 60 },
            { modelId: "one", percentage: 40 },
          ],
        }),
      ).success,
    ).toBe(false);
  });
});

describe("compareWorkloadAcrossModels", () => {
  it("evaluates models across all six catalogues and explains incomplete pricing", () => {
    const result = compareWorkloadAcrossModels(
      input({
        requiredQualityTier: "low",
      }),
    );
    const providers = new Set([
      ...result.ranked.map((modelResult) => modelResult.provider),
      ...result.excluded.map((modelResult) => modelResult.provider),
    ]);
    const deepseekModels = result.excluded.filter(
      (modelResult) => modelResult.provider === "DeepSeek",
    );

    expect(providers.size).toBe(6);
    expect(deepseekModels.length).toBeGreaterThan(0);
    expect(deepseekModels).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          pricingVerificationStatus: "incomplete",
          issues: expect.arrayContaining([
            expect.objectContaining({ code: "pricing-date-required" }),
          ]),
        }),
      ]),
    );
    expect(
      result.ranked.every(
        (modelResult) =>
          modelResult.estimatedMonthlyCostUsd >= 0 &&
          modelResult.pricingSourceUrl.startsWith("https://"),
      ),
    ).toBe(true);
  });

  it("ranks by monthly cost with deterministic ID tie-breaking and computes savings", () => {
    const models = [
      model("zeta", 1),
      model("baseline", 1),
      model("cheaper", 0.5),
      model("expensive", 2),
    ];
    const result = compareWorkloadAcrossModels(
      input({
        monthlyRequestVolume: 10,
        averageInputTokensPerRequest: 1_000_000,
        averageOutputTokensPerRequest: 0,
        requiredQualityTier: "low",
        baselineModelId: "baseline",
      }),
      models,
    );

    expect(result.ranked.map((modelResult) => modelResult.id)).toEqual([
      "cheaper",
      "baseline",
      "zeta",
      "expensive",
    ]);
    if (result.baseline.status !== "complete") {
      throw new Error("Expected the baseline price to be complete.");
    }
    expect(result.baseline.estimatedMonthlyCostUsd).toBe(10);
    expect(result.baseline.costPerRequestUsd).toBe(1);
    expect(result.ranked[0].estimatedMonthlyCostUsd).toBe(5);
    expect(result.ranked[0].costPerRequestUsd).toBe(0.5);
    expect(result.ranked[0].potentialMonthlySavingsUsd).toBe(5);
    expect(result.ranked[0].potentialAnnualSavingsUsd).toBe(60);
    expect(result.ranked[0].savingsPercentage).toBe(50);
    expect(result.ranked[3].potentialMonthlySavingsUsd).toBe(-10);
    expect(result.ranked[3].potentialAnnualSavingsUsd).toBe(-120);
    expect(result.ranked[3].savingsPercentage).toBe(-100);
  });

  it("uses the engine's explicit cached-input and cache-write pricing", () => {
    const result = compareWorkloadAcrossModels(
      input({
        monthlyRequestVolume: 10,
        averageInputTokensPerRequest: 1_000_000,
        averageOutputTokensPerRequest: 0,
        requiredQualityTier: "high",
        cachedInputTokensPerRequest: 500_000,
        cacheWriteTokensPerRequest: 250_000,
        cacheWriteTtlMinutes: 30,
        baselineModelId: openAIModels[0].id,
      }),
      [openAIModels[0]],
    );

    expect(result.baseline.status).toBe("complete");
    if (result.baseline.status !== "complete") {
      throw new Error("Expected the baseline price to be complete.");
    }
    expect(result.baseline.estimatedMonthlyCostUsd).toBe(94);
  });

  it("applies Batch pricing consistently to the whole workload when selected", () => {
    const result = compareWorkloadAcrossModels(
      input({
        monthlyRequestVolume: 10,
        averageInputTokensPerRequest: 1_000_000,
        averageOutputTokensPerRequest: 0,
        requiredQualityTier: "low",
        batchProcessingPreference: "batch",
        baselineModelId: "baseline",
      }),
      [model("baseline", 1)],
    );

    expect(result.baseline.status).toBe("complete");
    if (result.baseline.status !== "complete") {
      throw new Error("Expected the baseline price to be complete.");
    }
    expect(result.baseline.estimatedMonthlyCostUsd).toBe(5);
  });

  it("compares cache, Batch, and documented 20% commitment independently", () => {
    const pricedModel = modelSchema.parse({
      ...model("baseline", 1),
      inputPricePerMillionTokens: 1,
      outputPricePerMillionTokens: 1,
      cachedInputPricingStatus: "documented-discount",
      cachedInputPricePerMillionTokens: 0.5,
      batchInputPricePerMillionTokens: 0.5,
      batchOutputPricePerMillionTokens: 0.5,
      committedCapacityPricing: {
        status: "documented",
        multipliers: { input: 0.5, output: 0.5 },
        appliesToRequestModes: ["standard"],
        pricingSourceUrl: "https://provider.example/pricing",
        pricingVerifiedAt: "2026-01-01T00:00:00.000Z",
      },
    });
    const result = compareWorkloadAcrossModels(
      input({
        monthlyRequestVolume: 10,
        averageInputTokensPerRequest: 1_000_000,
        averageOutputTokensPerRequest: 0,
        requiredQualityTier: "low",
        cachedInputTokensPerRequest: 500_000,
        baselineModelId: "baseline",
      }),
      [pricedModel],
      "2026-05-01T12:00:00.000Z",
    );
    const scenarios = result.optimizationScenarios[0];

    expect(result.calculatedAt).toBe("2026-05-01T12:00:00.000Z");
    expect(scenarios.promptCaching).toMatchObject({
      status: "complete",
      baselineMonthlyCostUsd: 10,
      estimatedMonthlyCostUsd: 7.5,
      monthlySavingsUsd: 2.5,
      annualSavingsUsd: 30,
    });
    expect(scenarios.batch).toMatchObject({
      status: "complete",
      baselineMonthlyCostUsd: 10,
      estimatedMonthlyCostUsd: 5,
      monthlySavingsUsd: 5,
      annualSavingsUsd: 60,
    });
    expect(scenarios.committedCapacity).toMatchObject({
      status: "complete",
      baselineMonthlyCostUsd: 10,
      estimatedMonthlyCostUsd: 9,
      monthlySavingsUsd: 1,
      annualSavingsUsd: 12,
    });
    expect(
      scenarios.committedCapacity.lineItems[0]
        .committedCapacityMultiplier,
    ).toBe(0.9);
    expect(scenarios.committedCapacity.pricingSources).toHaveLength(2);
  });

  it("does not claim commitment savings when pricing is undocumented", () => {
    const result = compareWorkloadAcrossModels(
      input({
        requiredQualityTier: "low",
        baselineModelId: "baseline",
      }),
      [model("baseline", 1)],
    );

    expect(result.optimizationScenarios[0].committedCapacity.status).toBe(
      "incomplete",
    );
    expect(
      result.optimizationScenarios[0].committedCapacity.issues,
    ).toContainEqual(
      expect.objectContaining({ code: "commitment-eligibility-unknown" }),
    );
    expect(
      result.optimizationScenarios[0].committedCapacity.monthlySavingsUsd,
    ).toBeUndefined();
  });

  it("calculates explicit route splits with deterministic integer request counts", () => {
    const result = compareWorkloadAcrossModels(
      input({
        monthlyRequestVolume: 3,
        requiredQualityTier: "low",
        baselineModelId: "baseline",
        routingAllocations: [
          { modelId: "baseline", percentage: 50 },
          { modelId: "cheaper", percentage: 50 },
        ],
      }),
      [model("baseline", 1), model("cheaper", 0.5)],
      "2026-05-01T12:00:00.000Z",
    );

    expect(result.routing.status).toBe("complete");
    if (result.routing.status !== "complete") {
      throw new Error("Expected routing prices to be complete.");
    }
    expect(
      result.routing.allocations.map(({ modelId, requestCount }) => [
        modelId,
        requestCount,
      ]),
    ).toEqual([
      ["baseline", 2],
      ["cheaper", 1],
    ]);
    expect(result.routing.estimatedMonthlyCostUsd).toBe(0.00375);
    expect(result.routing.monthlySavingsUsd).toBe(0.00075);
    expect(result.routing.annualSavingsUsd).toBe(0.009);
  });

  it("excludes route mixes with unknown models or incomplete price data", () => {
    const unknownModel = compareWorkloadAcrossModels(
      input({
        requiredQualityTier: "low",
        baselineModelId: "baseline",
        routingAllocations: [{ modelId: "not-catalogued", percentage: 100 }],
      }),
      [model("baseline", 1)],
    );
    const incompletePricing = compareWorkloadAcrossModels(
      input({
        requiredQualityTier: "low",
        baselineModelId: openAIModels[0].id,
        routingAllocations: [{ modelId: "deepseek-flash", percentage: 100 }],
      }),
    );

    expect(unknownModel.routing).toMatchObject({
      status: "incomplete",
      reason: expect.stringContaining("not in the model catalogue"),
    });
    expect(incompletePricing.routing).toMatchObject({
      status: "incomplete",
      reason: expect.stringContaining("incomplete pricing"),
      issues: expect.arrayContaining([
        expect.objectContaining({ code: "pricing-date-required" }),
      ]),
    });
  });

  it("rejects a route model below the required quality tier", () => {
    const result = compareWorkloadAcrossModels(
      input({
        requiredQualityTier: "standard",
        baselineModelId: "baseline",
        routingAllocations: [{ modelId: "low", percentage: 100 }],
      }),
      [model("baseline", 1), model("low", 0.5, "low")],
    );

    expect(result.routing).toMatchObject({
      status: "incomplete",
      reason: expect.stringContaining("below the required standard"),
    });
  });

  it("includes only models at or above the required quality tier", () => {
    const result = compareWorkloadAcrossModels(
      input({
        requiredQualityTier: "standard",
        baselineModelId: "standard",
      }),
      [model("low", 0.1, "low"), model("standard", 1), model("high", 2, "high")],
    );

    expect(result.ranked.map((modelResult) => modelResult.id)).toEqual([
      "standard",
      "high",
    ]);
    expect(result.excluded).toEqual([
      expect.objectContaining({
        id: "low",
        pricingVerificationStatus: "not-calculated",
        exclusionReason: expect.stringContaining("Below the required standard"),
      }),
    ]);
  });

  it("excludes unsupported Batch pricing and keeps the reason visible", () => {
    const result = compareWorkloadAcrossModels(
      input({
        requiredQualityTier: "low",
        batchProcessingPreference: "batch",
        baselineModelId: "baseline",
      }),
      [
        model("baseline", 1),
        model("unknown-batch", 0.5, "standard", "unknown"),
      ],
    );

    expect(result.excluded).toEqual([
      expect.objectContaining({
        id: "unknown-batch",
        pricingVerificationStatus: "incomplete",
        issues: expect.arrayContaining([
          expect.objectContaining({ code: "batch-eligibility-unknown" }),
        ]),
      }),
    ]);
  });

  it("handles a zero-cost baseline without dividing by zero", () => {
    const result = compareWorkloadAcrossModels(
      input({
        requiredQualityTier: "low",
        averageInputTokensPerRequest: 1,
        averageOutputTokensPerRequest: 0,
        baselineModelId: "free",
      }),
      [model("free", 0), model("paid", 1)],
    );

    if (result.baseline.status !== "complete") {
      throw new Error("Expected the baseline price to be complete.");
    }
    expect(result.baseline.estimatedMonthlyCostUsd).toBe(0);
    expect(result.ranked[0].id).toBe("free");
    expect(result.ranked[0].savingsPercentage).toBeUndefined();
    expect(result.ranked[1].potentialMonthlySavingsUsd).toBe(-0.00001);
    expect(result.ranked[1].savingsPercentage).toBeUndefined();
  });

  it("withholds savings when the baseline itself has incomplete pricing", () => {
    const result = compareWorkloadAcrossModels(
      input({
        requiredQualityTier: "low",
        baselineModelId: "deepseek-flash",
      }),
    );

    expect(result.baseline.status).toBe("incomplete");
    expect(result.baseline.issues).toContainEqual(
      expect.objectContaining({ code: "pricing-date-required" }),
    );
    expect(
      result.ranked.every(
        (modelResult) =>
          modelResult.potentialMonthlySavingsUsd === undefined &&
          modelResult.savingsPercentage === undefined,
      ),
    ).toBe(true);
  });

  it("rejects a baseline model below the required quality tier", () => {
    expect(() =>
      compareWorkloadAcrossModels(
        input({ baselineModelId: "low", requiredQualityTier: "high" }),
        [model("low", 1, "low")],
      ),
    ).toThrow(/below the required quality tier/);
  });
});
