import { modelSchema, type Model } from "@/types/model";

// The schema stores one rate, so these are peak rates. Off-peak rates are half:
// 01:00-04:00 and 06:00-10:00 UTC on weekdays, excluding Chinese public holidays.
// Both models have a 1M-token context and a maximum output of 384K tokens.
export const deepseekModels: Model[] = [
  modelSchema.parse({
    id: "deepseek-flash",
    name: "DeepSeek V4.1 Flash 1214",
    provider: "DeepSeek",
    qualityTier: "standard",
    inputPricePerMillionTokens: 0.3,
    outputPricePerMillionTokens: 1.2,
    cachedInputPricePerMillionTokens: 0.006,
    pricingSourceUrl: "https://api-docs.deepseek.com/quick_start/pricing/",
    pricingVerifiedAt: "2026-12-23T00:00:00.000Z",
    currency: "USD",
    supportsPromptCaching: true,
    supportsBatch: false,
  }),
  modelSchema.parse({
    id: "deepseek-v4-pro",
    name: "DeepSeek V4 Pro 0813",
    provider: "DeepSeek",
    qualityTier: "high",
    inputPricePerMillionTokens: 1.32,
    outputPricePerMillionTokens: 3.96,
    cachedInputPricePerMillionTokens: 0.044,
    pricingSourceUrl: "https://api-docs.deepseek.com/quick_start/pricing/",
    pricingVerifiedAt: "2026-12-23T00:00:00.000Z",
    currency: "USD",
    supportsPromptCaching: true,
    supportsBatch: false,
  }),
];
