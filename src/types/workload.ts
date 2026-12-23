import { z } from "zod";

export const workloadProviders = [
  "OpenAI",
  "Anthropic",
  "Google Gemini",
  "Mistral",
  "DeepSeek",
  "Hosted open-weight models",
] as const;

export const workloadSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  provider: z.enum(workloadProviders),
  model: z.string().min(1),
  monthlyRequestVolume: z.number().int().nonnegative(),
  averageInputTokensPerRequest: z.number().int().nonnegative(),
  averageOutputTokensPerRequest: z.number().int().nonnegative(),
  taskType: z.string().min(1),
  requiredQualityTier: z.enum(["low", "standard", "high"]),
  repeatedPrefixPercentage: z.number().min(0).max(100),
  batchEligiblePercentage: z.number().min(0).max(100),
});

export type Workload = z.infer<typeof workloadSchema>;
