import { describe, expect, it } from "vitest";
import { parseWorkloadDescription } from "./workload-intake";

const modelResponse = {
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

describe("parseWorkloadDescription", () => {
  it("returns workload-schema validated data and preserves field provenance", async () => {
    const result = await parseWorkloadDescription(
      "  A customer support assistant  ",
      async (description) => {
        expect(description).toBe("A customer support assistant");
        return JSON.stringify(modelResponse);
      },
      () => "generated-workload-id",
    );

    expect(result.workload).toEqual({
      id: "generated-workload-id",
      ...modelResponse.workload,
    });
    expect(result.fieldSources).toEqual({
      id: "defaulted",
      ...modelResponse.fieldSources,
    });
  });

  it("rejects invalid JSON", async () => {
    await expect(
      parseWorkloadDescription("description", async () => "{invalid"),
    ).rejects.toMatchObject({ code: "invalid-json" });
  });

  it("rejects data that does not satisfy the workload schema", async () => {
    await expect(
      parseWorkloadDescription(
        "description",
        async () =>
          JSON.stringify({
            ...modelResponse,
            workload: { ...modelResponse.workload, monthlyRequestVolume: -1 },
          }),
      ),
    ).rejects.toMatchObject({ code: "invalid-schema" });
  });

  it("distinguishes provider failures and timeouts", async () => {
    await expect(
      parseWorkloadDescription("description", async () => {
        throw new Error("API unavailable");
      }),
    ).rejects.toMatchObject({ code: "provider" });
    await expect(
      parseWorkloadDescription("description", async () => {
        throw new Error("request timeout");
      }),
    ).rejects.toMatchObject({ code: "timeout" });
    await expect(
      parseWorkloadDescription("description", async () => {
        throw Object.assign(new Error("Deadline expired before operation could complete."), {
          name: "ApiError",
          status: 504,
          code: "DEADLINE_EXCEEDED",
        });
      }),
    ).rejects.toMatchObject({ code: "timeout" });

    await expect(
      parseWorkloadDescription(
        "description",
        async () => {
          throw Object.assign(new Error("Gemini temporarily unavailable"), {
            status: 503,
          });
        },
      ),
    ).rejects.toMatchObject({ code: "provider-unavailable" });
  });
});
