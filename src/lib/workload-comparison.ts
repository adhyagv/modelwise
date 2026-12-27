import { allModels } from "@/data/model-registry";
import type { Model } from "@/types/model";
import {
  workloadComparisonInputSchema,
  type WorkloadComparisonInput,
  type WorkloadRoutingAllocation,
} from "@/types/workload-comparison";
import type { WorkloadCostInput } from "@/types/cost-calculation";
import {
  calculateWorkloadCost,
  type CostIssue,
  type CostLineItem,
  type CostPricingSource,
  type CostResult,
} from "./cost-engine";

const tierRank = {
  low: 0,
  standard: 1,
  high: 2,
} as const;

type ModelQualityTier = Model["qualityTier"];

interface ComparisonModelMetadata {
  id: string;
  name: string;
  provider: string;
  qualityTier: ModelQualityTier;
  apiModelIdStatus: Model["apiModelIdStatus"];
  pricingSourceUrl: string;
  pricingVerifiedAt: string;
}

export interface RankedModelComparison extends ComparisonModelMetadata {
  status: "ranked";
  pricingVerificationStatus: "verified" | "model-id-needs-review";
  estimatedMonthlyCostUsd: number;
  costPerRequestUsd: number;
  potentialMonthlySavingsUsd?: number;
  potentialAnnualSavingsUsd?: number;
  savingsPercentage?: number;
  lineItems: CostLineItem[];
  pricingSources: CostPricingSource[];
  warnings: string[];
}

export interface OptimizationScenario {
  status: "complete" | "incomplete" | "not-configured";
  baselineMonthlyCostUsd?: number;
  estimatedMonthlyCostUsd?: number;
  monthlySavingsUsd?: number;
  annualSavingsUsd?: number;
  savingsPercentage?: number;
  issues: CostIssue[];
  assumptions: string[];
  lineItems: CostLineItem[];
  pricingSources: CostPricingSource[];
}

export interface ModelOptimizationScenarios {
  modelId: string;
  modelName: string;
  promptCaching: OptimizationScenario;
  batch: OptimizationScenario;
  committedCapacity: OptimizationScenario;
}

export interface RoutedModelAllocation {
  modelId: string;
  modelName: string;
  provider: string;
  percentage: number;
  requestCount: number;
  monthlyCostUsd: number;
  pricingSources: CostPricingSource[];
  lineItems: CostLineItem[];
}

export type RoutingComparison =
  | { status: "not-configured" }
  | {
      status: "incomplete";
      reason: string;
      issues: CostIssue[];
      allocations: [];
    }
  | {
      status: "complete";
      baselineMonthlyCostUsd: number;
      estimatedMonthlyCostUsd: number;
      monthlySavingsUsd: number;
      annualSavingsUsd?: number;
      savingsPercentage?: number;
      allocations: RoutedModelAllocation[];
      assumptions: string[];
      pricingSources: CostPricingSource[];
    };

type BaselineComparison = {
  model: ComparisonModelMetadata;
} & (
    | {
        status: "complete";
        pricingVerificationStatus: "verified" | "model-id-needs-review";
        estimatedMonthlyCostUsd: number;
        costPerRequestUsd: number;
        estimatedAnnualCostUsd?: number;
        lineItems: CostLineItem[];
        pricingSources: CostPricingSource[];
        issues: [];
        warnings: string[];
      }
    | {
        status: "incomplete";
        pricingVerificationStatus: "incomplete";
        issues: CostIssue[];
        warnings: string[];
      }
  );

export interface ExcludedModelComparison extends ComparisonModelMetadata {
  status: "excluded";
  pricingVerificationStatus: "incomplete" | "not-calculated";
  exclusionReason: string;
  issues: CostIssue[];
  warnings: string[];
}

export interface WorkloadComparisonResult {
  input: WorkloadComparisonInput;
  calculatedAt: string;
  assumptions: string[];
  baseline: BaselineComparison;
  ranked: RankedModelComparison[];
  excluded: ExcludedModelComparison[];
  optimizationScenarios: ModelOptimizationScenarios[];
  routing: RoutingComparison;
}

