export default function SavingsChart({ items }: {
  items: Array<{ name: string; provider: string; cost: number; savings: number }>;
}) {
  if (!items.length) return <p className="empty-state">No complete model estimates are available to chart.</p>;
  const maximum = Math.max(0.000001, ...items.map((item) => Math.max(item.cost, item.savings, 0)));
  return (
    <section className="savings-chart" aria-label="Top model cost comparison chart">
      <div className="results-heading"><h3>Top model cost comparison</h3><span>Monthly USD · lower cost is better</span></div>
      {items.map((item) => (
        <div className="chart-row" key={`${item.provider}-${item.name}`}>
          <div className="chart-label"><strong>{item.name}</strong><span>{item.provider} · {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 4 }).format(item.cost)} / mo</span></div>
          <div className="chart-track" role="img" aria-label={`${item.name} estimated monthly cost ${item.cost.toFixed(4)} US dollars`}><span style={{ width: `${Math.max(1, (item.cost / maximum) * 100)}%` }} /></div>
          <small>{item.savings >= 0 ? `${new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 4 }).format(item.savings)} below baseline` : `${new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 4 }).format(Math.abs(item.savings))} above baseline`}</small>
        </div>
      ))}
      <p className="field-help">Estimates use the selected workload and catalogue prices. They are not billing records.</p>
    </section>
  );
}
