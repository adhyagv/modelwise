import { z } from "zod";
import { workloadSchema } from "./workload";

const tokenCountSchema = z
  .number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER);

const routingAllocationSchema = z.object({
  modelId: z.string().min(1),
  percentage: z.number().int().min(1).max(100),
});
export type WorkloadRoutingAllocation = z.infer<
  typeof routingAllocationSchema
>;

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
    routingAllocations: z.array(routingAllocationSchema).max(2).default([]),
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

    if (input.routingAllocations.length > 0) {
      const modelIds = new Set<string>();
      let percentageTotal = 0;
      for (const [index, allocation] of input.routingAllocations.entries()) {
        if (modelIds.has(allocation.modelId)) {
          context.addIssue({
            code: "custom",
            message: "Each routed model may appear only once.",
            path: ["routingAllocations", index, "modelId"],
          });
        }
        modelIds.add(allocation.modelId);
        percentageTotal += allocation.percentage;
      }
      if (percentageTotal !== 100) {
        context.addIssue({
          code: "custom",
          message: "Routing percentages must total exactly 100%.",
          path: ["routingAllocations"],
        });
      }
    }
  });

export type WorkloadComparisonInput = z.input<
  typeof workloadComparisonInputSchema
>;
