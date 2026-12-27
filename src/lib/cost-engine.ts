import { modelSchema, type Model } from "@/types/model";
import {
  costRequestSchema,
  workloadCostInputSchema,
  type CostRequest,
  type WorkloadCostInput,
} from "@/types/cost-calculation";

const MILLION = BigInt(1_000_000);
const MICROS_PER_DOLLAR = BigInt(1_000_000);

type TokenCategory = "input" | "cached-input" | "cache-write" | "output";
type Rational = { numerator: bigint; denominator: bigint };
type ModelPricingModifier = NonNullable<Model["pricingModifiers"]>[number];

export type CostIssueCode =
  | "batch-unsupported"
  | "batch-eligibility-unknown"
  | "batch-rate-unavailable"
  | "commitment-unsupported"
  | "commitment-eligibility-unknown"
  | "commitment-pricing-unknown"
  | "commitment-rate-unavailable"
  | "commitment-mode-unsupported"
  | "commitment-stacking-unknown"
  | "cache-unsupported"
  | "cache-capability-unknown"
  | "cache-pricing-unknown"
  | "cache-rate-unavailable"
  | "cache-write-rate-unavailable"
  | "pricing-date-required"
  | "holiday-status-required"
  | "modifier-not-found"
  | "modifier-condition-unsatisfied"
  | "modifier-not-effective"
  | "modifier-mode-unknown"
  | "modifier-stacking-unknown"
  | "time-modifier-stacking-unknown"
  | "context-rate-unavailable"
  | "pricing-formula-unavailable"
  | "result-out-of-range";

export interface CostIssue {
  code: CostIssueCode;
  message: string;
  category?: TokenCategory;
}

export interface CostLineItem {
  category: TokenCategory;
  requestMode: "standard" | "batch";
  committedCapacityPercentage: number;
  committedCapacityMultiplier: number;
  tokens: number;
  requestCount: number;
  ratePerMillionTokens: number;
  multiplier: number;
  costUsd: number;
}

export interface CostPricingSource {
  name: string;
  provider: string;
  pricingSourceUrl: string;
  pricingVerifiedAt: string;
}

interface CostResultMetadata {
  model: {
    id: string;
    name: string;
    provider: string;
    pricingSourceUrl: string;
    pricingVerifiedAt: string;
  };
  lineItems: CostLineItem[];
  pricingSources: CostPricingSource[];
  warnings: string[];
}

export type CostResult =
  | (CostResultMetadata & {
      status: "complete";
      knownSubtotalUsd: number;
      totalUsd: number;
      issues: [];
    })
  | (CostResultMetadata & {
      status: "incomplete";
      knownSubtotalUsd?: number;
      totalUsd?: never;
      issues: CostIssue[];
    });

interface InternalLineItem {
  category: TokenCategory;
  requestMode: "standard" | "batch";
  committedCapacityPercentage: number;
  committedCapacityMultiplier: Rational;
  tokens: number;
  requestCount: number;
  rate: Rational;
  multiplier: Rational;
  cost: Rational;
}

interface CalculationState {
  total: Rational;
  lineItems: InternalLineItem[];
  issues: CostIssue[];
}

const ZERO: Rational = { numerator: BigInt(0), denominator: BigInt(1) };
const ONE: Rational = { numerator: BigInt(1), denominator: BigInt(1) };

function greatestCommonDivisor(left: bigint, right: bigint): bigint {
  let a = left < BigInt(0) ? -left : left;
  let b = right < BigInt(0) ? -right : right;
  while (b !== BigInt(0)) {
    [a, b] = [b, a % b];
  }
  return a;
}

function rational(numerator: bigint, denominator: bigint): Rational {
  if (denominator === BigInt(0)) {
    throw new Error("A rational denominator cannot be zero.");
  }

  const sign = denominator < BigInt(0) ? BigInt(-1) : BigInt(1);
  const divisor = greatestCommonDivisor(numerator, denominator);
  return {
    numerator: (numerator / divisor) * sign,
    denominator: (denominator / divisor) * sign,
  };
}

