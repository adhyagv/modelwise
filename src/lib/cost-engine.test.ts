import { describe, expect, it } from "vitest";
import { anthropicModels } from "@/data/anthropic-models";
import { deepseekModels } from "@/data/deepseek-models";
import { googleModels } from "@/data/google-models";
import { mistralModels } from "@/data/mistral-models";
import { openAIModels } from "@/data/models";
import { openWeightModels } from "@/data/open-weight-models";
import { modelSchema } from "@/types/model";
import type { CostRequest } from "@/types/cost-calculation";
import {
  calculateRequestCost,
  calculateWorkloadCost,
} from "./cost-engine";

function request(
  usage: Partial<CostRequest["usage"]> = {},
  pricingContext?: CostRequest["pricingContext"],
): CostRequest {
  return {
    usage: {
      inputTokens: 0,
      outputTokens: 0,
      isBatch: false,
      ...usage,
    },
    pricingContext,
  };
}

function withModel(
  model: (typeof openAIModels)[number],
  changes: Record<string, unknown>,
) {
  return modelSchema.parse({ ...model, ...changes });
}

describe("calculateRequestCost", () => {
  it("calculates standard input and output charges per million tokens", () => {
    const result = calculateRequestCost(
      openAIModels[0],
      request({ inputTokens: 100, outputTokens: 50 }),
    );

    expect(result.status).toBe("complete");
    expect(result.totalUsd).toBe(0.0028);
    expect(result.lineItems.map(({ category, tokens }) => [category, tokens])).toEqual([
      ["input", 100],
      ["output", 50],
    ]);
    expect(result.model.provider).toBe("OpenAI");
    expect(result.model.pricingSourceUrl).toBe(openAIModels[0].pricingSourceUrl);
  });

  it("partitions input into uncached, cached, and cache-write tokens without double-counting", () => {
    const result = calculateRequestCost(
      openAIModels[0],
      request({
        inputTokens: 100_000,
        cachedInputTokens: 25_000,
        cacheWriteTokens: 25_000,
        outputTokens: 0,
        cacheWriteTtlMinutes: 30,
      }),
    );

    expect(result.status).toBe("complete");
    expect(result.totalUsd).toBe(0.66);
    expect(result.lineItems.map(({ category, tokens }) => [category, tokens])).toEqual([
      ["input", 50_000],
      ["cached-input", 25_000],
      ["cache-write", 25_000],
    ]);
  });

  it("uses the standard input rate for documented standard-rate cached input", () => {
    const result = calculateRequestCost(
      openWeightModels[0],
      request({ inputTokens: 100, cachedInputTokens: 100 }),
    );

    expect(result.status).toBe("complete");
    expect(result.totalUsd).toBe(0.000017);
  });

  it("returns incomplete when cached-input pricing is unknown", () => {
    const result = calculateRequestCost(
      mistralModels[1],
      request({ inputTokens: 100, cachedInputTokens: 100 }),
    );

    expect(result.status).toBe("incomplete");
    expect(result.totalUsd).toBeUndefined();
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: "cache-capability-unknown" }),
    );
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: "cache-pricing-unknown" }),
    );
  });

  it("does not infer undocumented Batch cache-write rates", () => {
    const result = calculateRequestCost(
      anthropicModels[0],
      request({
        inputTokens: 1_000,
        cacheWriteTokens: 1_000,
        cacheWriteTtlMinutes: 5,
        isBatch: true,
      }),
    );

    expect(result.status).toBe("incomplete");
    expect(result.totalUsd).toBeUndefined();
    expect(result.knownSubtotalUsd).toBeUndefined();
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: "cache-write-rate-unavailable" }),
    );
  });

  it("does not price Batch requests when model eligibility is unknown", () => {
    const result = calculateRequestCost(
      openWeightModels[0],
      request({ inputTokens: 1_000, isBatch: true }),
    );

    expect(result.status).toBe("incomplete");
    expect(result.totalUsd).toBeUndefined();
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: "batch-eligibility-unknown" }),
    );
  });

  it("does not price Batch when the model explicitly does not support it", () => {
    const noBatchModel = withModel(openAIModels[0], { supportsBatch: false });
    const result = calculateRequestCost(
      noBatchModel,
      request({ inputTokens: 1_000, isBatch: true }),
    );

    expect(result.status).toBe("incomplete");
    expect(result.totalUsd).toBeUndefined();
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: "batch-unsupported" }),
    );
  });

  it("validates Batch eligibility even when all token categories are zero", () => {
    const unsupported = calculateRequestCost(
      withModel(openAIModels[0], { supportsBatch: false }),
      request({ inputTokens: 0, outputTokens: 0, isBatch: true }),
    );
    const unknown = calculateRequestCost(
      withModel(openAIModels[0], { supportsBatch: "unknown" }),
      request({ inputTokens: 0, outputTokens: 0, isBatch: true }),
    );

    expect(unsupported.status).toBe("incomplete");
    expect(unsupported.issues).toContainEqual(
      expect.objectContaining({ code: "batch-unsupported" }),
    );
    expect(unknown.status).toBe("incomplete");
    expect(unknown.issues).toContainEqual(
      expect.objectContaining({ code: "batch-eligibility-unknown" }),
    );
  });

  it("does not imply commitment eligibility from zero-token usage", () => {
    const result = calculateRequestCost(
      openAIModels[0],
      request({ committedCapacityPercentage: 20 }),
    );

    expect(result.status).toBe("incomplete");
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: "commitment-eligibility-unknown" }),
    );
  });

  it("uses the long-context rate only above the OpenAI boundary", () => {
    const atBoundary = calculateRequestCost(
      openAIModels[0],
      request({ inputTokens: 272_000 }),
    );
    const aboveBoundary = calculateRequestCost(
      openAIModels[0],
      request({ inputTokens: 272_001 }),
    );

    expect(atBoundary.totalUsd).toBe(2.176);
    expect(aboveBoundary.totalUsd).toBe(4.352016);
  });

  it("uses Haiku's long-context rate only above 100,000 input tokens", () => {
    const atBoundary = calculateRequestCost(
      anthropicModels[2],
      request({ inputTokens: 100_000 }),
    );
    const aboveBoundary = calculateRequestCost(
      anthropicModels[2],
      request({ inputTokens: 100_001 }),
    );

    expect(atBoundary.totalUsd).toBe(0.01);
    expect(aboveBoundary.totalUsd).toBe(0.050001);
  });

  it("applies DeepSeek peak and off-peak prices at UTC window boundaries", () => {
    const peak = calculateRequestCost(
      deepseekModels[0],
      request(
        { inputTokens: 1_000_000 },
        { pricedAt: "2026-12-21T01:00:00.000Z", isExcludedHoliday: false },
      ),
    );
    const windowEnd = calculateRequestCost(
      deepseekModels[0],
      request({ inputTokens: 1_000_000 }, { pricedAt: "2026-12-21T04:00:00.000Z" }),
    );

    expect(peak.totalUsd).toBe(0.3);
    expect(windowEnd.totalUsd).toBe(0.15);
  });

  it("requires explicit holiday status when a request falls inside a peak window", () => {
    const unknownHoliday = calculateRequestCost(
      deepseekModels[0],
      request({ inputTokens: 1_000_000 }, { pricedAt: "2026-12-21T01:00:00.000Z" }),
    );
    const publicHoliday = calculateRequestCost(
      deepseekModels[0],
      request(
        { inputTokens: 1_000_000 },
        { pricedAt: "2026-12-21T01:00:00.000Z", isExcludedHoliday: true },
      ),
    );

    expect(unknownHoliday.status).toBe("incomplete");
    expect(unknownHoliday.totalUsd).toBeUndefined();
    expect(unknownHoliday.issues).toContainEqual(
      expect.objectContaining({ code: "holiday-status-required" }),
    );
    expect(publicHoliday.totalUsd).toBe(0.15);
  });

  it("derives Google's documented cache-write rate only after its effective date", () => {
    const beforeEffectiveDate = calculateRequestCost(
      googleModels[0],
      request({
        inputTokens: 10,
        cacheWriteTokens: 10,
        cacheWriteTtlMinutes: 5,
      }, { pricedAt: "2027-01-11T00:00:00.000Z" }),
    );
    const afterEffectiveDate = calculateRequestCost(
      googleModels[0],
      request({
        inputTokens: 1_000_000,
        cacheWriteTokens: 1_000_000,
        cacheWriteTtlMinutes: 5,
      }, { pricedAt: "2027-01-12T00:00:00.000Z" }),
    );

    expect(beforeEffectiveDate.status).toBe("incomplete");
    expect(beforeEffectiveDate.totalUsd).toBeUndefined();
    expect(afterEffectiveDate.totalUsd).toBe(5);
  });

  it("does not substitute another cache-write TTL or fall back to standard pricing in Batch", () => {
    const unsupportedTtl = calculateRequestCost(
      anthropicModels[0],
      request({
        inputTokens: 1_000,
        cacheWriteTokens: 1_000,
        cacheWriteTtlMinutes: 30,
      }),
    );
    const batchWrite = calculateRequestCost(
      openAIModels[0],
      request({
        inputTokens: 1_000,
        cacheWriteTokens: 1_000,
        cacheWriteTtlMinutes: 30,
        isBatch: true,
      }),
    );

    expect(unsupportedTtl.status).toBe("incomplete");
    expect(unsupportedTtl.totalUsd).toBeUndefined();
    expect(batchWrite.status).toBe("incomplete");
    expect(batchWrite.totalUsd).toBeUndefined();
    expect(batchWrite.issues).toContainEqual(
      expect.objectContaining({ code: "cache-write-rate-unavailable" }),
    );
  });

  it("applies a selected Google tier to the derived cache-write rate", () => {
    const result = calculateRequestCost(
      googleModels[0],
      request(
        {
          inputTokens: 1_000_000,
          cacheWriteTokens: 1_000_000,
          cacheWriteTtlMinutes: 5,
        },
        {
          pricedAt: "2027-01-12T00:00:00.000Z",
          selectedModifierIds: ["google.flex-tier"],
        },
      ),
    );

    expect(result.totalUsd).toBe(2.5);
  });

  it("does not combine mutually conflicting Google service tiers", () => {
    const result = calculateRequestCost(
      googleModels[0],
      request(
        { inputTokens: 100_000 },
        { selectedModifierIds: ["google.flex-tier", "google.priority-tier"] },
      ),
    );

    expect(result.status).toBe("incomplete");
    expect(result.totalUsd).toBeUndefined();
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: "modifier-stacking-unknown" }),
    );
  });

  it("applies only explicitly selected modifiers whose conditions are satisfied", () => {
    const baseline = calculateRequestCost(
      anthropicModels[0],
      request({ inputTokens: 1_000_000 }),
    );
    const usInference = calculateRequestCost(
      anthropicModels[0],
      request(
        { inputTokens: 1_000_000 },
        { selectedModifierIds: ["anthropic.us-only-inference"] },
      ),
    );

    expect(baseline.totalUsd).toBe(4);
    expect(usInference.totalUsd).toBe(4.4);
  });

  it("honors effective-through and effective-from dates on selected modifiers", () => {
    const promotional = calculateRequestCost(
      openAIModels[1],
      request(
        { inputTokens: 100_000 },
        {
          pricedAt: "2027-02-28T12:00:00.000Z",
          selectedModifierIds: ["openai.ultrafast-promo"],
        },
      ),
    );
    const postPromotion = calculateRequestCost(
      openAIModels[1],
      request(
        { inputTokens: 100_000 },
        {
          pricedAt: "2027-03-01T00:00:00.000Z",
          selectedModifierIds: ["openai.ultrafast-postpromo"],
        },
      ),
    );
    const expiredPromotion = calculateRequestCost(
      openAIModels[1],
      request(
        { inputTokens: 100_000 },
        {
          pricedAt: "2027-03-01T00:00:00.000Z",
          selectedModifierIds: ["openai.ultrafast-promo"],
        },
      ),
    );

    expect(promotional.totalUsd).toBe(0.6);
    expect(postPromotion.totalUsd).toBe(1.2);
    expect(expiredPromotion.status).toBe("incomplete");
    expect(expiredPromotion.totalUsd).toBeUndefined();
  });

  it("requires the matching background window and handles the FedRAMP special case", () => {
    const missingWindow = calculateRequestCost(
      openAIModels[0],
      request(
        { inputTokens: 100_000 },
        { selectedModifierIds: ["openai.background-8h"] },
      ),
    );
    const combinedRegion = calculateRequestCost(
      openAIModels[0],
      request(
        { inputTokens: 100_000 },
        {
          pricedAt: "2026-12-24T00:00:00.000Z",
          selectedModifierIds: [
            "openai.regional-processing",
            "openai.fedramp",
          ],
        },
      ),
    );
    const background = calculateRequestCost(
      openAIModels[0],
      request(
        { inputTokens: 100_000 },
        {
          selectedModifierIds: ["openai.background-8h"],
          backgroundWindowHours: 8,
        },
      ),
    );

    expect(missingWindow.status).toBe("incomplete");
    expect(missingWindow.totalUsd).toBeUndefined();
    expect(combinedRegion.totalUsd).toBe(0.88);
    expect(background.totalUsd).toBe(0.48);
  });

  it("does not assume modifier stacking with Batch when the catalogue does not document it", () => {
    const result = calculateRequestCost(
      mistralModels[0],
      request(
        { inputTokens: 1_000, isBatch: true },
        { selectedModifierIds: ["mistral.regional-inference"] },
      ),
    );

    expect(result.status).toBe("incomplete");
    expect(result.totalUsd).toBeUndefined();
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: "modifier-mode-unknown" }),
    );
  });

  it("applies verified regional surcharges and surfaces unresolved model IDs", () => {
    const mistral = calculateRequestCost(
      mistralModels[0],
      request(
        { inputTokens: 100_000 },
        { selectedModifierIds: ["mistral.regional-inference"] },
      ),
    );
    const together = calculateRequestCost(
      openWeightModels[1],
      request(
        { inputTokens: 100_000 },
        { selectedModifierIds: ["together.us-only-inference"] },
      ),
    );

    expect(mistral.totalUsd).toBe(0.077);
    expect(mistral.warnings).toContain(
      "The model's API ID needs review; the estimate uses its documented display-name pricing.",
    );
    expect(together.totalUsd).toBe(0.01875);
  });

  it("does not reuse base rates for missing rates in an active context tier", () => {
    const incompleteTierModel = withModel(openAIModels[0], {
      contextPricingTiers: [
        {
          inputTokensAbove: 10,
          rates: { inputPricePerMillionTokens: 16 },
        },
      ],
    });
    const result = calculateRequestCost(
      incompleteTierModel,
      request({ inputTokens: 11, outputTokens: 1 }),
    );

    expect(result.status).toBe("incomplete");
    expect(result.totalUsd).toBeUndefined();
    expect(result.issues).toContainEqual(
      expect.objectContaining({ code: "context-rate-unavailable" }),
    );
  });

  it("rounds once to six decimal places and allows explicitly free pricing", () => {
    const tinyRateModel = withModel(openAIModels[0], {
      inputPricePerMillionTokens: 0.0000005,
      contextPricingTiers: undefined,
    });
    const rounded = calculateRequestCost(
      tinyRateModel,
      request({ inputTokens: 1_000_000 }),
    );
    const freeTier = calculateRequestCost(
      googleModels[2],
      request(
        { inputTokens: 1_000_000, outputTokens: 1_000_000 },
        { selectedModifierIds: ["google.free-tier"] },
      ),
    );

    expect(rounded.totalUsd).toBe(0.000001);
    expect(freeTier.status).toBe("complete");
    expect(freeTier.totalUsd).toBe(0);
  });

  it("rejects overlapping token categories and cache writes without TTLs", () => {
    expect(() =>
      calculateRequestCost(
        openAIModels[0],
        request({ inputTokens: 10, cachedInputTokens: 8, cacheWriteTokens: 3 }),
      ),
    ).toThrow();
    expect(() =>
      calculateRequestCost(
        openAIModels[0],
        request({ inputTokens: 10, cacheWriteTokens: 10 }),
      ),
    ).toThrow();
  });
});