type CompleteCostResult = Extract<CostResult, { status: "complete" }>;

function metadata(model: Model): ComparisonModelMetadata {
  return {
    id: model.id,
    name: model.name,
    provider: model.provider,
    qualityTier: model.qualityTier,
    apiModelIdStatus: model.apiModelIdStatus,
    pricingSourceUrl: model.pricingSourceUrl,
    pricingVerifiedAt: model.pricingVerifiedAt,
  };
}

function buildEngineInput(
  model: Model,
  input: WorkloadComparisonInput,
  options: {
    requestCount?: number;
    requestMode?: "standard" | "batch";
    includeCache?: boolean;
    committedCapacityPercentage?: number;
  } = {},
): WorkloadCostInput {
  const requestCount = options.requestCount ?? input.monthlyRequestVolume;
  const requestMode =
    options.requestMode ??
    (input.batchProcessingPreference === "batch" ? "batch" : "standard");
  const includeCache = options.includeCache ?? true;
  if (includeCache && input.cacheWriteTokensPerRequest > 0 &&
    input.cacheWriteTtlMinutes === undefined) {
    throw new Error("A cache-write TTL is required when cache writes are present.");
  }

  const isBatch = requestMode === "batch";
  return {
    workload: {
      id: `comparison-${model.id}`,
      name: "Workload comparison",
      provider: model.provider,
      model: model.id,
      monthlyRequestVolume: requestCount,
      averageInputTokensPerRequest: input.averageInputTokensPerRequest,
      averageOutputTokensPerRequest: input.averageOutputTokensPerRequest,
      taskType: "Model comparison",
      requiredQualityTier: input.requiredQualityTier,
      repeatedPrefixPercentage: 0,
      batchEligiblePercentage: isBatch ? 100 : 0,
    },
    scenarios: [
      {
        requestCount,
        request: {
          usage: {
            inputTokens: input.averageInputTokensPerRequest,
            cachedInputTokens: includeCache
              ? input.cachedInputTokensPerRequest
              : 0,
            cacheWriteTokens: includeCache
              ? input.cacheWriteTokensPerRequest
              : 0,
            ...(includeCache && input.cacheWriteTokensPerRequest > 0
              ? { cacheWriteTtlMinutes: input.cacheWriteTtlMinutes }
              : {}),
            outputTokens: input.averageOutputTokensPerRequest,
            isBatch,
            committedCapacityPercentage:
              options.committedCapacityPercentage ?? 0,
          },
        },
      },
    ],
  };
}

function toMicroDollars(amount: number): bigint {
  return BigInt(Math.round(amount * 1_000_000));
}

function microDollarsToUsd(amount: bigint): number | undefined {
  if (
    amount > BigInt(Number.MAX_SAFE_INTEGER) ||
    amount < BigInt(Number.MIN_SAFE_INTEGER)
  ) {
    return undefined;
  }
  return Number(amount) / 1_000_000;
}

function isCompatibleTier(
  candidate: ModelQualityTier,
  required: ModelQualityTier,
): boolean {
  return tierRank[candidate] >= tierRank[required];
}

function annualize(monthlyUsd: number): number | undefined {
  const annualMicros = toMicroDollars(monthlyUsd) * BigInt(12);
  if (
    annualMicros > BigInt(Number.MAX_SAFE_INTEGER) ||
    annualMicros < BigInt(Number.MIN_SAFE_INTEGER)
  ) {
    return undefined;
  }
  return Number(annualMicros) / 1_000_000;
}

function savingsPercentage(
  baselineUsd: number,
  estimatedUsd: number,
): number | undefined {
  return baselineUsd === 0
    ? undefined
    : ((baselineUsd - estimatedUsd) / baselineUsd) * 100;
}

