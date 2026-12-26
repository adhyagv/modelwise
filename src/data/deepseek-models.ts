import { modelSchema, type Model } from "@/types/model";

// Peak rates; the complete peak/off-peak schedule is recorded per model below.
// Both models have a 1M-token context and a maximum output of 384K tokens.
export const deepseekModels: Model[] = [
  modelSchema.parse({
    id: "deepseek-flash",
    name: "DeepSeek V4.1 Flash 1214",
    apiModelIdStatus: "verified",
    provider: "DeepSeek",
    qualityTier: "standard",
    inputPricePerMillionTokens: 0.3,
    outputPricePerMillionTokens: 1.2,
    cachedInputPricePerMillionTokens: 0.006,
    cachedInputPricingStatus: "documented-discount",
    timePricingSchedule: {
      timezone: "UTC",
      peakWindows: [
        { daysOfWeek: [1, 2, 3, 4, 5], startUTC: "01:00", endUTC: "04:00" },
        { daysOfWeek: [1, 2, 3, 4, 5], startUTC: "06:00", endUTC: "10:00" },
      ],
      excludedHolidayDescription: "Chinese public holidays are off-peak.",
      offPeakMultiplier: 0.5,
      appliesTo: ["input", "output", "cached-input"],
    },
    pricingSourceUrl: "https://api-docs.deepseek.com/quick_start/pricing/",
    pricingVerifiedAt: "2026-12-24T00:00:00.000Z",
    currency: "USD",
    supportsPromptCaching: true,
    supportsBatch: "unknown",
  }),
  modelSchema.parse({
    id: "deepseek-v4-pro",
    name: "DeepSeek V4 Pro 0813",
    apiModelIdStatus: "verified",
    provider: "DeepSeek",
    qualityTier: "high",
    inputPricePerMillionTokens: 1.32,
    outputPricePerMillionTokens: 3.96,
    cachedInputPricePerMillionTokens: 0.044,
    cachedInputPricingStatus: "documented-discount",
    timePricingSchedule: {
      timezone: "UTC",
      peakWindows: [
        { daysOfWeek: [1, 2, 3, 4, 5], startUTC: "01:00", endUTC: "04:00" },
        { daysOfWeek: [1, 2, 3, 4, 5], startUTC: "06:00", endUTC: "10:00" },
      ],
      excludedHolidayDescription: "Chinese public holidays are off-peak.",
      offPeakMultiplier: 0.5,
      appliesTo: ["input", "output", "cached-input"],
    },
    pricingSourceUrl: "https://api-docs.deepseek.com/quick_start/pricing/",
    pricingVerifiedAt: "2026-12-24T00:00:00.000Z",
    currency: "USD",
    supportsPromptCaching: true,
    supportsBatch: "unknown",
  }),
];