describe("calculateWorkloadCost", () => {
  it("aggregates standard and supported Batch segments consistently with the workload averages", () => {
    const result = calculateWorkloadCost(openAIModels[0], {
      workload: {
        id: "monthly",
        name: "Monthly workload",
        provider: "OpenAI",
        model: openAIModels[0].id,
        monthlyRequestVolume: 2,
        averageInputTokensPerRequest: 10,
        averageOutputTokensPerRequest: 5,
        taskType: "test",
        requiredQualityTier: "high",
        repeatedPrefixPercentage: 50,
        batchEligiblePercentage: 50,
      },
      scenarios: [
        {
          requestCount: 1,
          request: request({ inputTokens: 10, outputTokens: 5 }),
        },
        {
          requestCount: 1,
          request: request({
            inputTokens: 10,
            outputTokens: 5,
            isBatch: true,
          }),
        },
      ],
    });

    expect(result.status).toBe("complete");
    expect(result.totalUsd).toBe(0.00042);
  });

  it("rejects scenario token distributions that disagree with workload averages", () => {
    expect(() =>
      calculateWorkloadCost(openAIModels[0], {
        workload: {
          id: "monthly",
          name: "Monthly workload",
          provider: "OpenAI",
          model: openAIModels[0].id,
          monthlyRequestVolume: 1,
          averageInputTokensPerRequest: 20,
          averageOutputTokensPerRequest: 0,
          taskType: "test",
          requiredQualityTier: "high",
          repeatedPrefixPercentage: 0,
          batchEligiblePercentage: 0,
        },
        scenarios: [
          {
            requestCount: 1,
            request: request({ inputTokens: 10 }),
          },
        ],
      }),
    ).toThrow();
  });

  it("rejects Batch scenario volume above the declared eligible percentage", () => {
    expect(() =>
      calculateWorkloadCost(openAIModels[0], {
        workload: {
          id: "monthly",
          name: "Monthly workload",
          provider: "OpenAI",
          model: openAIModels[0].id,
          monthlyRequestVolume: 2,
          averageInputTokensPerRequest: 10,
          averageOutputTokensPerRequest: 0,
          taskType: "test",
          requiredQualityTier: "high",
          repeatedPrefixPercentage: 0,
          batchEligiblePercentage: 0,
        },
        scenarios: [
          {
            requestCount: 2,
            request: request({ inputTokens: 10, isBatch: true }),
          },
        ],
      }),
    ).toThrow();
  });
});
