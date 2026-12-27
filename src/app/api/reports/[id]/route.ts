import { NextResponse } from "next/server";
import { getPortableReportFromId, getPublicReport } from "@/lib/backend-services";


export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  try {
    const report = getPortableReportFromId(id) ?? await getPublicReport(id);
    if (!report) return NextResponse.json({ error: "Report not found." }, { status: 404 });
    return NextResponse.json(report, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } });
  } catch {
    return NextResponse.json({ error: "Report service is unavailable." }, { status: 503 });
  }
}
