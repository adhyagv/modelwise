import { type Model } from "@/types/model";
import { anthropicModels } from "./anthropic-models";
import { deepseekModels } from "./deepseek-models";
import { googleModels } from "./google-models";
import { mistralModels } from "./mistral-models";
import { openWeightModels } from "./open-weight-models";
import { openAIModels } from "./models";

export const allModels: Model[] = [
  ...openAIModels,
  ...anthropicModels,
  ...googleModels,
  ...mistralModels,
  ...deepseekModels,
  ...openWeightModels,
];

const seenIds = new Set<string>();
for (const model of allModels) {
  if (seenIds.has(model.id)) {
    throw new Error(`Duplicate model ID in model registry: "${model.id}"`);
  }

  seenIds.add(model.id);
}

export function getModelById(id: string): Model | undefined {
  return allModels.find((model) => model.id === id);
}

export function getModelsByProvider(provider: string): Model[] {
  return allModels.filter((model) => model.provider === provider);
}

export function getModelsByQualityTier(tier: string): Model[] {
  return allModels.filter((model) => model.qualityTier === tier);
}
