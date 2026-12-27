import { z } from "zod";

const env = {
  supabaseUrl: process.env.SUPABASE_URL?.replace(/\/$/, ""),
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  resendApiKey: process.env.RESEND_API_KEY,
  resendFromEmail: process.env.RESEND_FROM_EMAIL,
  notificationEmail: process.env.LEADS_NOTIFICATION_EMAIL,
};

export const leadSchema = z.object({
  email: z.string().trim().email().max(254),
  company: z.string().trim().max(120).optional().default(""),
  role: z.string().trim().max(80).optional().default(""),
  spendBand: z.enum(["under-100", "100-500", "500-1000", "1000-5000", "over-5000", "not-sure"]).optional().default("not-sure"),
  interest: z.enum(["savings-alert", "meterline-review", "general"]).default("general"),
  website: z.string().max(500).optional().default(""),
});

const publicLabelSchema = z.string().trim().min(1).max(120).regex(
  /^[\p{L}\p{N}][\p{L}\p{N} ._:/()+-]*$/u,
  "Use a public-safe model or provider label without contact details.",
);

export const publicReportSchema = z.object({
  title: z.literal("LLM cost analysis").default("LLM cost analysis"),
  monthlyRequestVolume: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  averageInputTokensPerRequest: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  averageOutputTokensPerRequest: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  requiredQualityTier: z.enum(["low", "standard", "high"]),
  baselineModel: publicLabelSchema,
  baselineProvider: publicLabelSchema.max(80),
  baselineMonthlyUsd: z.number().finite().nonnegative().max(1e12),
  optimizedModel: publicLabelSchema.optional(),
  optimizedProvider: publicLabelSchema.max(80).optional(),
  optimizedMonthlyUsd: z.number().finite().nonnegative().max(1e12).optional(),
  monthlySavingsUsd: z.number().finite().max(1e12),
  annualSavingsUsd: z.number().finite().max(1e12).optional(),
  savingsPercentage: z.number().finite().min(-100000).max(100000).optional(),
  recommendations: z.array(z.object({
    model: publicLabelSchema,
    provider: publicLabelSchema.max(80),
    monthlyCostUsd: z.number().finite().nonnegative().max(1e12),
    monthlySavingsUsd: z.number().finite().max(1e12).optional(),
  })).max(3).default([]),
  calculatedAt: z.string().datetime(),
});
export type PublicReport = z.infer<typeof publicReportSchema>;

/** Decode a portable, self-contained report URL. It contains only the public
 * aggregate cost summary validated by publicReportSchema; no contact details
 * or original prompt are accepted. Portable links are not revocable. */
export function getPortableReportFromId(id: string): PublicReport | null {
  const prefix = "share-";
  if (!id.startsWith(prefix) || id.length > 12_000) return null;
  const encoded = id.slice(prefix.length);
  if (!encoded || !/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
  try {
    const base64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const json = Buffer.from(base64, "base64").toString("utf8");
    const parsed = publicReportSchema.safeParse(JSON.parse(json));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const buckets = new Map<string, { count: number; resetAt: number }>();
export function allowRequest(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  if (buckets.size > 10_000) {
    for (const [existingKey, value] of buckets) {
      if (value.resetAt <= now) buckets.delete(existingKey);
      if (buckets.size <= 8_000) break;
    }
  }
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= limit) return false;
  bucket.count += 1;
  return true;
}

export function clientKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return request.headers.get("x-vercel-forwarded-for") ?? request.headers.get("x-real-ip") ?? forwarded ?? "unknown";
}

export async function isRequestAllowed(request: Request, scope: string, limit: number, windowMs: number): Promise<boolean> {
  const ip = clientKey(request);
  if (!isSupabaseConfigured()) return allowRequest(`${scope}:${ip}`, limit, windowMs);
  const encoder = new TextEncoder();
  const hmacKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(env.supabaseServiceRoleKey!),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = await crypto.subtle.sign("HMAC", hmacKey, encoder.encode(`${scope}:${ip}`));
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return supabaseRequest<boolean>("rpc/consume_modelwise_rate_limit", {
    method: "POST",
    body: JSON.stringify({
      p_key: hash,
      p_limit: limit,
      p_window_seconds: Math.max(1, Math.ceil(windowMs / 1_000)),
      p_now: new Date().toISOString(),
    }),
  });
}

export function isSupabaseConfigured(): boolean {
  return Boolean(env.supabaseUrl && env.supabaseServiceRoleKey);
}

async function supabaseRequest<T>(path: string, init: RequestInit): Promise<T> {
  if (!isSupabaseConfigured()) throw new Error("Supabase is not configured.");
  const response = await fetch(`${env.supabaseUrl}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: env.supabaseServiceRoleKey!,
      Authorization: `Bearer ${env.supabaseServiceRoleKey!}`,
      "Content-Type": "application/json",
      ...init.headers,
    },
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) {
    throw new Error(`Supabase request failed (${response.status}).`);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}


export async function reserveGeminiBudgetInSupabase(amountUsd: number, usageDate: string): Promise<boolean> {
  const response = await supabaseRequest<boolean>("rpc/reserve_modelwise_gemini_budget", {
    method: "POST",
    body: JSON.stringify({ p_usage_date: usageDate, p_amount_usd: amountUsd, p_limit_usd: 4.5 }),
  });
  return response === true;
}

export async function insertLead(input: z.infer<typeof leadSchema>): Promise<void> {
  await supabaseRequest("modelwise_leads", {
    method: "POST",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({
      email: input.email.toLowerCase(),
      company: input.company || null,
      role: input.role || null,
      spend_band: input.spendBand,
      interest: input.interest,
    }),
  });
}

export async function notifyLead(input: z.infer<typeof leadSchema>): Promise<boolean> {
  if (!env.resendApiKey || !env.resendFromEmail || !env.notificationEmail) return false;
  const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const safe = (value: string) => value.replace(/[&<>"']/g, (character) => entities[character] ?? "");
  const html = `<h2>New ModelWise lead</h2><p>Email: ${safe(input.email)}</p><p>Company: ${safe(input.company || "Not provided")}</p><p>Role: ${safe(input.role || "Not provided")}</p><p>Monthly LLM spend: ${safe(input.spendBand)}</p><p>Interest: ${safe(input.interest)}</p>`;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.resendApiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.resendFromEmail, to: [env.notificationEmail], subject: "New ModelWise lead", html }),
    signal: AbortSignal.timeout(8_000),
  });
  return response.ok;
}

export async function createPublicReport(value: unknown): Promise<string> {
  const report = publicReportSchema.parse(value);
  const rows = await supabaseRequest<Array<{ id: string }>>("modelwise_reports", {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ report_data: report }),
  });
  const id = rows[0]?.id;
  if (!id) throw new Error("Supabase did not return a report ID.");
  return id;
}

export async function getPublicReport(id: string): Promise<PublicReport | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id) || !isSupabaseConfigured()) return null;
  const rows = await supabaseRequest<Array<{ report_data: unknown }>>(
    `modelwise_reports?id=eq.${encodeURIComponent(id)}&select=report_data&limit=1`,
    { method: "GET" },
  );
  const parsed = publicReportSchema.safeParse(rows[0]?.report_data);
  return parsed.success ? parsed.data : null;
}
