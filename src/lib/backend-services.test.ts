import { describe, expect, it } from "vitest";
import { allowRequest, getPortableReportFromId, leadSchema, publicReportSchema } from "./backend-services";

describe("backend integration contracts", () => {
  it("validates and normalizes lead capture inputs", () => {
    const result = leadSchema.safeParse({
      email: "  PERSON@example.com ",
      company: "Example",
      role: "Developer",
      spendBand: "100-500",
      interest: "general",
      website: "",
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.email).toBe("PERSON@example.com");
  });

  it("rejects invalid email addresses and an unknown spend range", () => {
    expect(leadSchema.safeParse({ email: "not-an-email", spendBand: "a lot" }).success).toBe(false);
  });

  it("accepts PII-free public reports and strips unrelated fields", () => {
    const result = publicReportSchema.safeParse({
      title: "LLM cost analysis",
      monthlyRequestVolume: 1000,
      averageInputTokensPerRequest: 400,
      averageOutputTokensPerRequest: 100,
      requiredQualityTier: "standard",
      baselineModel: "Model A",
      baselineProvider: "Provider A",
      baselineMonthlyUsd: 120,
      optimizedModel: "Model B",
      optimizedProvider: "Provider B",
      optimizedMonthlyUsd: 80,
      monthlySavingsUsd: 40,
      annualSavingsUsd: 480,
      savingsPercentage: 33.333,
      recommendations: [{ model: "Model B", provider: "Provider B", monthlyCostUsd: 80, monthlySavingsUsd: 40 }],
      calculatedAt: "2026-12-27T10:00:00.000Z",
      email: "must-not-be-stored@example.com",
      company: "Must not be stored",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).not.toHaveProperty("email");
      expect(result.data).not.toHaveProperty("company");
    }
  });

  it("prevents contact details from being embedded in public labels", () => {
    const result = publicReportSchema.safeParse({
      monthlyRequestVolume: 1000,
      averageInputTokensPerRequest: 10,
      averageOutputTokensPerRequest: 10,
      requiredQualityTier: "low",
      baselineModel: "person@example.com",
      baselineProvider: "Provider A",
      baselineMonthlyUsd: 10,
      monthlySavingsUsd: 1,
      calculatedAt: "2026-12-27T10:00:00.000Z",
    });
    expect(result.success).toBe(false);
  });

  it("rejects negative public report costs", () => {
    expect(publicReportSchema.safeParse({
      monthlyRequestVolume: 1000, averageInputTokensPerRequest: 10, averageOutputTokensPerRequest: 10,
      requiredQualityTier: "low", baselineModel: "Model A", baselineProvider: "Provider A", baselineMonthlyUsd: -1,
      monthlySavingsUsd: 0, calculatedAt: "2026-12-27T10:00:00.000Z",
    }).success).toBe(false);
  });


  it("decodes a validated portable public report without Supabase", () => {
    const report = {
      title: "LLM cost analysis",
      monthlyRequestVolume: 1000,
      averageInputTokensPerRequest: 400,
      averageOutputTokensPerRequest: 100,
      requiredQualityTier: "standard",
      baselineModel: "Model A",
      baselineProvider: "Provider A",
      baselineMonthlyUsd: 120,
      optimizedModel: "Model B",
      optimizedProvider: "Provider B",
      optimizedMonthlyUsd: 80,
      monthlySavingsUsd: 40,
      annualSavingsUsd: 480,
      savingsPercentage: 33.333,
      recommendations: [{ model: "Model B", provider: "Provider B", monthlyCostUsd: 80, monthlySavingsUsd: 40 }],
      calculatedAt: "2026-12-27T10:00:00.000Z",
    };
    const token = Buffer.from(JSON.stringify(report), "utf8").toString("base64url");
    expect(getPortableReportFromId(`share-${token}`)).toEqual(report);
  });

  it("rejects malformed or oversized portable report IDs", () => {
    expect(getPortableReportFromId("share-not-valid!token")).toBeNull();
    expect(getPortableReportFromId(`share-${"a".repeat(12_001)}`)).toBeNull();
    expect(getPortableReportFromId("not-a-portable-report")).toBeNull();
  });

  it("enforces a per-key request window", () => {
    const key = `test-${Math.random()}`;
    expect(allowRequest(key, 2, 60_000)).toBe(true);
    expect(allowRequest(key, 2, 60_000)).toBe(true);
    expect(allowRequest(key, 2, 60_000)).toBe(false);
  });
});
