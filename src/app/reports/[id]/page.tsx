import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { getPortableReportFromId, getPublicReport } from "@/lib/backend-services";

function money(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 4 }).format(value);
}

async function loadReport(id: string) {
  return getPortableReportFromId(id) ?? await getPublicReport(id).catch(() => null);
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const report = await loadReport(id);
  const title = report ? `ModelWise cost report · ${report.title}` : "ModelWise public cost report";
  const description = report ? `Estimated monthly savings: ${money(report.monthlySavingsUsd)}. Transparent LLM cost comparison.` : "A shared LLM cost comparison from ModelWise.";
  return {
    title,
    description,
    openGraph: { title, description, type: "website", images: [`/reports/${id}/opengraph-image`] },
    twitter: { card: "summary_large_image", title, description, images: [`/reports/${id}/opengraph-image`] },
  };
}

async function ReportContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const report = await loadReport(id);
  if (!report) {
    return <main className="public-report-page"><section className="public-report-card"><h1>Report not found</h1><p>This report may have expired, been removed, or contain an invalid link.</p><Link className="primary-button" href="/#workload-comparison">Create your own analysis →</Link></section></main>;
  }

  return (
    <main className="public-report-page">
      <header className="site-header"><Link className="brand" href="/"><span className="brand-mark" aria-hidden="true"><span /></span><span>ModelWise</span></Link></header>
      <section className="public-report-card">
        <p className="eyebrow">SHARED COST ANALYSIS</p>
        <h1>{report.title}</h1>
        <p className="field-help">Calculated {new Date(report.calculatedAt).toLocaleString()}</p>
        <div className="public-report-metrics">
          <article><span>Current monthly cost</span><strong>{money(report.baselineMonthlyUsd)}</strong><small>{report.baselineModel} · {report.baselineProvider}</small></article>
          <article><span>Optimized monthly cost</span><strong>{report.optimizedMonthlyUsd === undefined ? "Not available" : money(report.optimizedMonthlyUsd)}</strong><small>{report.optimizedModel ? `${report.optimizedModel} · ${report.optimizedProvider}` : "No complete lower-cost estimate"}</small></article>
          <article><span>Estimated monthly savings</span><strong>{money(report.monthlySavingsUsd)}</strong><small>{report.savingsPercentage === undefined ? "Percentage unavailable" : `${report.savingsPercentage.toFixed(2)}% vs. baseline`}</small></article>
          <article><span>Estimated annual savings</span><strong>{report.annualSavingsUsd === undefined ? "Not available" : money(report.annualSavingsUsd)}</strong><small>Monthly estimate × 12</small></article>
        </div>
        <h2>Workload summary</h2>
        <div className="public-report-metrics">
          <article><span>Monthly requests</span><strong>{report.monthlyRequestVolume.toLocaleString()}</strong></article>
          <article><span>Average input tokens / request</span><strong>{report.averageInputTokensPerRequest.toLocaleString()}</strong></article>
          <article><span>Average output tokens / request</span><strong>{report.averageOutputTokensPerRequest.toLocaleString()}</strong></article>
          <article><span>Required catalogue quality tier</span><strong>{report.requiredQualityTier}</strong></article>
        </div>
        <h2>Eligible model options</h2>
        {report.recommendations.length ? <div className="table-scroll"><table><thead><tr><th>Model</th><th>Provider</th><th>Monthly cost</th><th>Monthly delta</th></tr></thead><tbody>{report.recommendations.map((option) => <tr key={`${option.provider}-${option.model}`}><th>{option.model}</th><td>{option.provider}</td><td>{money(option.monthlyCostUsd)}</td><td>{option.monthlySavingsUsd === undefined ? "—" : money(option.monthlySavingsUsd)}</td></tr>)}</tbody></table></div> : <p>No complete alternative recommendations were included in this report.</p>}
        <p className="field-help">This report contains model and cost information only. It does not include email addresses, company details, prompts or personal workload descriptions. Estimates depend on the assumptions and pricing sources shown in the original analysis.</p>
        <Link className="primary-button" href="/#workload-comparison">Create your own analysis →</Link>
      </section>
    </main>
  );
}

export default function PublicReportPage({ params }: { params: Promise<{ id: string }> }) {
  return <Suspense fallback={<main className="public-report-page"><section className="public-report-card"><p>Loading shared report…</p></section></main>}><ReportContent params={params} /></Suspense>;
}
