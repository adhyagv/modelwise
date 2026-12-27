import { z } from "zod";
import { workloadSchema } from "./workload";

export const workloadIntakeRequestSchema = z.object({
  description: z.string().trim().min(1).max(4_000),
});

export const workloadIntakeModelFieldNames = [
  "name",
  "provider",
  "model",
  "monthlyRequestVolume",
  "averageInputTokensPerRequest",
  "averageOutputTokensPerRequest",
  "taskType",
  "requiredQualityTier",
  "repeatedPrefixPercentage",
  "batchEligiblePercentage",
] as const;
export type WorkloadIntakeModelFieldName =
  (typeof workloadIntakeModelFieldNames)[number];

export const workloadIntakeModelFieldSourceSchema = z.enum([
  "provided",
  "inferred",
  "defaulted",
]);

export const workloadIntakeFieldSourceSchema = z.enum([
  "provided",
  "inferred",
  "defaulted",
  "edited",
]);

const modelFieldSourcesSchema = z.object({
  name: workloadIntakeModelFieldSourceSchema,
  provider: workloadIntakeModelFieldSourceSchema,
  model: workloadIntakeModelFieldSourceSchema,
  monthlyRequestVolume: workloadIntakeModelFieldSourceSchema,
  averageInputTokensPerRequest: workloadIntakeModelFieldSourceSchema,
  averageOutputTokensPerRequest: workloadIntakeModelFieldSourceSchema,
  taskType: workloadIntakeModelFieldSourceSchema,
  requiredQualityTier: workloadIntakeModelFieldSourceSchema,
  repeatedPrefixPercentage: workloadIntakeModelFieldSourceSchema,
  batchEligiblePercentage: workloadIntakeModelFieldSourceSchema,
}).strict();

export const workloadIntakeModelResponseSchema = z
  .object({
    workload: workloadSchema.omit({ id: true }).strict(),
    fieldSources: modelFieldSourcesSchema,
  })
  .strict();

export const workloadIntakeFieldSourcesSchema = z.object({
  id: z.literal("defaulted"),
  name: workloadIntakeFieldSourceSchema,
  provider: workloadIntakeFieldSourceSchema,
  model: workloadIntakeFieldSourceSchema,
  monthlyRequestVolume: workloadIntakeFieldSourceSchema,
  averageInputTokensPerRequest: workloadIntakeFieldSourceSchema,
  averageOutputTokensPerRequest: workloadIntakeFieldSourceSchema,
  taskType: workloadIntakeFieldSourceSchema,
  requiredQualityTier: workloadIntakeFieldSourceSchema,
  repeatedPrefixPercentage: workloadIntakeFieldSourceSchema,
  batchEligiblePercentage: workloadIntakeFieldSourceSchema,
}).strict();

export const workloadIntakeResultSchema = z
  .object({
    workload: workloadSchema,
    fieldSources: workloadIntakeFieldSourcesSchema,
  })
  .strict();

export const workloadIntakeApiErrorSchema = z
  .object({
    error: z.string().min(1),
    code: z.enum([
      "invalid-request",
      "missing-api-key",
      "timeout",
      "provider-unavailable",
      "invalid-json",
      "invalid-schema",
      "invalid-input",
      "provider",
      "rate-limited",
      "daily-budget-exhausted",
    ]),
  })
  .strict();

export type WorkloadIntakeFieldSource = z.infer<
  typeof workloadIntakeFieldSourceSchema
>;
export type WorkloadIntakeFieldSources = z.infer<
  typeof workloadIntakeFieldSourcesSchema
>;
export type WorkloadIntakeResult = z.infer<typeof workloadIntakeResultSchema>;
