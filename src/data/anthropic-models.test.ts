import { describe, expect, it } from "vitest";
import { modelSchema } from "@/types/model";
import { anthropicModels } from "./anthropic-models";

describe("anthropicModels", () => {
  it("contains the three documented Claude models", () => {
    expect(anthropicModels.map((model) => model.id)).toEqual([
      "claude-opus-5-5",
      "claude-sonnet-5-5",
      "claude-haiku-5-5",
    ]);
  });

  it("uses Anthropic as the provider for every model", () => {
    expect(
      anthropicModels.every((model) => model.provider === "Anthropic"),
    ).toBe(true);
  });

  it("has unique model IDs", () => {
    const ids = anthropicModels.map((model) => model.id);

    expect(new Set(ids).size).toBe(ids.length);
  });

  it("validates every model against the schema", () => {
    for (const model of anthropicModels) {
      expect(modelSchema.safeParse(model).success).toBe(true);
    }
  });

  it("uses batch rates equal to 50% of standard input and output prices", () => {
    for (const model of anthropicModels) {
      expect(model.batchInputPricePerMillionTokens).toBe(
        model.inputPricePerMillionTokens * 0.5,
      );
      expect(model.batchOutputPricePerMillionTokens).toBe(
        model.outputPricePerMillionTokens * 0.5,
      );
    }
  });
});
