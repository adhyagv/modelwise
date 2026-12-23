import { describe, expect, it } from "vitest";

describe("Vitest setup", () => {
  it("runs with the jsdom environment", () => {
    expect(document.createElement("div").tagName).toBe("DIV");
  });
});