function decimalRational(value: number): Rational {
  if (!Number.isFinite(value) || value < 0) {
    throw new Error(`Expected a finite nonnegative decimal, received ${value}.`);
  }

  const [mantissa, exponentText] = value.toString().toLowerCase().split("e");
  const exponent = exponentText === undefined ? 0 : Number(exponentText);
  const [whole, fractional = ""] = mantissa.split(".");
  const digits = `${whole}${fractional}`;
  let numerator = BigInt(digits);
  const scale = fractional.length - exponent;

  if (scale < 0) {
    numerator *= BigInt(10) ** BigInt(-scale);
    return rational(numerator, BigInt(1));
  }
  return rational(numerator, BigInt(10) ** BigInt(scale));
}

function add(left: Rational, right: Rational): Rational {
  return rational(
    left.numerator * right.denominator +
      right.numerator * left.denominator,
    left.denominator * right.denominator,
  );
}

function multiply(left: Rational, right: Rational): Rational {
  return rational(
    left.numerator * right.numerator,
    left.denominator * right.denominator,
  );
}

function divideByInteger(value: Rational, divisor: bigint): Rational {
  return rational(value.numerator, value.denominator * divisor);
}

function asNumber(value: Rational): number {
  return Number(value.numerator) / Number(value.denominator);
}

function roundedMicroDollars(value: Rational): bigint {
  const scaledNumerator = value.numerator * MICROS_PER_DOLLAR;
  const quotient = scaledNumerator / value.denominator;
  const remainder = scaledNumerator % value.denominator;
  return remainder * BigInt(2) >= value.denominator
    ? quotient + BigInt(1)
    : quotient;
}

function roundedUsd(value: Rational): number | undefined {
  const micros = roundedMicroDollars(value);
  if (
    micros > BigInt(Number.MAX_SAFE_INTEGER) ||
    micros < BigInt(Number.MIN_SAFE_INTEGER)
  ) {
    return undefined;
  }
  return Number(micros) / Number(MICROS_PER_DOLLAR);
}

function addIssue(
  state: CalculationState,
  code: CostIssueCode,
  message: string,
  category?: TokenCategory,
): void {
  if (
    state.issues.some(
      (issue) =>
        issue.code === code &&
        issue.message === message &&
        issue.category === category,
    )
  ) {
    return;
  }
  state.issues.push({ code, message, category });
}

function selectedModifiers(
  model: Model,
  request: CostRequest,
  state: CalculationState,
): ModelPricingModifier[] {
  const context = request.pricingContext;
  const requestedIds = context?.selectedModifierIds ?? [];
  const uniqueIds = new Set(requestedIds);

  if (uniqueIds.size !== requestedIds.length) {
    addIssue(
      state,
      "modifier-condition-unsatisfied",
      "A pricing modifier was selected more than once.",
    );
  }

  const modifiers = model.pricingModifiers ?? [];
  const selected: ModelPricingModifier[] = [];
  for (const id of uniqueIds) {
    const modifier = modifiers.find((candidate) => candidate.id === id);
    if (!modifier) {
      addIssue(
        state,
        "modifier-not-found",
        `Pricing modifier "${id}" is not defined for ${model.name}.`,
      );
      continue;
    }

    if (modifier.kind === "effective-date") {
      addIssue(
        state,
        "modifier-condition-unsatisfied",
        `Effective-date modifier "${modifier.name}" is applied from its documented date, not selected manually.`,
      );
      continue;
    }

    if (
      modifier.windowHours !== undefined &&
      context?.backgroundWindowHours !== modifier.windowHours
    ) {
      addIssue(
        state,
        "modifier-condition-unsatisfied",
        `Modifier "${modifier.name}" requires an explicitly matching background completion window.`,
      );
      continue;
    }

    if (
      modifier.kind === "background-completion" &&
      context?.backgroundWindowHours === undefined
    ) {
      addIssue(
        state,
        "modifier-condition-unsatisfied",
        `Modifier "${modifier.name}" requires an explicit background completion window.`,
      );
      continue;
    }

    if (modifier.effectiveFrom || modifier.effectiveThrough) {
      const pricedAt = context?.pricedAt?.slice(0, 10);
      if (!pricedAt) {
        addIssue(
          state,
          "pricing-date-required",
          `A pricing date is required to evaluate "${modifier.name}".`,
        );
        continue;
      }
      if (
        (modifier.effectiveFrom && pricedAt < modifier.effectiveFrom) ||
        (modifier.effectiveThrough && pricedAt > modifier.effectiveThrough)
      ) {
        addIssue(
          state,
          "modifier-not-effective",
          `Modifier "${modifier.name}" is not effective on ${pricedAt}.`,
        );
        continue;
      }
    }

    if (
      request.usage.isBatch &&
      (!modifier.appliesToRequestModes ||
        !modifier.appliesToRequestModes.includes("batch"))
    ) {
      addIssue(
        state,
        "modifier-mode-unknown",
        `The documentation does not establish whether "${modifier.name}" applies to Batch requests.`,
      );
      continue;
    }

    selected.push(modifier);
  }

  if (
    context?.backgroundWindowHours !== undefined &&
    !selected.some(
      (modifier) =>
        modifier.kind === "background-completion" &&
        modifier.windowHours === context.backgroundWindowHours,
    )
  ) {
    addIssue(
      state,
      "modifier-condition-unsatisfied",
      "A background completion window was supplied without its matching pricing modifier.",
    );
  }

  return selected;
}

