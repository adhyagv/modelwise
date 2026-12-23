import { describe, expect, it } from "vitest";
import { modelSchema } from "@/types/model";
import { openAIModels } from "./models";

describe("openAIModels", () => {
  it("contains four models", () => {
    expect(openAIModels).toHaveLength(4);
  });

  it("uses OpenAI as the provider for every model", () => {
    expect(openAIModels.every((model) => model.provider === "OpenAI")).toBe(true);
  });

  it("has unique model IDs", () => {
    const ids = openAIModels.map((model) => model.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("validates nonnegative prices and 50% batch rates", () => {
    for (const model of openAIModels) {
      expect(model.inputPricePerMillionTokens).toBeGreaterThanOrEqual(0);
      expect(model.outputPricePerMillionTokens).toBeGreaterThanOrEqual(0);
      expect(model.cachedInputPricePerMillionTokens).toBeGreaterThanOrEqual(0);
      expect(model.batchInputPricePerMillionTokens).toBe(
        model.inputPricePerMillionTokens * 0.5,
      );
      expect(model.batchOutputPricePerMillionTokens).toBe(
        model.outputPricePerMillionTokens * 0.5,
      );
    }
  });

  it("validates every model and its prices against the schema", () => {
    for (const model of openAIModels) {
      expect(modelSchema.safeParse(model).success).toBe(true);
    }
  });
});
