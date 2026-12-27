import { describe, expect, it } from "vitest";
import {
  workloadIntakeModelResponseSchema,
  workloadIntakeRequestSchema,
} from "./workload-intake";

const validModelResponse = {
  workload: {
    name: "Support assistant",
    provider: "Anthropic",
    model: "claude-sonnet",
    monthlyRequestVolume: 3_000,
    averageInputTokensPerRequest: 700,
    averageOutputTokensPerRequest: 250,
    taskType: "Customer support",
    requiredQualityTier: "standard",
    repeatedPrefixPercentage: 20,
    batchEligiblePercentage: 0,
  },
  fieldSources: {
    name: "inferred",
    provider: "provided",
    model: "provided",
    monthlyRequestVolume: "inferred",
    averageInputTokensPerRequest: "provided",
    averageOutputTokensPerRequest: "provided",
    taskType: "provided",
    requiredQualityTier: "defaulted",
    repeatedPrefixPercentage: "provided",
    batchEligiblePercentage: "defaulted",
  },
};

describe("workload intake schemas", () => {
  it("accepts a bounded plain-English description", () => {
    expect(
      workloadIntakeRequestSchema.safeParse({
        description: "A support assistant with 3,000 monthly requests.",
      }).success,
    ).toBe(true);
  });

  it.each(["", "   ", "x".repeat(4_001)])(
    "rejects an empty or oversized description",
    (description) => {
      expect(
        workloadIntakeRequestSchema.safeParse({ description }).success,
      ).toBe(false);
    },
  );

  it("validates structured workload fields and source labels", () => {
    expect(
      workloadIntakeModelResponseSchema.safeParse(validModelResponse).success,
    ).toBe(true);
    expect(
      workloadIntakeModelResponseSchema.safeParse({
        ...validModelResponse,
        workload: {
          ...validModelResponse.workload,
          provider: "Unlisted provider",
        },
      }).success,
    ).toBe(false);
    expect(
      workloadIntakeModelResponseSchema.safeParse({
        ...validModelResponse,
        fieldSources: { ...validModelResponse.fieldSources, unknown: "provided" },
      }).success,
    ).toBe(false);
  });
});