function isCategoryApplicable(
  modifier: ModelPricingModifier,
  category: TokenCategory,
): boolean {
  if (category === "cached-input") {
    return (
      modifier.appliesTo.includes("cached-input") ||
      modifier.appliesTo.includes("cache-read")
    );
  }
  return modifier.appliesTo.includes(category);
}

function selectedModifierMultiplier(
  modifiers: ModelPricingModifier[],
  category: TokenCategory,
  state: CalculationState,
): Rational | undefined {
  const applicable = modifiers.filter((modifier) =>
    isCategoryApplicable(modifier, category),
  );
  if (applicable.length === 0) {
    return ONE;
  }
  if (applicable.length === 1) {
    return decimalRational(applicable[0].multiplier);
  }

  const combined = applicable.find(
    (modifier) =>
      modifier.combinedMultiplier !== undefined &&
      modifier.combinesWith?.some((id) =>
        applicable.some((candidate) => candidate.id === id),
      ),
  );

  if (combined) {
    const pairedIds = new Set([
      combined.id,
      ...(combined.combinesWith ?? []).filter((id) =>
        applicable.some((candidate) => candidate.id === id),
      ),
    ]);
    const remaining = applicable.filter(
      (modifier) => !pairedIds.has(modifier.id),
    );

    if (
      remaining.length > 0 &&
      remaining.some((modifier) => modifier.stacking !== "stacks")
    ) {
      addIssue(
        state,
        "modifier-stacking-unknown",
        `The combination of pricing modifiers for ${category} has undocumented stacking rules.`,
        category,
      );
      return undefined;
    }

    let multiplier = decimalRational(combined.combinedMultiplier!);
    for (const modifier of remaining) {
      multiplier = multiply(multiplier, decimalRational(modifier.multiplier));
    }
    return multiplier;
  }

  if (applicable.every((modifier) => modifier.stacking === "stacks")) {
    return applicable.reduce(
      (result, modifier) =>
        multiply(result, decimalRational(modifier.multiplier)),
      ONE,
    );
  }

  addIssue(
    state,
    "modifier-stacking-unknown",
    `The combination of pricing modifiers for ${category} has undocumented stacking rules.`,
    category,
  );
  return undefined;
}

function activeContextTier(model: Model, inputTokens: number) {
  return (model.contextPricingTiers ?? [])
    .filter((tier) => inputTokens > tier.inputTokensAbove)
    .sort((left, right) => right.inputTokensAbove - left.inputTokensAbove)[0];
}