function scenarioComparison(
  baseline: CostResult,
  estimate: CostResult,
  assumptions: string[],
): OptimizationScenario {
  if (baseline.status !== "complete" || estimate.status !== "complete") {
    return {
      status: "incomplete",
      issues: [
        ...(baseline.status === "incomplete" ? baseline.issues : []),
        ...(estimate.status === "incomplete" ? estimate.issues : []),
      ],
      assumptions,
      lineItems: estimate.lineItems,
      pricingSources: estimate.pricingSources,
    };
  }

  const monthlySavingsUsd = microDollarsToUsd(
    toMicroDollars(baseline.totalUsd) - toMicroDollars(estimate.totalUsd),
  );
  return {
    status: "complete",
    baselineMonthlyCostUsd: baseline.totalUsd,
    estimatedMonthlyCostUsd: estimate.totalUsd,
    ...(monthlySavingsUsd === undefined
      ? {}
      : {
          monthlySavingsUsd,
          ...(annualize(monthlySavingsUsd) === undefined
            ? {}
            : { annualSavingsUsd: annualize(monthlySavingsUsd) }),
          ...(savingsPercentage(baseline.totalUsd, estimate.totalUsd) ===
          undefined
            ? {}
            : {
                savingsPercentage: savingsPercentage(
                  baseline.totalUsd,
                  estimate.totalUsd,
                ),
              }),
        }),
    issues: [],
    assumptions,
    lineItems: estimate.lineItems,
    pricingSources: estimate.pricingSources,
  };
}

function notConfiguredScenario(assumptions: string[]): OptimizationScenario {
  return {
    status: "not-configured",
    issues: [],
    assumptions,
    lineItems: [],
    pricingSources: [],
  };
}

function distributeRequests(
  monthlyRequestVolume: number,
  allocations: WorkloadRoutingAllocation[],
): number[] {
  const exact = allocations.map((allocation, index) => {
    const scaled = BigInt(monthlyRequestVolume) * BigInt(allocation.percentage);
    return {
      index,
      count: Number(scaled / BigInt(100)),
      remainder: scaled % BigInt(100),
      modelId: allocation.modelId,
    };
  });
  let unassigned =
    monthlyRequestVolume -
    exact.reduce((total, allocation) => total + allocation.count, 0);
  const remainderOrder = [...exact].sort((left, right) => {
    if (left.remainder !== right.remainder) {
      return left.remainder > right.remainder ? -1 : 1;
    }
    return left.modelId < right.modelId
      ? -1
      : left.modelId > right.modelId
        ? 1
        : 0;
  });
  for (let index = 0; unassigned > 0; index += 1) {
    exact[remainderOrder[index].index].count += 1;
    unassigned -= 1;
  }
  return exact.map((allocation) => allocation.count);
}

