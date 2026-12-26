import { z } from "zod";
import { workloadSchema } from "./workload";

const tokenCountSchema = z
  .number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER);

export const workloadComparisonInputSchema = z
  .object({
    monthlyRequestVolume: z
      .number()
      .int()
      .positive()
      .max(Number.MAX_SAFE_INTEGER),
    averageInputTokensPerRequest: tokenCountSchema,
    averageOutputTokensPerRequest: tokenCountSchema,
    requiredQualityTier: workloadSchema.shape.requiredQualityTier,
    cachedInputTokensPerRequest: tokenCountSchema,
    cacheWriteTokensPerRequest: tokenCountSchema,
    cacheWriteTtlMinutes: z
      .number()
      .int()
      .positive()
      .max(Number.MAX_SAFE_INTEGER)
      .optional(),
    batchProcessingPreference: z.enum(["standard", "batch"]),
    baselineModelId: z.string().min(1),
  })
  .superRefine((input, context) => {
    if (
      BigInt(input.cachedInputTokensPerRequest) +
        BigInt(input.cacheWriteTokensPerRequest) >
      BigInt(input.averageInputTokensPerRequest)
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Cached-input and cache-write tokens must be disjoint subsets of average input tokens.",
        path: ["cachedInputTokensPerRequest"],
      });
    }

    if (
      input.cacheWriteTokensPerRequest > 0 &&
      input.cacheWriteTtlMinutes === undefined
    ) {
      context.addIssue({
        code: "custom",
        message:
          "A cache-write TTL is required when cache-write tokens are present.",
        path: ["cacheWriteTtlMinutes"],
      });
    }

    if (
      input.cacheWriteTokensPerRequest === 0 &&
      input.cacheWriteTtlMinutes !== undefined
    ) {
      context.addIssue({
        code: "custom",
        message:
          "A cache-write TTL is only valid when cache-write tokens are present.",
        path: ["cacheWriteTtlMinutes"],
      });
    }
  });

export type WorkloadComparisonInput = z.infer<
  typeof workloadComparisonInputSchema
>;
