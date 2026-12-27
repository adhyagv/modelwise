import { NextResponse } from "next/server";
import { isRequestAllowed, insertLead, isSupabaseConfigured, leadSchema, notifyLead } from "@/lib/backend-services";
import { readJsonBody } from "@/lib/request-guards";


export async function POST(request: Request) {
  try {
    if (!(await isRequestAllowed(request, "lead", 4, 15 * 60_000))) {
      return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429 });
    }
  } catch {
    return NextResponse.json({ error: "Request protection is temporarily unavailable. Please retry later." }, { status: 503 });
  }
  const body = await readJsonBody(request, 16 * 1024);
  if (!body.success) return NextResponse.json({ error: body.reason === "too-large" ? "Request body is too large." : "Invalid JSON body." }, { status: body.reason === "too-large" ? 413 : 400 });
  const parsed = leadSchema.safeParse(body.data);
  if (!parsed.success) return NextResponse.json({ error: "Please provide a valid email and check the form fields." }, { status: 400 });
  // A non-empty honeypot is treated as a successful no-op to avoid helping bots tune retries.
  if (parsed.data.website) return NextResponse.json({ ok: true, notification: "skipped" });
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Lead capture is not configured yet. Please contact the site owner." }, { status: 503 });
  try {
    await insertLead(parsed.data);
    let notification = "not-configured";
    try { notification = (await notifyLead(parsed.data)) ? "sent" : "not-configured"; }
    catch { notification = "failed"; }
    return NextResponse.json({ ok: true, notification }, { status: 201 });
  } catch (error) {
    console.error("[lead-capture] Storage failure", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "We could not save your request. Please try again later." }, { status: 502 });
  }
}