function compareRouting(
  input: WorkloadComparisonInput,
  models: readonly Model[],
): RoutingComparison {
  const routingAllocations = input.routingAllocations ?? [];
  if (routingAllocations.length === 0) {
    return { status: "not-configured" };
  }

  const modelById = new Map(models.map((model) => [model.id, model]));
  const routeModels = routingAllocations.map((allocation) => ({
    allocation,
    model: modelById.get(allocation.modelId),
  }));
  const unknownRoute = routeModels.find(({ model }) => !model);
  if (unknownRoute) {
    return {
      status: "incomplete",
      reason: `Routed model "${unknownRoute.allocation.modelId}" is not in the model catalogue.`,
      issues: [],
      allocations: [],
    };
  }
  const belowTier = routeModels.find(
    ({ model }) =>
      model && !isCompatibleTier(model.qualityTier, input.requiredQualityTier),
  );
  if (belowTier?.model) {
    return {
      status: "incomplete",
      reason: `${belowTier.model.name} is below the required ${input.requiredQualityTier} quality tier.`,
      issues: [],
      allocations: [],
    };
  }

  const baselineModel = modelById.get(input.baselineModelId);
  if (!baselineModel) {
    return {
      status: "incomplete",
      reason: "The baseline model is not in the model catalogue.",
      issues: [],
      allocations: [],
    };
  }

  const baselineResult = calculateWorkloadCost(
    baselineModel,
    buildEngineInput(baselineModel, input, {
      requestMode: "standard",
      includeCache: false,
    }),
  );
  if (baselineResult.status !== "complete") {
    return {
      status: "incomplete",
      reason: "The baseline has incomplete standard, uncached pricing.",
      issues: baselineResult.issues,
      allocations: [],
    };
  }

  const requestCounts = distributeRequests(
    input.monthlyRequestVolume,
    routingAllocations,
  );
  const allocations: RoutedModelAllocation[] = [];
  let totalMicroDollars = BigInt(0);
  const pricingSources = new Map<string, CostPricingSource>();

  for (const [index, route] of routeModels.entries()) {
    const model = route.model!;
    const requestCount = requestCounts[index];
    if (requestCount === 0) {
      allocations.push({
        modelId: model.id,
        modelName: model.name,
        provider: model.provider,
        percentage: route.allocation.percentage,
        requestCount: 0,
        monthlyCostUsd: 0,
        pricingSources: [],
        lineItems: [],
      });
      continue;
    }

    const result = calculateWorkloadCost(
      model,
      buildEngineInput(model, input, {
        requestCount,
        requestMode: "standard",
        includeCache: false,
      }),
    );
    if (result.status !== "complete") {
      return {
        status: "incomplete",
        reason: `${model.name} has incomplete pricing for its routed workload share.`,
        issues: result.issues,
        allocations: [],
      };
    }

    totalMicroDollars += toMicroDollars(result.totalUsd);
    for (const source of result.pricingSources) {
      pricingSources.set(source.pricingSourceUrl, source);
    }
    allocations.push({
      modelId: model.id,
      modelName: model.name,
      provider: model.provider,
      percentage: route.allocation.percentage,
      requestCount,
      monthlyCostUsd: result.totalUsd,
      pricingSources: result.pricingSources,
      lineItems: result.lineItems,
    });
  }

  if (totalMicroDollars > BigInt(Number.MAX_SAFE_INTEGER)) {
    return {
      status: "incomplete",
      reason: "The routed monthly total exceeds the supported exact USD range.",
      issues: [],
      allocations: [],
    };
  }
  const estimatedMonthlyCostUsd =
    Number(totalMicroDollars) / 1_000_000;
  const monthlySavingsUsd = microDollarsToUsd(
    toMicroDollars(baselineResult.totalUsd) - totalMicroDollars,
  );
  if (monthlySavingsUsd === undefined) {
    return {
      status: "incomplete",
      reason: "The routed savings delta exceeds the supported exact USD range.",
      issues: [],
      allocations: [],
    };
  }
  return {
    status: "complete",
    baselineMonthlyCostUsd: baselineResult.totalUsd,
    estimatedMonthlyCostUsd,
    monthlySavingsUsd,
    annualSavingsUsd: annualize(monthlySavingsUsd),
    savingsPercentage: savingsPercentage(
      baselineResult.totalUsd,
      estimatedMonthlyCostUsd,
    ),
    allocations,
    assumptions: [
      "Uses the manually specified request shares; no per-request task mix or benchmark-based quality routing is inferred.",
      "Compares standard, uncached pricing against the same baseline model under standard, uncached pricing.",
      "Routing savings are a separate alternative and are not added to caching, Batch, or commitment savings.",
    ],
    pricingSources: [...pricingSources.values()],
  };
}

