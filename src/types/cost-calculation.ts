import { z } from "zod";
import { workloadSchema } from "./workload";

const safeTokenCountSchema = z
  .number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER);

function decimalRatio(value: number): { numerator: bigint; denominator: bigint } {
  const [mantissa, exponentText] = value.toString().toLowerCase().split("e");
  const exponent = exponentText === undefined ? 0 : Number(exponentText);
  const [whole, fractional = ""] = mantissa.split(".");
  const scale = fractional.length - exponent;
  let numerator = BigInt(`${whole}${fractional}`);

  if (scale < 0) {
    numerator *= BigInt(10) ** BigInt(-scale);
    return { numerator, denominator: BigInt(1) };
  }
  return {
    numerator,
    denominator: BigInt(10) ** BigInt(scale),
  };
}

const pricingContextSchema = z.object({
  pricedAt: z.iso.datetime().optional(),
  selectedModifierIds: z.array(z.string().min(1)).default([]),
  backgroundWindowHours: z.union([z.literal(2), z.literal(8)]).optional(),
  isExcludedHoliday: z.boolean().optional(),
});

const tokenUsageSchema = z
  .object({
    inputTokens: safeTokenCountSchema,
    cachedInputTokens: safeTokenCountSchema.optional(),
    cacheWriteTokens: safeTokenCountSchema.optional(),
    outputTokens: safeTokenCountSchema,
    isBatch: z.boolean(),
    committedCapacityPercentage: z.number().min(0).max(100).default(0),
    cacheWriteTtlMinutes: z.number().int().positive().optional(),
  })
  .superRefine((usage, context) => {
    const cachedInputTokens = usage.cachedInputTokens ?? 0;
    const cacheWriteTokens = usage.cacheWriteTokens ?? 0;

    if (
      BigInt(cachedInputTokens) + BigInt(cacheWriteTokens) >
      BigInt(usage.inputTokens)
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Cached-input and cache-write tokens must be disjoint subsets of input tokens.",
        path: ["cachedInputTokens"],
      });
    }

    if (cacheWriteTokens > 0 && usage.cacheWriteTtlMinutes === undefined) {
      context.addIssue({
        code: "custom",
        message: "A cache-write TTL is required when cache-write tokens are present.",
        path: ["cacheWriteTtlMinutes"],
      });
    }

    if (cacheWriteTokens === 0 && usage.cacheWriteTtlMinutes !== undefined) {
      context.addIssue({
        code: "custom",
        message: "A cache-write TTL is only valid when cache-write tokens are present.",
        path: ["cacheWriteTtlMinutes"],
      });
    }
  });

export const costRequestSchema = z.object({
  usage: tokenUsageSchema,
  pricingContext: pricingContextSchema.optional(),
});

export const workloadCostScenarioSchema = z.object({
  requestCount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  request: costRequestSchema,
});

export const workloadCostInputSchema = z
  .object({
    workload: workloadSchema,
    scenarios: z.array(workloadCostScenarioSchema),
  })
  .superRefine(({ workload, scenarios }, context) => {
    if (
      !Number.isSafeInteger(workload.monthlyRequestVolume) ||
      !Number.isSafeInteger(workload.averageInputTokensPerRequest) ||
      !Number.isSafeInteger(workload.averageOutputTokensPerRequest)
    ) {
      context.addIssue({
        code: "custom",
        message: "Workload request and token counts must be safe integers.",
        path: ["workload"],
      });
      return;
    }

    const requestCount = scenarios.reduce(
      (total, scenario) => total + BigInt(scenario.requestCount),
      BigInt(0),
    );

    if (requestCount !== BigInt(workload.monthlyRequestVolume)) {
      context.addIssue({
        code: "custom",
        message: "Scenario request counts must equal monthlyRequestVolume.",
        path: ["scenarios"],
      });
      return;
    }

    if (requestCount === BigInt(0)) {
      return;
    }

    const batchRequestCount = scenarios.reduce(
      (total, scenario) =>
        total +
        (scenario.request.usage.isBatch
          ? BigInt(scenario.requestCount)
          : BigInt(0)),
      BigInt(0),
    );
    const batchEligibility = decimalRatio(workload.batchEligiblePercentage);
    if (
      batchRequestCount * BigInt(100) * batchEligibility.denominator >
      requestCount * batchEligibility.numerator
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Batch scenario requests exceed batchEligiblePercentage for this workload.",
        path: ["scenarios"],
      });
    }

    const inputTokenTotal = scenarios.reduce(
      (total, scenario) =>
        total +
        BigInt(scenario.requestCount) *
          BigInt(scenario.request.usage.inputTokens),
      BigInt(0),
    );
    const outputTokenTotal = scenarios.reduce(
      (total, scenario) =>
        total +
        BigInt(scenario.requestCount) *
          BigInt(scenario.request.usage.outputTokens),
      BigInt(0),
    );

    if (
      inputTokenTotal !==
      BigInt(workload.monthlyRequestVolume) *
        BigInt(workload.averageInputTokensPerRequest)
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Scenario input tokens must match averageInputTokensPerRequest.",
        path: ["scenarios"],
      });
    }

    if (
      outputTokenTotal !==
      BigInt(workload.monthlyRequestVolume) *
        BigInt(workload.averageOutputTokensPerRequest)
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Scenario output tokens must match averageOutputTokensPerRequest.",
        path: ["scenarios"],
      });
    }
  });

export type CostRequest = z.input<typeof costRequestSchema>;
export type WorkloadCostInput = z.input<typeof workloadCostInputSchema>;
