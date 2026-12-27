import { GoogleGenAI } from "@google/genai";
import { isRequestAllowed, isSupabaseConfigured, reserveGeminiBudgetInSupabase } from "@/lib/backend-services";
import { estimateGeminiRequestUsd, geminiDailyBudget } from "@/lib/gemini-budget";
import { readJsonBody } from "@/lib/request-guards";
import { workloadIntakeRequestSchema } from "@/types/workload-intake";
import {
  handleWorkloadIntakeRequest,
} from "@/lib/workload-intake-api";
import {
  workloadIntakeGeminiResponseSchema,
  workloadIntakeSystemInstruction,
} from "@/lib/workload-intake";

const geminiModel = "gemini-3.8-flash";
const geminiTimeoutMs = 20_000;

export async function POST(request: Request): Promise<Response> {
  try {
    if (!(await isRequestAllowed(request, "gemini", 6, 10 * 60_000))) {
      return Response.json(
        { error: "Too many intake requests. Wait a few minutes or use manual entry.", code: "rate-limited" },
        { status: 429 },
      );
    }
  } catch {
    return Response.json(
      { error: "Request protection is temporarily unavailable. Use manual entry and retry later.", code: "provider-unavailable" },
      { status: 503 },
    );
  }
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey) {
    try {
      const preview = await readJsonBody(request.clone(), 16 * 1024);
      if (!preview.success) {
        return Response.json(
          { error: preview.reason === "too-large" ? "Request body is too large." : "Request body must be valid JSON.", code: "invalid-request" },
          { status: preview.reason === "too-large" ? 413 : 400 },
        );
      }
      const parsed = workloadIntakeRequestSchema.safeParse(preview.data);
      if (parsed.success) {
        const promptLength = workloadIntakeSystemInstruction.length;
        const estimateUsd = estimateGeminiRequestUsd(parsed.data.description, promptLength);
        if (isSupabaseConfigured()) {
          let reserved = false;
          try {
            reserved = await reserveGeminiBudgetInSupabase(estimateUsd, new Date().toISOString().slice(0, 10));
          } catch {
            return Response.json(
              { error: "The shared Gemini budget guard is unavailable. Use manual entry until the budget service is restored.", code: "daily-budget-exhausted" },
              { status: 503 },
            );
          }
          if (!reserved) {
            return Response.json(
              { error: "The daily Gemini intake budget has been reached. Use manual entry or try again tomorrow.", code: "daily-budget-exhausted" },
              { status: 429 },
            );
          }
        } else if (!geminiDailyBudget.reserve(parsed.data.description, promptLength)) {
          return Response.json(
            { error: "The per-instance daily Gemini intake budget has been reached. Use manual entry or try again tomorrow.", code: "daily-budget-exhausted" },
            { status: 429 },
          );
        }
      }
    } catch {
      // The shared handler below returns the canonical invalid-JSON response.
    }
  }
  const client = apiKey
    ? new GoogleGenAI({
        apiKey,
        httpOptions: { timeout: geminiTimeoutMs },
      })
    : undefined;

  return handleWorkloadIntakeRequest(request, {
    apiKey,
    generateText: async (description) => {
      if (!client) {
        throw new Error("Gemini client is unavailable.");
      }

      const response = await client.models.generateContent({
        model: geminiModel,
        contents: description,
        config: {
          systemInstruction: workloadIntakeSystemInstruction,
          responseMimeType: "application/json",
          responseJsonSchema: workloadIntakeGeminiResponseSchema,
          temperature: 0,
          maxOutputTokens: 1_024,
        },
      });
      return response.text;
    },
  });
}