function baseRate(
  model: Model,
  category: TokenCategory,
  isBatch: boolean,
  tier: ReturnType<typeof activeContextTier>,
): number | undefined {
  const rates = tier?.rates;
  if (isBatch) {
    if (category === "input") {
      return rates
        ? rates.batchInputPricePerMillionTokens
        : model.batchInputPricePerMillionTokens;
    }
    if (category === "output") {
      return rates
        ? rates.batchOutputPricePerMillionTokens
        : model.batchOutputPricePerMillionTokens;
    }
    if (category === "cached-input") {
      if (model.cachedInputPricingStatus === "standard-rate") {
        return rates
          ? rates.batchInputPricePerMillionTokens
          : model.batchInputPricePerMillionTokens;
      }
      return rates
        ? rates.batchCachedInputPricePerMillionTokens
        : model.batchCachedInputPricePerMillionTokens;
    }
    return undefined;
  }

  if (category === "input") {
    return rates ? rates.inputPricePerMillionTokens : model.inputPricePerMillionTokens;
  }
  if (category === "output") {
    return rates
      ? rates.outputPricePerMillionTokens
      : model.outputPricePerMillionTokens;
  }
  if (category === "cached-input") {
    if (model.cachedInputPricingStatus === "standard-rate") {
      return rates
        ? rates.inputPricePerMillionTokens
        : model.inputPricePerMillionTokens;
    }
    return rates
      ? (rates.cachedInputPricePerMillionTokens ??
          rates.cacheReadPricePerMillionTokens)
      : (model.cachedInputPricePerMillionTokens ??
          model.cacheReadPricePerMillionTokens);
  }
  return undefined;
}

function ttlRate(
  rates:
    | { ttlMinutes: number; pricePerMillionTokens: number }[]
    | undefined,
  ttlMinutes: number | undefined,
): number | undefined {
  if (ttlMinutes === undefined) {
    return undefined;
  }
  return rates?.find((rate) => rate.ttlMinutes === ttlMinutes)
    ?.pricePerMillionTokens;
}

function timeMultiplier(
  model: Model,
  request: CostRequest,
  category: TokenCategory,
  state: CalculationState,
): Rational | undefined {
  const schedule = model.timePricingSchedule;
  if (!schedule || !schedule.appliesTo.some((item) => isTimeCategory(item, category))) {
    return ONE;
  }

  if (schedule.timezone !== "UTC") {
    addIssue(
      state,
      "context-rate-unavailable",
      `Time pricing timezone "${schedule.timezone}" is not supported by the deterministic engine.`,
      category,
    );
    return undefined;
  }

  const pricedAt = request.pricingContext?.pricedAt;
  if (!pricedAt) {
    addIssue(
      state,
      "pricing-date-required",
      "A UTC pricing timestamp is required for this model's time-dependent rates.",
      category,
    );
    return undefined;
  }

  const date = new Date(pricedAt);
  const dayOfWeek = ((date.getUTCDay() + 6) % 7) + 1;
  const minuteOfDay = date.getUTCHours() * 60 + date.getUTCMinutes();
  const insidePeakWindow = schedule.peakWindows.some((window) => {
    const [startHour, startMinute] = window.startUTC.split(":").map(Number);
    const [endHour, endMinute] = window.endUTC.split(":").map(Number);
    const start = startHour * 60 + startMinute;
    const end = endHour * 60 + endMinute;
    return (
      window.daysOfWeek.includes(dayOfWeek) &&
      minuteOfDay >= start &&
      minuteOfDay < end
    );
  });

  if (!insidePeakWindow) {
    return decimalRational(schedule.offPeakMultiplier);
  }

  if (request.pricingContext?.isExcludedHoliday === undefined) {
    addIssue(
      state,
      "holiday-status-required",
      "Holiday status is required during a peak window because the provider excludes public holidays.",
      category,
    );
    return undefined;
  }

  return request.pricingContext.isExcludedHoliday
    ? decimalRational(schedule.offPeakMultiplier)
    : ONE;
}

function isTimeCategory(
  scheduleCategory: string,
  category: TokenCategory,
): boolean {
  if (category === "cached-input") {
    return scheduleCategory === "cached-input" || scheduleCategory === "cache-read";
  }
  return scheduleCategory === category;
}

