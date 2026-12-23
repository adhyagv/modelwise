import { modelSchema, type Model } from "@/types/model";

// The provider enum only has a generic hosted-model category, so names include
// Together AI to distinguish the API host from each model's creator.
// These are standard serverless rates. Batch requests use the same rates because
// Together's batch discount list does not include these chat models.
// Documented context ceilings: Qwen3.5 9B is 262,144 tokens; both GLM models
// support up to 1 million tokens. Qwen caching is automatic but not discounted.
export const openWeightModels: Model[] = [
  modelSchema.parse({
    id: "Qwen/Qwen3.5-9B",
    name: "Together AI - Qwen3.5 9B",
    provider: "Hosted open-weight models",
    qualityTier: "low",
    inputPricePerMillionTokens: 0.17,
    outputPricePerMillionTokens: 0.25,
    batchInputPricePerMillionTokens: 0.17,
    batchOutputPricePerMillionTokens: 0.25,
    pricingSourceUrl: "https://docs.together.ai/docs/serverless/models",
    pricingVerifiedAt: "2026-12-23T00:00:00.000Z",
    currency: "USD",
    supportsPromptCaching: true,
    supportsBatch: true,
  }),
  modelSchema.parse({
    id: "zai-org/GLM-5.3-Flash",
    name: "Together AI - GLM-5.3 Flash",
    provider: "Hosted open-weight models",
    qualityTier: "standard",
    inputPricePerMillionTokens: 0.15,
    outputPricePerMillionTokens: 0.5,
    cachedInputPricePerMillionTokens: 0.03,
    batchInputPricePerMillionTokens: 0.15,
    batchOutputPricePerMillionTokens: 0.5,
    pricingSourceUrl: "https://docs.together.ai/docs/glm-5.3-quickstart",
    pricingVerifiedAt: "2026-12-23T00:00:00.000Z",
    currency: "USD",
    supportsPromptCaching: true,
    supportsBatch: true,
  }),
  modelSchema.parse({
    id: "zai-org/GLM-5.3",
    name: "Together AI - GLM-5.3",
    provider: "Hosted open-weight models",
    qualityTier: "high",
    inputPricePerMillionTokens: 1.26,
    outputPricePerMillionTokens: 3.96,
    cachedInputPricePerMillionTokens: 0.234,
    batchInputPricePerMillionTokens: 1.26,
    batchOutputPricePerMillionTokens: 3.96,
    pricingSourceUrl: "https://docs.together.ai/docs/glm-5.3-quickstart",
    pricingVerifiedAt: "2026-12-23T00:00:00.000Z",
    currency: "USD",
    supportsPromptCaching: true,
    supportsBatch: true,
  }),
];
