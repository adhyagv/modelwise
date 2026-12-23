import { z } from "zod";
import { workloadSchema } from "./workload";

export const modelSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  provider: workloadSchema.shape.provider,
  qualityTier: workloadSchema.shape.requiredQualityTier,
  inputPricePerMillionTokens: z.number().finite().nonnegative(),
  outputPricePerMillionTokens: z.number().finite().nonnegative(),
  cachedInputPricePerMillionTokens: z.number().finite().nonnegative().optional(),
  cacheWritePricePerMillionTokens: z.number().finite().nonnegative().optional(),
  cacheWrite1HourPricePerMillionTokens: z.number().finite().nonnegative().optional(),
  cacheReadPricePerMillionTokens: z.number().finite().nonnegative().optional(),
  batchInputPricePerMillionTokens: z.number().finite().nonnegative().optional(),
  batchOutputPricePerMillionTokens: z.number().finite().nonnegative().optional(),
  pricingSourceUrl: z.url({ protocol: /^https$/ }),
  pricingVerifiedAt: z.iso.datetime(),
  currency: z.literal("USD"),
  supportsPromptCaching: z.boolean(),
  supportsBatch: z.boolean(),
});

export type Model = z.infer<typeof modelSchema>;
