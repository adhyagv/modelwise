import { modelSchema, type Model } from "@/types/model";

const openAICommonPricingModifiers: NonNullable<Model["pricingModifiers"]> = [
  {
    id: "openai.fast",
    name: "Fast",
    kind: "service-tier",
    multiplier: 2,
    appliesTo: ["input", "output", "cached-input", "cache-write"],
    appliesWhen: "The Fast processing tier is selected.",
  },
  {
    id: "openai.background-2h",
    name: "Eligible background request, 2-hour window",
    kind: "background-completion",
    multiplier: 0.7,
    appliesTo: ["input", "output", "cached-input"],
    appliesWhen: "Request is eligible for the 2-hour background completion window.",
    windowHours: 2,
  },
  {
    id: "openai.background-8h",
    name: "Eligible background request, 8-hour window",
    kind: "background-completion",
    multiplier: 0.6,
    appliesTo: ["input", "output", "cached-input"],
    appliesWhen: "Request is eligible for the 8-hour background completion window.",
    windowHours: 8,
  },
  {
    id: "openai.private-inference",
    name: "Private Inference",
    kind: "service-tier",
    multiplier: 1.4,
    appliesTo: ["input", "output", "cached-input", "cache-write"],
    appliesWhen: "Private Inference alpha is enabled.",
  },
];

const openAIRegionalPricingModifiers: NonNullable<
  Model["pricingModifiers"]
> = [
  {
    id: "openai.regional-processing",
    name: "Regional processing",
    kind: "regional",
    multiplier: 1.1,
    appliesTo: ["input", "output", "cached-input", "cache-write"],
    appliesWhen:
      "Regional data-residency endpoint for a model released on or after 2026-03-05.",
    effectiveFrom: "2026-03-05",
    stacking: "stacks",
  },
  {
    id: "openai.fedramp",
    name: "FedRAMP",
    kind: "regional",
    multiplier: 1.1,
    appliesTo: ["input", "output", "cached-input", "cache-write"],
    appliesWhen: "A standalone FedRAMP endpoint is used.",
    stacking: "stacks",
  },
];

const openAIStandardPricingModifiers: NonNullable<
  Model["pricingModifiers"]
> = [...openAICommonPricingModifiers, ...openAIRegionalPricingModifiers];