function cacheWriteRate(
  model: Model,
  request: CostRequest,
  tier: ReturnType<typeof activeContextTier>,
  modifiers: ModelPricingModifier[],
  state: CalculationState,
): Rational | undefined {
  const usage = request.usage;
  const context = request.pricingContext;
  const writes = usage.isBatch
    ? tier?.rates.batchCacheWritePricesPerMillionTokens ??
      (tier ? undefined : model.batchCacheWritePricesPerMillionTokens)
    : tier?.rates.cacheWritePricesPerMillionTokens ??
      (tier ? undefined : model.cacheWritePricesPerMillionTokens);
  const directRate = ttlRate(writes, usage.cacheWriteTtlMinutes);
  if (directRate !== undefined) {
    return decimalRational(directRate);
  }

  const formulas = (model.pricingModifiers ?? []).filter(
    (modifier) =>
      modifier.rateFormula === "selected-input-rate" &&
      modifier.appliesTo.includes("cache-write") &&
      modifier.ttlMinutes === usage.cacheWriteTtlMinutes,
  );
  if (formulas.length !== 1) {
    addIssue(
      state,
      "cache-write-rate-unavailable",
      usage.isBatch
        ? "Batch cache-write pricing is not documented for this model and TTL."
        : `Cache-write pricing is not documented for this model at a ${usage.cacheWriteTtlMinutes}-minute TTL.`,
      "cache-write",
    );
    return undefined;
  }

  const formula = formulas[0];
  if (
    usage.isBatch &&
    (!formula.appliesToRequestModes ||
      !formula.appliesToRequestModes.includes("batch"))
  ) {
    addIssue(
      state,
      "cache-write-rate-unavailable",
      "The documented cache-write formula does not establish a Batch cache-write rate.",
      "cache-write",
    );
    return undefined;
  }

  if (formula.effectiveFrom || formula.effectiveThrough) {
    const pricedAt = context?.pricedAt?.slice(0, 10);
    if (!pricedAt) {
      addIssue(
        state,
        "pricing-date-required",
        `A pricing date is required to evaluate "${formula.name}".`,
        "cache-write",
      );
      return undefined;
    }
    if (
      (formula.effectiveFrom && pricedAt < formula.effectiveFrom) ||
      (formula.effectiveThrough && pricedAt > formula.effectiveThrough)
    ) {
      addIssue(
        state,
        "cache-write-rate-unavailable",
        `The cache-write rate formula "${formula.name}" is not effective on ${pricedAt}.`,
        "cache-write",
      );
      return undefined;
    }
  }

  const inputRate = baseRate(model, "input", usage.isBatch, tier);
  if (inputRate === undefined) {
    addIssue(
      state,
      "pricing-formula-unavailable",
      "The cache-write formula's matching input rate is unavailable.",
      "cache-write",
    );
    return undefined;
  }

  const inputModifier = selectedModifierMultiplier(modifiers, "input", state);
  if (!inputModifier) {
    return undefined;
  }
  const inputTime = timeMultiplier(model, request, "input", state);
  if (!inputTime) {
    return undefined;
  }
  if (
    inputTime.numerator !== inputTime.denominator &&
    inputModifier.numerator !== inputModifier.denominator
  ) {
    addIssue(
      state,
      "time-modifier-stacking-unknown",
      "The interaction between the time-based rate and selected input modifiers is not documented.",
      "cache-write",
    );
    return undefined;
  }

  let selectedInputRate = decimalRational(inputRate);
  selectedInputRate = multiply(selectedInputRate, inputModifier);
  selectedInputRate = multiply(selectedInputRate, inputTime);
  const derivedRate = multiply(
    selectedInputRate,
    decimalRational(formula.multiplier),
  );

  if (
    derivedRate.numerator === BigInt(0) &&
    inputRate > 0 &&
    inputModifier.numerator === BigInt(0)
  ) {
    addIssue(
      state,
      "cache-write-rate-unavailable",
      "A zero cache-write price cannot be inferred from a zero-priced input tier without explicit cache-write pricing.",
      "cache-write",
    );
    return undefined;
  }

  return derivedRate;
}

