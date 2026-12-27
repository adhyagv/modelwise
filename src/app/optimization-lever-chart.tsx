export default function OptimizationLeverChart({ items }: {
  items: Array<{ label: string; status: "complete" | "incomplete" | "not-configured"; savings?: number }>;
}) {
  const completeValues = items.filter((item) => item.status === "complete").map((item) => Math.max(0, item.savings ?? 0));
  const maximum = Math.max(0.000001, ...completeValues);
  return (
    <section className="savings-chart" aria-label="Independent optimization savings by lever">
      <div className="results-heading"><h3>Potential savings by optimization lever</h3><span>Independent scenarios · not additive</span></div>
      {items.map((item) => (
        <div className="chart-row" key={item.label}>
          <div className="chart-label"><strong>{item.label}</strong><span>{item.status === "complete" ? "Complete estimate" : item.status === "incomplete" ? "Pricing / eligibility incomplete" : "Not configured"}</span></div>
          <div className="chart-track" role="img" aria-label={item.status === "complete" ? `${item.label}: ${Math.max(0, item.savings ?? 0).toFixed(4)} dollars monthly savings` : `${item.label}: no complete estimate`}>
            {item.status === "complete" && <span style={{ width: `${Math.max(0, (Math.max(0, item.savings ?? 0) / maximum) * 100)}%` }} />}
          </div>
          <small>{item.status === "complete" ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 4 }).format(item.savings ?? 0) : "Unavailable"}</small>
        </div>
      ))}
      <p className="field-help">Each lever is compared independently with the same standard, uncached baseline. Do not add these values together.</p>
    </section>
  );
}
