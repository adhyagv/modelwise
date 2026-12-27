import { describe, expect, it, vi } from "vitest";
import { handleWorkloadIntakeRequest } from "./workload-intake-api";

const validResponse = {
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

function request(body: string): Request {
  return new Request("http://localhost/api/workload/parse", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
  });
}

describe("handleWorkloadIntakeRequest", () => {
  it("returns a clear client error for malformed or invalid requests", async () => {
    const dependencies = {
      apiKey: "test-key",
      generateText: vi.fn(async () => JSON.stringify(validResponse)),
      createId: () => "workload-1",
    };

    const malformed = await handleWorkloadIntakeRequest(
      request("{invalid"),
      dependencies,
    );
    const invalid = await handleWorkloadIntakeRequest(
      request(JSON.stringify({ description: "" })),
      dependencies,
    );

    expect(malformed.status).toBe(400);
    expect(invalid.status).toBe(400);
    expect(dependencies.generateText).not.toHaveBeenCalled();
  });

  it("rejects oversized intake JSON before calling Gemini", async () => {
    const generateText = vi.fn(async () => JSON.stringify(validResponse));
    const response = await handleWorkloadIntakeRequest(
      request(JSON.stringify({ description: "x".repeat(20_000) })),
      { apiKey: "test-key", generateText },
    );
    expect(response.status).toBe(413);
    expect(generateText).not.toHaveBeenCalled();
  });

  it("reports a missing API key without calling Gemini", async () => {
    const generateText = vi.fn(async () => JSON.stringify(validResponse));
    const response = await handleWorkloadIntakeRequest(
      request(JSON.stringify({ description: "Support assistant" })),
      { apiKey: undefined, generateText },
    );

    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ code: "missing-api-key" });
    expect(generateText).not.toHaveBeenCalled();
  });

  it("logs provider status safely without logging the key or prompt", async () => {
    const description = "Confidential test prompt";
    const fakeApiKey = "AIzaSyDUMMY_FAKE_API_KEY_0123456789ABCDEF";
    const diagnostics: Array<{
      name: string;
      status?: number;
      code?: string;
      message: string;
    }> = [];
    const sdkError = Object.assign(new Error("Gemini request failed"), {
      status: 400,
      error: {
        code: 400,
        status: "INVALID_ARGUMENT",
        message: `Rejected ${description}; api_key=${fakeApiKey}`,
      },
    });
    const response = await handleWorkloadIntakeRequest(
      request(JSON.stringify({ description })),
      {
        apiKey: "test-key",
        generateText: async () => {
          throw sdkError;
        },
        logProviderError: (diagnostic) => diagnostics.push(diagnostic),
      },
    );

    expect(response.status).toBe(502);
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      name: "Error",
      status: 400,
      code: "INVALID_ARGUMENT",
    });
    expect(diagnostics[0].message).not.toContain(description);
    expect(diagnostics[0].message).not.toContain(fakeApiKey);
  });

  it("returns validated drafts from the generator", async () => {
    const response = await handleWorkloadIntakeRequest(
      request(JSON.stringify({ description: "Support assistant" })),
      {
        apiKey: "test-key",
        generateText: async () => JSON.stringify(validResponse),
        createId: () => "workload-1",
      },
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      workload: { id: "workload-1", name: "Support assistant" },
      fieldSources: { id: "defaulted", monthlyRequestVolume: "inferred" },
    });
  });

  it.each([
    ["timeout", new Error("Gemini request timeout"), 504],
    [
      "upstream unavailable",
      Object.assign(new Error("Gemini temporarily unavailable"), {
        status: 503,
      }),
      503,
    ],
    ["provider error", new Error("private provider details"), 502],
    ["invalid JSON", "{invalid", 502],
    [
      "invalid schema",
      JSON.stringify({
        ...validResponse,
        workload: { ...validResponse.workload, provider: "Unknown" },
      }),
      502,
    ],
  ])("maps %s failures to a useful response", async (_name, output, status) => {
    const generateText =
      output instanceof Error
        ? async () => {
            throw output;
          }
        : async () => output;
    const response = await handleWorkloadIntakeRequest(
      request(JSON.stringify({ description: "Support assistant" })),
      {
        apiKey: "test-key",
        generateText,
        createId: () => "workload-1",
        logProviderError: () => {},
      },
    );

    expect(response.status).toBe(status);
    const body = await response.json();
    expect(body).toHaveProperty("error");
    if (status === 503) {
      expect(body).toMatchObject({ code: "provider-unavailable" });
    }
    expect(JSON.stringify(body)).not.toContain("private provider details");
  });
});