export function compareWorkloadAcrossModels(
  input: WorkloadComparisonInput,
  models: readonly Model[] = allModels,
  calculatedAt = "not-provided",
): WorkloadComparisonResult {
  const parsedInput = workloadComparisonInputSchema.parse(input);
  const baselineModel = models.find(
    (model) => model.id === parsedInput.baselineModelId,
  );

  if (!baselineModel) {
    throw new Error(
      `Baseline model "${parsedInput.baselineModelId}" is not in the model catalogue.`,
    );
  }
  if (!isCompatibleTier(baselineModel.qualityTier, parsedInput.requiredQualityTier)) {
    throw new Error(
      `Baseline model "${baselineModel.name}" is below the required quality tier.`,
    );
  }

  const excluded: ExcludedModelComparison[] = [];
  const optimizationScenarios: ModelOptimizationScenarios[] = [];
  const evaluated: {
    model: Model;
    result: CompleteCostResult;
  }[] = [];

  for (const model of models) {
    if (!isCompatibleTier(model.qualityTier, parsedInput.requiredQualityTier)) {
      excluded.push({
        ...metadata(model),
        status: "excluded",
        pricingVerificationStatus: "not-calculated",
        exclusionReason: `Below the required ${parsedInput.requiredQualityTier} quality tier.`,
        issues: [],
        warnings: [],
      });
      continue;
    }

    const standardUncached = calculateWorkloadCost(
      model,
      buildEngineInput(model, parsedInput, {
        requestMode: "standard",
        includeCache: false,
      }),
    );
    const promptCaching =
      parsedInput.cachedInputTokensPerRequest > 0 ||
      parsedInput.cacheWriteTokensPerRequest > 0
        ? scenarioComparison(
            standardUncached,
            calculateWorkloadCost(
              model,
              buildEngineInput(model, parsedInput, {
                requestMode: "standard",
                includeCache: true,
              }),
            ),
            [
              "Uses only the explicitly entered cached-input and cache-write token counts and TTL.",
              "Compared independently with standard, uncached pricing; this delta is not added to Batch, routing, or commitment savings.",
            ],
          )
        : notConfiguredScenario([
            "Enter explicit cached-input or cache-write token counts to evaluate prompt-cache pricing.",
          ]);
    const batchScenario = scenarioComparison(
      standardUncached,
      calculateWorkloadCost(
        model,
        buildEngineInput(model, parsedInput, {
          requestMode: "batch",
          includeCache: false,
        }),
      ),
      [
        "Assumes 100% of requests are Batch-eligible and processes them in Batch mode.",
        "Compared independently with standard, uncached pricing; cache, routing, and commitment savings are not included.",
      ],
    );
    const committedCapacity = scenarioComparison(
      standardUncached,
      calculateWorkloadCost(
        model,
        buildEngineInput(model, parsedInput, {
          requestMode: "standard",
          includeCache: false,
          committedCapacityPercentage: 20,
        }),
      ),
      [
        "Assumes 20% of token usage receives documented committed-capacity pricing; this is a usage-share assumption, not a 20% discount.",
        "Compared independently with standard, uncached pricing; other optimization savings are not included.",
      ],
    );
    optimizationScenarios.push({
      modelId: model.id,
      modelName: model.name,
      promptCaching,
      batch: batchScenario,
      committedCapacity,
    });

    const result = calculateWorkloadCost(
      model,
      buildEngineInput(model, parsedInput),
    );
    if (result.status === "incomplete") {
      excluded.push({
        ...metadata(model),
        status: "excluded",
        pricingVerificationStatus: "incomplete",
        exclusionReason:
          "Pricing is incomplete for these workload assumptions; this model is not ranked.",
        issues: result.issues,
        warnings: result.warnings,
      });
      continue;
    }
    evaluated.push({ model, result });
  }

  const baselineEntry = evaluated.find(
    (entry) => entry.model.id === parsedInput.baselineModelId,
  );
  const baselineResult = baselineEntry?.result;
  const completeBaselineResult =
    baselineResult?.status === "complete" ? baselineResult : undefined;
  const baselineExcluded = excluded.find(
    (item) => item.id === parsedInput.baselineModelId,
  );
  const baselineCost = completeBaselineResult?.totalUsd;
  const baseline: BaselineComparison =
    completeBaselineResult === undefined
      ? {
          model: metadata(baselineModel),
          status: "incomplete",
          pricingVerificationStatus: "incomplete",
          issues: baselineExcluded?.issues ?? [],
          warnings: baselineExcluded?.warnings ?? [],
        }
      : {
          model: metadata(baselineModel),
          status: "complete",
          pricingVerificationStatus:
            baselineModel.apiModelIdStatus === "needs-review"
              ? "model-id-needs-review"
              : "verified",
          estimatedMonthlyCostUsd: completeBaselineResult.totalUsd,
          costPerRequestUsd:
            completeBaselineResult.totalUsd / parsedInput.monthlyRequestVolume,
          ...(annualize(completeBaselineResult.totalUsd) === undefined
            ? {}
            : {
                estimatedAnnualCostUsd: annualize(
                  completeBaselineResult.totalUsd,
                ),
              }),
          lineItems: completeBaselineResult.lineItems,
          pricingSources: completeBaselineResult.pricingSources,
          issues: [],
          warnings: completeBaselineResult.warnings,
        };

  const baselineMicroDollars =
    baselineCost === undefined ? undefined : toMicroDollars(baselineCost);
  const ranked = evaluated
    .map(({ model, result }): RankedModelComparison => {
      const savingsMicroDollars =
        baselineMicroDollars === undefined
          ? undefined
          : baselineMicroDollars - toMicroDollars(result.totalUsd);
      const monthlySavingsUsd =
        savingsMicroDollars === undefined
          ? undefined
          : microDollarsToUsd(savingsMicroDollars);
      return {
        ...metadata(model),
        status: "ranked",
        pricingVerificationStatus:
          model.apiModelIdStatus === "needs-review"
            ? "model-id-needs-review"
            : "verified",
        estimatedMonthlyCostUsd: result.totalUsd,
        costPerRequestUsd:
          result.totalUsd / parsedInput.monthlyRequestVolume,
        ...(monthlySavingsUsd === undefined
          ? {}
          : {
              ...(annualize(monthlySavingsUsd) === undefined
                ? {}
                : {
                    potentialAnnualSavingsUsd: annualize(monthlySavingsUsd),
                  }),
            }),
        ...(monthlySavingsUsd === undefined
          ? {}
          : {
              potentialMonthlySavingsUsd: monthlySavingsUsd,
              ...(baselineMicroDollars === undefined ||
              baselineMicroDollars === BigInt(0)
                ? {}
                : {
                    savingsPercentage: savingsPercentage(
                      baselineCost!,
                      result.totalUsd,
                    ),
                  }),
            }),
        lineItems: result.lineItems,
        pricingSources: result.pricingSources,
        warnings: result.warnings,
      };
    })
    .sort((left, right) => {
      if (left.estimatedMonthlyCostUsd !== right.estimatedMonthlyCostUsd) {
        return left.estimatedMonthlyCostUsd - right.estimatedMonthlyCostUsd;
      }
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
    });

  return {
    input: parsedInput,
    calculatedAt,
    assumptions: [
      `${parsedInput.monthlyRequestVolume.toLocaleString()} monthly requests; ${parsedInput.averageInputTokensPerRequest.toLocaleString()} average input tokens and ${parsedInput.averageOutputTokensPerRequest.toLocaleString()} average output tokens per request.`,
      `Required catalogue quality tier: ${parsedInput.requiredQualityTier}; tiers are catalogue labels, not benchmark results.`,
      `Primary estimate uses ${parsedInput.batchProcessingPreference} processing for the entire workload.`,
      `Primary estimate uses ${parsedInput.cachedInputTokensPerRequest.toLocaleString()} cached-input tokens and ${parsedInput.cacheWriteTokensPerRequest.toLocaleString()} cache-write tokens per request.`,
      "Context thresholds use the entered average input count as a representative request.",
      "Annual estimates multiply the current monthly estimate by 12; optimization scenario savings are independent and are not additive.",
    ],
    baseline,
    ranked,
    excluded,
    optimizationScenarios,
    routing: compareRouting(parsedInput, models),
  };
}