function resolveRate(
  model: Model,
  request: CostRequest,
  category: TokenCategory,
  tier: ReturnType<typeof activeContextTier>,
  modifiers: ModelPricingModifier[],
  state: CalculationState,
): Rational | undefined {
  const usage = request.usage;

  if (category === "cached-input" || category === "cache-write") {
    if (model.supportsPromptCaching === "unknown") {
      addIssue(
        state,
        "cache-capability-unknown",
        "Prompt-cache support is not documented for this model.",
        category,
      );
    }
    if (!model.supportsPromptCaching) {
      addIssue(
        state,
        "cache-unsupported",
        "Prompt caching is not supported for this model.",
        category,
      );
      return undefined;
    }
    if (
      category === "cached-input" &&
      model.cachedInputPricingStatus === "unknown"
    ) {
      addIssue(
        state,
        "cache-pricing-unknown",
        "Cached-input pricing is not documented for this model.",
        category,
      );
    }
    if (
      model.supportsPromptCaching === "unknown" ||
      (category === "cached-input" &&
        model.cachedInputPricingStatus === "unknown")
    ) {
      return undefined;
    }
  }

  if (category === "cache-write") {
    return cacheWriteRate(model, request, tier, modifiers, state);
  }

  const rate = baseRate(model, category, usage.isBatch, tier);
  if (rate !== undefined) {
    return decimalRational(rate);
  }

  const code: CostIssueCode = usage.isBatch
    ? "batch-rate-unavailable"
    : category === "cached-input"
      ? "cache-rate-unavailable"
      : tier
        ? "context-rate-unavailable"
        : "batch-rate-unavailable";
  const message = usage.isBatch
    ? `A documented Batch ${category} rate is unavailable for this model.`
    : tier
      ? `A documented ${category} rate is unavailable above the ${tier.inputTokensAbove}-token context threshold.`
      : `A documented ${category} rate is unavailable for this model.`;
  addIssue(state, code, message, category);
  return undefined;
}

function committedCapacityMultiplier(
  model: Model,
  request: CostRequest,
  category: TokenCategory | undefined,
  state: CalculationState,
): Rational | undefined {
  const percentage = request.usage.committedCapacityPercentage ?? 0;
  if (percentage === 0) {
    return ONE;
  }

  const pricing = model.committedCapacityPricing;
  if (!pricing || pricing.status === "unknown") {
    addIssue(
      state,
      "commitment-eligibility-unknown",
      "Committed-capacity eligibility and pricing are not documented for this model.",
      category,
    );
    return undefined;
  }
  if (pricing.status === "unsupported") {
    addIssue(
      state,
      "commitment-unsupported",
      "Committed-capacity pricing is not supported for this model.",
      category,
    );
    return undefined;
  }

  const requestMode = request.usage.isBatch ? "batch" : "standard";
  if (!pricing.appliesToRequestModes?.includes(requestMode)) {
    addIssue(
      state,
      "commitment-mode-unsupported",
      `Committed-capacity pricing is not documented for ${requestMode} requests.`,
      category,
    );
    return undefined;
  }

  if (
    (request.pricingContext?.selectedModifierIds?.length ?? 0) > 0 ||
    (category
      ? (model.timePricingSchedule?.appliesTo.some((item) =>
          isTimeCategory(item, category),
        ) ?? false)
      : (model.timePricingSchedule?.appliesTo.length ?? 0) > 0)
  ) {
    addIssue(
      state,
      "commitment-stacking-unknown",
      "Combining committed-capacity pricing with selected or time-based pricing modifiers is not documented.",
      category,
    );
    return undefined;
  }

  if (category === undefined) {
    return ONE;
  }
  const categoryKey =
    category === "cached-input"
      ? "cachedInput"
      : category === "cache-write"
        ? "cacheWrite"
        : category;
  const committedRateMultiplier = pricing.multipliers?.[categoryKey];
  if (committedRateMultiplier === undefined) {
    addIssue(
      state,
      "commitment-rate-unavailable",
      `A committed-capacity ${category} rate is not documented for this model.`,
      category,
    );
    return undefined;
  }

  const committedShare = decimalRational(percentage / 100);
  const standardShare = decimalRational((100 - percentage) / 100);
  return add(
    standardShare,
    multiply(committedShare, decimalRational(committedRateMultiplier)),
  );
}

