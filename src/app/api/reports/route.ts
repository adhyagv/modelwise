import { NextResponse } from "next/server";
import { isRequestAllowed, createPublicReport, isSupabaseConfigured, publicReportSchema } from "@/lib/backend-services";
import { readJsonBody } from "@/lib/request-guards";


export async function POST(request: Request) {
  try {
    if (!(await isRequestAllowed(request, "report", 8, 60 * 60_000))) {
      return NextResponse.json({ error: "Too many report requests. Please try again later." }, { status: 429 });
    }
  } catch {
    return NextResponse.json({ error: "Request protection is temporarily unavailable. Please retry later." }, { status: 503 });
  }
  if (!isSupabaseConfigured()) return NextResponse.json({ error: "Public reports are not configured yet." }, { status: 503 });
  const body = await readJsonBody(request, 32 * 1024);
  if (!body.success) return NextResponse.json({ error: body.reason === "too-large" ? "Report payload is too large." : "Invalid JSON body." }, { status: body.reason === "too-large" ? 413 : 400 });
  const parsed = publicReportSchema.safeParse(body.data);
  if (!parsed.success) return NextResponse.json({ error: "The report data is invalid or exceeds the supported range." }, { status: 400 });
  try {
    const id = await createPublicReport(parsed.data);
    const base = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || new URL(request.url).origin;
    return NextResponse.json({ url: `${base}/reports/${id}` }, { status: 201 });
  } catch (error) {
    console.error("[public-report] Creation failed", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "The report could not be saved. Check the Supabase report-table setup." }, { status: 502 });
  }
}
