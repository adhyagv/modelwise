import { z } from "zod";
import { workloadSchema } from "./workload";

const pricingValueSchema = z.number().finite().nonnegative();

const cacheWritePriceSchema = z.object({
  ttlMinutes: z.number().int().positive(),
  pricePerMillionTokens: pricingValueSchema,
});

const utcTimeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);

const pricingRatesSchema = z.object({
  inputPricePerMillionTokens: pricingValueSchema.optional(),
  outputPricePerMillionTokens: pricingValueSchema.optional(),
  cachedInputPricePerMillionTokens: pricingValueSchema.optional(),
  cacheReadPricePerMillionTokens: pricingValueSchema.optional(),
  cacheWritePricesPerMillionTokens: z.array(cacheWritePriceSchema).optional(),
  batchCacheWritePricesPerMillionTokens: z.array(cacheWritePriceSchema).optional(),
  batchInputPricePerMillionTokens: pricingValueSchema.optional(),
  batchOutputPricePerMillionTokens: pricingValueSchema.optional(),
  batchCachedInputPricePerMillionTokens: pricingValueSchema.optional(),
});

const committedCapacityPricingSchema = z
  .object({
    status: z.enum(["documented", "unsupported", "unknown"]),
    multipliers: z
      .object({
        input: pricingValueSchema.optional(),
        output: pricingValueSchema.optional(),
        cachedInput: pricingValueSchema.optional(),
        cacheWrite: pricingValueSchema.optional(),
      })
      .optional(),
    appliesToRequestModes: z
      .array(z.enum(["standard", "batch"]))
      .nonempty()
      .optional(),
    pricingSourceUrl: z.url({ protocol: /^https$/ }).optional(),
    pricingVerifiedAt: z.iso.datetime().optional(),
  })
  .superRefine((pricing, context) => {
    if (pricing.status !== "documented") {
      return;
    }

    if (
      pricing.multipliers?.input === undefined ||
      pricing.multipliers.output === undefined ||
      !pricing.appliesToRequestModes?.length ||
      !pricing.pricingSourceUrl ||
      !pricing.pricingVerifiedAt
    ) {
      context.addIssue({
        code: "custom",
        message:
          "Documented committed-capacity pricing requires input/output multipliers, eligible request modes, a source URL, and a verification date.",
      });
    }
  });

const pricingModifierSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum([
    "service-tier",
    "regional",
    "background-completion",
    "effective-date",
  ]),
  multiplier: pricingValueSchema,
  appliesTo: z
    .array(
      z.enum([
        "input",
        "output",
        "cached-input",
        "cache-read",
        "cache-write",
      ]),
    )
    .nonempty(),
  appliesWhen: z.string().min(1),
  effectiveFrom: z.iso.date().optional(),
  effectiveThrough: z.iso.date().optional(),
  windowHours: z.number().int().positive().optional(),
  ttlMinutes: z.number().int().positive().optional(),
  combinedMultiplier: z.number().finite().positive().optional(),
  stacking: z.enum(["stacks", "override", "special-case"]).optional(),
  combinesWith: z.array(z.string().min(1)).optional(),
  rateFormula: z.enum(["selected-input-rate"]).optional(),
  appliesToRequestModes: z.array(z.enum(["standard", "batch"])).nonempty().optional(),
});

export const modelSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    apiModelIdStatus: z.enum(["verified", "needs-review"]),
    provider: workloadSchema.shape.provider,
    qualityTier: workloadSchema.shape.requiredQualityTier,
    inputPricePerMillionTokens: pricingValueSchema,
    outputPricePerMillionTokens: pricingValueSchema,
    cachedInputPricePerMillionTokens: pricingValueSchema.optional(),
    cachedInputPricingStatus: z.enum([
      "documented-discount",
      "standard-rate",
      "implicit-only",
      "unknown",
    ]),
    cacheWritePricePerMillionTokens: pricingValueSchema.optional(),
    cacheWrite1HourPricePerMillionTokens: pricingValueSchema.optional(),
    cacheWritePricesPerMillionTokens: z.array(cacheWritePriceSchema).optional(),
    batchCacheWritePricesPerMillionTokens: z
      .array(cacheWritePriceSchema)
      .optional(),
    cacheReadPricePerMillionTokens: pricingValueSchema.optional(),
    batchInputPricePerMillionTokens: pricingValueSchema.optional(),
    batchOutputPricePerMillionTokens: pricingValueSchema.optional(),
    batchCachedInputPricePerMillionTokens: pricingValueSchema.optional(),
    contextPricingTiers: z
      .array(
        z.object({
          inputTokensAbove: z.number().int().positive(),
          rates: pricingRatesSchema,
        }),
      )
      .optional(),
    timePricingSchedule: z
      .object({
        timezone: z.string().min(1),
        peakWindows: z.array(
          z.object({
            daysOfWeek: z.array(z.number().int().min(1).max(7)).nonempty(),
            startUTC: utcTimeSchema,
            endUTC: utcTimeSchema,
          }),
        ),
        excludedHolidayDescription: z.string().min(1),
        offPeakMultiplier: z.number().finite().positive(),
        appliesTo: z.array(
          z.enum(["input", "output", "cached-input", "cache-read"]),
        ),
      })
      .optional(),
    pricingModifiers: z.array(pricingModifierSchema).optional(),
    committedCapacityPricing: committedCapacityPricingSchema.optional(),
    pricingSourceUrl: z.url({ protocol: /^https$/ }),
    pricingVerifiedAt: z.iso.datetime(),
    currency: z.literal("USD"),
    supportsPromptCaching: z.union([z.boolean(), z.literal("unknown")]),
    supportsBatch: z.union([z.boolean(), z.literal("unknown")]),
  })
  .superRefine((model, context) => {
    const modifierIds = new Set<string>();
    for (const [index, modifier] of (model.pricingModifiers ?? []).entries()) {
      if (modifierIds.has(modifier.id)) {
        context.addIssue({
          code: "custom",
          message: `Duplicate pricing modifier ID "${modifier.id}".`,
          path: ["pricingModifiers", index, "id"],
        });
      }
      modifierIds.add(modifier.id);

      if (
        modifier.rateFormula &&
        (!modifier.appliesTo.includes("cache-write") ||
          modifier.ttlMinutes === undefined)
      ) {
        context.addIssue({
          code: "custom",
          message:
            "A cache-write rate formula requires a cache-write category and explicit TTL.",
          path: ["pricingModifiers", index],
        });
      }
    }

    for (const [index, modifier] of (model.pricingModifiers ?? []).entries()) {
      for (const id of modifier.combinesWith ?? []) {
        if (!modifierIds.has(id)) {
          context.addIssue({
            code: "custom",
            message: `Combined pricing modifier "${id}" is not defined for this model.`,
            path: ["pricingModifiers", index, "combinesWith"],
          });
        }
      }
    }
  });

export type Model = z.infer<typeof modelSchema>;
