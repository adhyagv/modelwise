import { allModels } from "@/data/model-registry";
import type { Model } from "@/types/model";
import {
  workloadComparisonInputSchema,
  type WorkloadComparisonInput,
} from "@/types/workload-comparison";
import type { WorkloadCostInput } from "@/types/cost-calculation";
import {
  calculateWorkloadCost,
  type CostIssue,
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
  savingsPercentage?: number;
  warnings: string[];
}

type BaselineComparison = {
  model: ComparisonModelMetadata;
} & (
    | {
        status: "complete";
        pricingVerificationStatus: "verified" | "model-id-needs-review";
        estimatedMonthlyCostUsd: number;
        costPerRequestUsd: number;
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
  baseline: BaselineComparison;
  ranked: RankedModelComparison[];
  excluded: ExcludedModelComparison[];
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
): WorkloadCostInput {
  if (
    input.cacheWriteTokensPerRequest > 0 &&
    input.cacheWriteTtlMinutes === undefined
  ) {
    throw new Error("A cache-write TTL is required when cache writes are present.");
  }

  const isBatch = input.batchProcessingPreference === "batch";
  return {
    workload: {
      id: `comparison-${model.id}`,
      name: "Workload comparison",
      provider: model.provider,
      model: model.id,
      monthlyRequestVolume: input.monthlyRequestVolume,
      averageInputTokensPerRequest: input.averageInputTokensPerRequest,
      averageOutputTokensPerRequest: input.averageOutputTokensPerRequest,
      taskType: "Model comparison",
      requiredQualityTier: input.requiredQualityTier,
      repeatedPrefixPercentage: 0,
      batchEligiblePercentage: isBatch ? 100 : 0,
    },
    scenarios: [
      {
        requestCount: input.monthlyRequestVolume,
        request: {
          usage: {
            inputTokens: input.averageInputTokensPerRequest,
            cachedInputTokens: input.cachedInputTokensPerRequest,
            cacheWriteTokens: input.cacheWriteTokensPerRequest,
            ...(input.cacheWriteTokensPerRequest > 0
              ? { cacheWriteTtlMinutes: input.cacheWriteTtlMinutes }
              : {}),
            outputTokens: input.averageOutputTokensPerRequest,
            isBatch,
          },
        },
      },
    ],
  };
}

function toMicroDollars(amount: number): bigint {
  return BigInt(Math.round(amount * 1_000_000));
}

function isCompatibleTier(
  candidate: ModelQualityTier,
  required: ModelQualityTier,
): boolean {
  return tierRank[candidate] >= tierRank[required];
}

export function compareWorkloadAcrossModels(
  input: WorkloadComparisonInput,
  models: readonly Model[] = allModels,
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
  const baselineExcluded = excluded.find(
    (item) => item.id === parsedInput.baselineModelId,
  );
  const baselineCost =
    baselineResult?.status === "complete" ? baselineResult.totalUsd : undefined;
  const baseline: BaselineComparison =
    baselineCost === undefined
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
          estimatedMonthlyCostUsd: baselineCost,
          costPerRequestUsd:
            baselineCost / parsedInput.monthlyRequestVolume,
          issues: [],
          warnings: baselineResult?.warnings ?? [],
        };

  const baselineMicroDollars =
    baselineCost === undefined ? undefined : toMicroDollars(baselineCost);
  const ranked = evaluated
    .map(({ model, result }): RankedModelComparison => {
      const savingsMicroDollars =
        baselineMicroDollars === undefined
          ? undefined
          : baselineMicroDollars - toMicroDollars(result.totalUsd);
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
        ...(savingsMicroDollars === undefined
          ? {}
          : {
              potentialMonthlySavingsUsd:
                Number(savingsMicroDollars) / 1_000_000,
              ...(baselineMicroDollars === undefined ||
              baselineMicroDollars === BigInt(0)
                ? {}
                : {
                    savingsPercentage:
                      (Number(savingsMicroDollars) /
                        Number(baselineMicroDollars)) *
                      100,
                  }),
            }),
        warnings: result.warnings,
      };
    })
    .sort((left, right) => {
      if (left.estimatedMonthlyCostUsd !== right.estimatedMonthlyCostUsd) {
        return left.estimatedMonthlyCostUsd - right.estimatedMonthlyCostUsd;
      }
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
    });

  return { baseline, ranked, excluded };
}
