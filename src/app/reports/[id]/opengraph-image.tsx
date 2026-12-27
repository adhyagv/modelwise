import { ImageResponse } from "next/og";
import { getPortableReportFromId, getPublicReport } from "@/lib/backend-services";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function OpenGraphImage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const report = getPortableReportFromId(id) ?? await getPublicReport(id).catch(() => null);
  const savings = report ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 }).format(report.monthlySavingsUsd) : "Transparent LLM cost insights";
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: "#f4f7f3", color: "#183128", fontFamily: "Arial" }}>
      <div style={{ fontSize: 28, fontWeight: 700, color: "#34745b" }}>MODELWISE · SAVINGS YOU CAN TRUST</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <div style={{ fontSize: 58, fontWeight: 700 }}>{report?.title ?? "LLM cost analysis"}</div>
        <div style={{ fontSize: 34, color: "#52665c" }}>Estimated monthly savings</div>
        <div style={{ fontSize: 86, fontWeight: 700, color: "#176342" }}>{savings}</div>
      </div>
      <div style={{ fontSize: 24, color: "#52665c" }}>ModelWise · Transparent AI API cost comparison</div>
    </div>,
    size,
  );
}
