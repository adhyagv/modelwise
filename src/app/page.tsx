import Link from "next/link";

export default function Home() {
  return (
    <main className="landing">
      <header className="site-header">
        <Link className="brand" href="/" aria-label="ModelWise home">
          <span className="brand-mark" aria-hidden="true">
            <span />
          </span>
          <span>ModelWise</span>
        </Link>
      </header>

      <section className="hero" aria-labelledby="hero-title">
        <p className="eyebrow">LLM COST OPTIMIZER</p>
        <h1 id="hero-title">Savings you can trust.</h1>
        <p className="hero-description">
          Understand your AI API spending and discover smarter ways to optimise
          costs.
        </p>
        <button className="primary-button" type="button">
          Analyse My AI Costs
          <span aria-hidden="true">-&gt;</span>
        </button>
      </section>
    </main>
  );
}