function computeRequest(
  model: Model,
  request: CostRequest,
  requestCount: number,
): CalculationState {
  const state: CalculationState = {
    total: ZERO,
    lineItems: [],
    issues: [],
  };
  const usage = request.usage;
  const cachedInputTokens = usage.cachedInputTokens ?? 0;
  const cacheWriteTokens = usage.cacheWriteTokens ?? 0;
  const plainInputTokens =
    usage.inputTokens - cachedInputTokens - cacheWriteTokens;
  const tier = activeContextTier(model, usage.inputTokens);
  const issueCountBeforeSelection = state.issues.length;
  const modifiers = selectedModifiers(model, request, state);
  if (usage.isBatch && model.supportsBatch === "unknown") {
    addIssue(
      state,
      "batch-eligibility-unknown",
      "Batch eligibility is not documented for this model.",
    );
  } else if (usage.isBatch && !model.supportsBatch) {
    addIssue(
      state,
      "batch-unsupported",
      "Batch requests are not supported for this model.",
    );
  }
  if (state.issues.length > issueCountBeforeSelection) {
    return state;
  }
  if (
    committedCapacityMultiplier(
      model,
      request,
      undefined,
      state,
    ) === undefined
  ) {
    return state;
  }

  const categories: [TokenCategory, number][] = [
    ["input", plainInputTokens],
    ["cached-input", cachedInputTokens],
    ["cache-write", cacheWriteTokens],
    ["output", usage.outputTokens],
  ];

  for (const [category, tokens] of categories) {
    if (tokens === 0) {
      continue;
    }

    const rate = resolveRate(model, request, category, tier, modifiers, state);
    if (rate === undefined) {
      continue;
    }
    const commitmentMultiplier = committedCapacityMultiplier(
      model,
      request,
      category,
      state,
    );
    if (commitmentMultiplier === undefined) {
      continue;
    }
    const effectiveRate = multiply(rate, commitmentMultiplier);

    const modifier = selectedModifierMultiplier(modifiers, category, state);
    if (!modifier) {
      continue;
    }
    const timed = timeMultiplier(model, request, category, state);
    if (!timed) {
      continue;
    }
    if (
      timed.numerator !== timed.denominator &&
      modifier.numerator !== modifier.denominator
    ) {
      addIssue(
        state,
        "time-modifier-stacking-unknown",
        `The interaction between time-based pricing and selected modifiers for ${category} is not documented.`,
        category,
      );
      continue;
    }

    const combinedMultiplier = multiply(modifier, timed);
    const lineCost = divideByInteger(
      multiply(
        multiply(
          multiply(effectiveRate, rational(BigInt(tokens), BigInt(1))),
          rational(BigInt(requestCount), BigInt(1)),
        ),
        combinedMultiplier,
      ),
      MILLION,
    );
    state.total = add(state.total, lineCost);
    state.lineItems.push({
      category,
      requestMode: usage.isBatch ? "batch" : "standard",
      committedCapacityPercentage:
        usage.committedCapacityPercentage ?? 0,
      tokens,
      requestCount,
      rate,
      committedCapacityMultiplier: commitmentMultiplier,
      multiplier: combinedMultiplier,
      cost: lineCost,
    });
  }

  return state;
}

