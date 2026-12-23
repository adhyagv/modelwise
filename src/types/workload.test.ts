import { describe, expect, it } from "vitest";
import { workloadSchema } from "./workload";

const validWorkload = {
  id: "workload-1",
  name: "Support assistant",
  provider: "OpenAI",
  model: "example-model",
  monthlyRequestVolume: 1000,
  averageInputTokensPerRequest: 500,
  averageOutputTokensPerRequest: 200,
  taskType: "customer support",
  requiredQualityTier: "standard",
  repeatedPrefixPercentage: 25,
  batchEligiblePercentage: 50,
};

describe("workloadSchema", () => {
  it("accepts valid workload data", () => {
    expect(workloadSchema.safeParse(validWorkload).success).toBe(true);
  });

  it.each([
    ["negative monthly request volume", { monthlyRequestVolume: -1 }],
    ["negative input token count", { averageInputTokensPerRequest: -1 }],
    ["negative output token count", { averageOutputTokensPerRequest: -1 }],
    ["repeated prefix percentage over 100", { repeatedPrefixPercentage: 101 }],
    ["negative batch eligible percentage", { batchEligiblePercentage: -1 }],
    ["unsupported provider", { provider: "Unsupported" }],
  ])("rejects %s", (_description, invalidFields) => {
    expect(
      workloadSchema.safeParse({ ...validWorkload, ...invalidFields }).success,
    ).toBe(false);
  });
});
