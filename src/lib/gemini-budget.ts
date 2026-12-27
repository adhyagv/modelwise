/** Conservative Gemini spend reservation. See ARCHITECTURE.md for limits. */
export const GEMINI_DAILY_BUDGET_USD = 4.5;
const MAX_OUTPUT_TOKENS = 1_024;
const FIXED_PROMPT_TOKEN_RESERVE = 6_000;

export function estimateGeminiRequestUsd(description: string, promptLength: number, now = new Date()): number {
  const futurePrice = now.getTime() >= Date.UTC(2027, 0, 1);
  const inputPerMillion = futurePrice ? 1.5 : 0.75;
  const outputPerMillion = futurePrice ? 7.5 : 3.75;
  // Four tokens per UTF-16 code unit is an intentionally conservative bound
  // for this text-only intake; the system prompt/schema receive a fixed reserve.
  const inputTokenUpperEstimate = Math.ceil(
    (description.length + promptLength + FIXED_PROMPT_TOKEN_RESERVE) * 4,
  );
  return (
    inputTokenUpperEstimate * inputPerMillion + MAX_OUTPUT_TOKENS * outputPerMillion
  ) / 1_000_000;
}

export class GeminiDailyBudget {
  private day = "";
  private reservedUsd = 0;

  reserve(description: string, promptLength: number, now = new Date()): boolean {
    const day = now.toISOString().slice(0, 10);
    if (day !== this.day) {
      this.day = day;
      this.reservedUsd = 0;
    }
    const estimate = estimateGeminiRequestUsd(description, promptLength, now);
    if (!Number.isFinite(estimate) || this.reservedUsd + estimate > GEMINI_DAILY_BUDGET_USD) return false;
    this.reservedUsd += estimate;
    return true;
  }

  getReservedUsd(): number { return this.reservedUsd; }
}

export const geminiDailyBudget = new GeminiDailyBudget();