export const openAIModels: Model[] = [
  modelSchema.parse({
    id: "gpt-6.3-astra",
    name: "GPT-6.3 Astra",
    apiModelIdStatus: "verified",
    provider: "OpenAI",
    qualityTier: "high",
    inputPricePerMillionTokens: 8,
    outputPricePerMillionTokens: 40,
    cachedInputPricePerMillionTokens: 0.4,
    cachedInputPricingStatus: "documented-discount",
    cacheWritePricesPerMillionTokens: [
      { ttlMinutes: 30, pricePerMillionTokens: 10 },
      { ttlMinutes: 720, pricePerMillionTokens: 20 },
    ],
    batchInputPricePerMillionTokens: 4,
    batchOutputPricePerMillionTokens: 20,
    batchCachedInputPricePerMillionTokens: 0.2,
    contextPricingTiers: [
      {
        inputTokensAbove: 272_000,
        rates: {
          inputPricePerMillionTokens: 16,
          outputPricePerMillionTokens: 60,
          cachedInputPricePerMillionTokens: 0.8,
          cacheWritePricesPerMillionTokens: [
            { ttlMinutes: 30, pricePerMillionTokens: 20 },
            { ttlMinutes: 720, pricePerMillionTokens: 40 },
          ],
          batchInputPricePerMillionTokens: 8,
          batchOutputPricePerMillionTokens: 30,
          batchCachedInputPricePerMillionTokens: 0.4,
        },
      },
    ],
    pricingModifiers: [
      ...openAICommonPricingModifiers,
      {
        ...openAIRegionalPricingModifiers[0],
      },
      {
        ...openAIRegionalPricingModifiers[1],
        combinedMultiplier: 1.1,
        combinesWith: ["openai.regional-processing"],
        appliesWhen:
          "FedRAMP together with regional processing is a 10% total premium for GPT-6.3 Astra.",
        stacking: "special-case",
      },
    ],
    pricingSourceUrl: "https://developers.openai.com/api/docs/pricing",
    pricingVerifiedAt: "2026-12-24T00:00:00.000Z",
    currency: "USD",
    supportsPromptCaching: true,
    supportsBatch: true,
  }),
  modelSchema.parse({
    id: "gpt-6.2-sol",
    name: "GPT-6.2 Sol",
    apiModelIdStatus: "verified",
    provider: "OpenAI",
    qualityTier: "high",
    inputPricePerMillionTokens: 2,
    outputPricePerMillionTokens: 10,
    cachedInputPricePerMillionTokens: 0.1,
    cachedInputPricingStatus: "documented-discount",
    cacheWritePricesPerMillionTokens: [
      { ttlMinutes: 30, pricePerMillionTokens: 2.5 },
      { ttlMinutes: 720, pricePerMillionTokens: 5 },
    ],
    batchInputPricePerMillionTokens: 1,
    batchOutputPricePerMillionTokens: 5,
    batchCachedInputPricePerMillionTokens: 0.05,
    contextPricingTiers: [
      {
        inputTokensAbove: 272_000,
        rates: {
          inputPricePerMillionTokens: 4,
          outputPricePerMillionTokens: 15,
          cachedInputPricePerMillionTokens: 0.2,
          cacheWritePricesPerMillionTokens: [
            { ttlMinutes: 30, pricePerMillionTokens: 5 },
            { ttlMinutes: 720, pricePerMillionTokens: 10 },
          ],
          batchInputPricePerMillionTokens: 2,
          batchOutputPricePerMillionTokens: 7.5,
          batchCachedInputPricePerMillionTokens: 0.1,
        },
      },
    ],
    pricingModifiers: [
      ...openAIStandardPricingModifiers,
      {
        id: "openai.ultrafast-promo",
        name: "Ultrafast promotional rate",
        kind: "service-tier",
        multiplier: 3,
        appliesTo: ["input", "output", "cached-input", "cache-write"],
        appliesWhen: "Ultrafast tier through 2027-02-28.",
        effectiveThrough: "2027-02-28",
      },
      {
        id: "openai.ultrafast-postpromo",
        name: "Ultrafast rate after promotion",
        kind: "service-tier",
        multiplier: 6,
        appliesTo: ["input", "output", "cached-input", "cache-write"],
        appliesWhen: "Ultrafast tier from 2027-03-01.",
        effectiveFrom: "2027-03-01",
      },
    ],
    pricingSourceUrl: "https://developers.openai.com/api/docs/pricing",
    pricingVerifiedAt: "2026-12-24T00:00:00.000Z",
    currency: "USD",
    supportsPromptCaching: true,
    supportsBatch: true,
  }),
  modelSchema.parse({
    id: "gpt-6.1-terra",
    name: "GPT-6.1 Terra",
    apiModelIdStatus: "verified",
    provider: "OpenAI",
    qualityTier: "standard",
    inputPricePerMillionTokens: 1,
    outputPricePerMillionTokens: 5,
    cachedInputPricePerMillionTokens: 0.05,
    cachedInputPricingStatus: "documented-discount",
    cacheWritePricesPerMillionTokens: [
      { ttlMinutes: 30, pricePerMillionTokens: 1.25 },
      { ttlMinutes: 720, pricePerMillionTokens: 2.5 },
    ],
    batchInputPricePerMillionTokens: 0.5,
    batchOutputPricePerMillionTokens: 2.5,
    batchCachedInputPricePerMillionTokens: 0.025,
    contextPricingTiers: [
      {
        inputTokensAbove: 272_000,
        rates: {
          inputPricePerMillionTokens: 2,
          outputPricePerMillionTokens: 7.5,
          cachedInputPricePerMillionTokens: 0.1,
          cacheWritePricesPerMillionTokens: [
            { ttlMinutes: 30, pricePerMillionTokens: 2.5 },
            { ttlMinutes: 720, pricePerMillionTokens: 5 },
          ],
          batchInputPricePerMillionTokens: 1,
          batchOutputPricePerMillionTokens: 3.75,
          batchCachedInputPricePerMillionTokens: 0.05,
        },
      },
    ],
    pricingModifiers: openAIStandardPricingModifiers,
    pricingSourceUrl: "https://developers.openai.com/api/docs/pricing",
    pricingVerifiedAt: "2026-12-24T00:00:00.000Z",
    currency: "USD",
    supportsPromptCaching: true,
    supportsBatch: true,
  }),
  modelSchema.parse({
    id: "gpt-6-luna",
    name: "GPT-6 Luna",
    apiModelIdStatus: "verified",
    provider: "OpenAI",
    qualityTier: "low",
    inputPricePerMillionTokens: 0.1,
    outputPricePerMillionTokens: 0.5,
    cachedInputPricePerMillionTokens: 0.01,
    cachedInputPricingStatus: "documented-discount",
    cacheWritePricesPerMillionTokens: [
      { ttlMinutes: 30, pricePerMillionTokens: 0.125 },
      { ttlMinutes: 720, pricePerMillionTokens: 0.25 },
    ],
    batchInputPricePerMillionTokens: 0.05,
    batchOutputPricePerMillionTokens: 0.25,
    batchCachedInputPricePerMillionTokens: 0.005,
    contextPricingTiers: [
      {
        inputTokensAbove: 272_000,
        rates: {
          inputPricePerMillionTokens: 0.2,
          outputPricePerMillionTokens: 0.75,
          cachedInputPricePerMillionTokens: 0.02,
          cacheWritePricesPerMillionTokens: [
            { ttlMinutes: 30, pricePerMillionTokens: 0.25 },
            { ttlMinutes: 720, pricePerMillionTokens: 0.5 },
          ],
          batchInputPricePerMillionTokens: 0.1,
          batchOutputPricePerMillionTokens: 0.375,
          batchCachedInputPricePerMillionTokens: 0.01,
        },
      },
    ],
    pricingModifiers: openAIStandardPricingModifiers,
    pricingSourceUrl: "https://developers.openai.com/api/docs/pricing",
    pricingVerifiedAt: "2026-12-24T00:00:00.000Z",
    currency: "USD",
    supportsPromptCaching: true,
    supportsBatch: true,
  }),
];