function resultFromState(model: Model, state: CalculationState): CostResult {
  const knownSubtotalUsd = roundedUsd(state.total);
  const warnings =
    model.apiModelIdStatus === "needs-review"
      ? ["The model's API ID needs review; the estimate uses its documented display-name pricing."]
      : [];

  if (knownSubtotalUsd === undefined) {
    addIssue(
      state,
      "result-out-of-range",
      "The calculated subtotal exceeds the supported exact USD output range.",
    );
  }

  const lineItems: CostLineItem[] = [];
  for (const line of state.lineItems) {
    const ratePerMillionTokens = asNumber(line.rate);
    const multiplier = asNumber(line.multiplier);
    const committedCapacityMultiplier = asNumber(
      line.committedCapacityMultiplier,
    );
    const costUsd = asNumber(line.cost);
    if (
      !Number.isFinite(ratePerMillionTokens) ||
      !Number.isFinite(multiplier) ||
      !Number.isFinite(committedCapacityMultiplier) ||
      !Number.isFinite(costUsd)
    ) {
      addIssue(
        state,
        "result-out-of-range",
        "A line-item value exceeds the supported numeric output range.",
        line.category,
      );
      continue;
    }
    lineItems.push({
      category: line.category,
      requestMode: line.requestMode,
      committedCapacityPercentage: line.committedCapacityPercentage,
      committedCapacityMultiplier,
      tokens: line.tokens,
      requestCount: line.requestCount,
      ratePerMillionTokens,
      multiplier,
      costUsd,
    });
  }
  const metadata = {
    id: model.id,
    name: model.name,
    provider: model.provider,
    pricingSourceUrl: model.pricingSourceUrl,
    pricingVerifiedAt: model.pricingVerifiedAt,
  };
  const pricingSources: CostPricingSource[] = [
    {
      name: model.name,
      provider: model.provider,
      pricingSourceUrl: model.pricingSourceUrl,
      pricingVerifiedAt: model.pricingVerifiedAt,
    },
  ];
  if (
    state.lineItems.some(
      (line) => line.committedCapacityPercentage > 0,
    ) &&
    model.committedCapacityPricing?.status === "documented" &&
    model.committedCapacityPricing.pricingSourceUrl &&
    model.committedCapacityPricing.pricingVerifiedAt
  ) {
    pricingSources.push({
      name: `${model.name} committed capacity`,
      provider: model.provider,
      pricingSourceUrl: model.committedCapacityPricing.pricingSourceUrl,
      pricingVerifiedAt: model.committedCapacityPricing.pricingVerifiedAt,
    });
  }

  if (state.issues.length > 0 || knownSubtotalUsd === undefined) {
    return {
      status: "incomplete",
      model: metadata,
      ...(knownSubtotalUsd === undefined || lineItems.length === 0
        ? {}
        : { knownSubtotalUsd }),
      lineItems,
      pricingSources,
      issues: state.issues,
      warnings,
    };
  }

  return {
    status: "complete",
    model: metadata,
    knownSubtotalUsd,
    totalUsd: knownSubtotalUsd,
    lineItems,
    pricingSources,
    issues: [],
    warnings,
  };
}

function mergeState(target: CalculationState, source: CalculationState): void {
  target.total = add(target.total, source.total);
  target.lineItems.push(...source.lineItems);
  for (const issue of source.issues) {
    addIssue(target, issue.code, issue.message, issue.category);
  }
}

function validateWorkloadModel(model: Model, input: WorkloadCostInput): void {
  if (input.workload.model !== model.id) {
    throw new Error(
      `Workload model "${input.workload.model}" does not match catalogue model "${model.id}".`,
    );
  }
  if (input.workload.provider !== model.provider) {
    throw new Error(
      `Workload provider "${input.workload.provider}" does not match model provider "${model.provider}".`,
    );
  }
}

export function calculateRequestCost(
  model: Model,
  request: CostRequest,
): CostResult {
  const parsedModel = modelSchema.parse(model);
  const parsedRequest = costRequestSchema.parse(request);
  const state = computeRequest(parsedModel, parsedRequest, 1);
  return resultFromState(parsedModel, state);
}

export function calculateWorkloadCost(
  model: Model,
  input: WorkloadCostInput,
): CostResult {
  const parsedModel = modelSchema.parse(model);
  const parsedInput = workloadCostInputSchema.parse(input);
  validateWorkloadModel(parsedModel, parsedInput);

  if (!Number.isSafeInteger(parsedInput.workload.monthlyRequestVolume)) {
    throw new Error("monthlyRequestVolume must be a safe integer.");
  }

  const state: CalculationState = {
    total: ZERO,
    lineItems: [],
    issues: [],
  };

  for (const scenario of parsedInput.scenarios) {
    mergeState(
      state,
      computeRequest(parsedModel, scenario.request, scenario.requestCount),
    );
  }
  return resultFromState(parsedModel, state);
}
