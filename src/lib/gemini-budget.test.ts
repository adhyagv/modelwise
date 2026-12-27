import { describe, expect, it } from "vitest";
import { estimateGeminiRequestUsd, GeminiDailyBudget } from "./gemini-budget";

describe("Gemini daily budget", () => {
  it("reserves a conservative estimate and rejects requests above the daily cap", () => {
    const budget = new GeminiDailyBudget();
    const day = new Date("2026-12-27T12:00:00.000Z");
    expect(budget.reserve("Short prompt", 300, day)).toBe(true);
    expect(budget.getReservedUsd()).toBeGreaterThan(0);
    let blocked = false;
    for (let index = 0; index < 500; index += 1) {
      if (!budget.reserve("x".repeat(4_000), 20_000, day)) {
        blocked = true;
        break;
      }
    }
    expect(blocked).toBe(true);
    expect(budget.getReservedUsd()).toBeLessThanOrEqual(4.5);
  });

  it("applies the announced higher input/output rates from January 1, 2027", () => {
    const before = new GeminiDailyBudget();
    const after = new GeminiDailyBudget();
    const description = "A workload description";
    expect(before.reserve(description, 1_000, new Date("2026-12-31T23:59:59.000Z"))).toBe(true);
    expect(after.reserve(description, 1_000, new Date("2027-01-01T00:00:00.000Z"))).toBe(true);
    expect(after.getReservedUsd()).toBeGreaterThan(before.getReservedUsd());
    expect(estimateGeminiRequestUsd(description, 1_000, new Date("2027-01-01T00:00:00.000Z"))).toBeGreaterThan(
      estimateGeminiRequestUsd(description, 1_000, new Date("2026-12-31T23:59:59.000Z")),
    );
  });

  it("resets its reservation at the next UTC day", () => {
    const budget = new GeminiDailyBudget();
    budget.reserve("x".repeat(2_000), 10_000, new Date("2026-12-27T23:00:00.000Z"));
    expect(budget.getReservedUsd()).toBeGreaterThan(0);
    expect(budget.reserve("small", 100, new Date("2026-12-28T00:00:00.000Z"))).toBe(true);
    expect(budget.getReservedUsd()).toBeLessThan(0.1);
  });
});
