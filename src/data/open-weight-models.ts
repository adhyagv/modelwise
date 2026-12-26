import { modelSchema, type Model } from "@/types/model";

const togetherGLMRegionalModifier: NonNullable<Model["pricingModifiers"]> = [
  {
    id: "together.us-only-inference",
    name: "Together AI US-only inference",
    kind: "regional",
    multiplier: 1.25,
    appliesTo: ["input", "output", "cached-input"],
    appliesWhen:
      "The model is called through Together AI's US-only inference endpoint.",
  },
];

// Names identify Together AI as the host, not the model creator.
// Qwen3.5 9B has a 262,144-token context; the GLM models support 1M tokens.
export const openWeightModels: Model[] = [
  modelSchema.parse({
    id: "Qwen/Qwen3.5-9B",
    name: "Together AI - Qwen3.5 9B",
    apiModelIdStatus: "verified",
    provider: "Hosted open-weight models",
    qualityTier: "low",
    inputPricePerMillionTokens: 0.17,
    outputPricePerMillionTokens: 0.25,
    cachedInputPricingStatus: "standard-rate",
    batchInputPricePerMillionTokens: 0.17,
    batchOutputPricePerMillionTokens: 0.25,
    pricingSourceUrl: "https://docs.together.ai/docs/serverless/models",
    pricingVerifiedAt: "2026-12-24T00:00:00.000Z",
    currency: "USD",
    supportsPromptCaching: true,
    supportsBatch: "unknown",
  }),
  modelSchema.parse({
    id: "zai-org/GLM-5.3-Flash",
    name: "Together AI - GLM-5.3 Flash",
    apiModelIdStatus: "verified",
    provider: "Hosted open-weight models",
    qualityTier: "standard",
    inputPricePerMillionTokens: 0.15,
    outputPricePerMillionTokens: 0.5,
    cachedInputPricePerMillionTokens: 0.03,
    cachedInputPricingStatus: "documented-discount",
    batchInputPricePerMillionTokens: 0.15,
    batchOutputPricePerMillionTokens: 0.5,
    pricingModifiers: togetherGLMRegionalModifier,
    pricingSourceUrl: "https://docs.together.ai/docs/glm-5.3-quickstart",
    pricingVerifiedAt: "2026-12-24T00:00:00.000Z",
    currency: "USD",
    supportsPromptCaching: true,
    supportsBatch: "unknown",
  }),
  modelSchema.parse({
    id: "zai-org/GLM-5.3",
    name: "Together AI - GLM-5.3",
    apiModelIdStatus: "verified",
    provider: "Hosted open-weight models",
    qualityTier: "high",
    inputPricePerMillionTokens: 1.26,
    outputPricePerMillionTokens: 3.96,
    cachedInputPricePerMillionTokens: 0.234,
    cachedInputPricingStatus: "documented-discount",
    batchInputPricePerMillionTokens: 1.26,
    batchOutputPricePerMillionTokens: 3.96,
    pricingModifiers: togetherGLMRegionalModifier,
    pricingSourceUrl: "https://docs.together.ai/docs/glm-5.3-quickstart",
    pricingVerifiedAt: "2026-12-24T00:00:00.000Z",
    currency: "USD",
    supportsPromptCaching: true,
    supportsBatch: "unknown",
  }),
];
