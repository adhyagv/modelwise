# ModelWise

ModelWise is a prototype for comparing estimated LLM API costs against a
representative workload. It is intended for developers and teams that want to
compare catalogue pricing across providers before choosing a model. The current
application is a client-side calculator, not a hosted analytics or billing
product.

## Features that work

- Enter monthly request volume, average input/output tokens, and a required
  catalogue quality tier.
- Create, select, edit, and delete multiple named workload comparisons. Saved
  workloads persist in this browser's localStorage only.
- Select a current baseline model and compare it with models from six
  provider/hosting catalogues.
- Optionally enter explicit cached-input tokens, cache-write tokens, and a
  cache-write TTL. Cache use is never inferred from repeated prefixes.
- Compare an all-Standard or all-Batch workload. A model is not Batch-priced
  when eligibility or a required Batch price is unknown.
- Calculate estimates with the deterministic engine; rank complete estimates
  by monthly cost; show cost per request and savings against a complete
  baseline.
- Exclude incomplete estimates with pricing issues, and show catalogue pricing
  sources and verification dates.
- Validate form inputs and pricing/workload data with Zod.

The catalogue currently contains 18 model entries. Pricing evidence and
discrepancies recorded during the catalogue audit are in
[PRICING_AUDIT.md](./PRICING_AUDIT.md). Read
[PRICING_SOURCES.md](./PRICING_SOURCES.md) for the evidence boundary and
pricing caveats.

## Technology

- Next.js 16 App Router and React 19
- TypeScript
- Zod 4 for runtime schemas
- Vitest 4, jsdom, and ESLint
- Exact rational/BigInt arithmetic in the cost engine; no LLM is used for
  mathematical calculations

## Run locally

Use Node.js 24 (the CI workflow's configured version) and npm.

```powershell
npm ci
npm run dev
```

Open <http://localhost:3000>. Enter a workload name and assumptions, choose a
baseline model, then use **Save workload** to keep it in this browser. Select a
saved workload to switch, edit its values and save again, or delete it. Submit
**Compare models** to calculate results for the current form values.

## Environment variables

The only variable in [.env.example](./.env.example) is
`NEXT_PUBLIC_APP_URL`. It is currently unused by application code and may be
left blank for local development. No API keys or third-party service
credentials are required for the current calculator. There is no Supabase,
Resend, or LLM provider integration.

## Checks

```powershell
npm test
npx tsc --noEmit
npm run lint
npm run build
```

The latest `npm test` run passes 134 tests in 13 files. GitHub Actions is
configured to run these checks on pushes and pull requests to `main`; see
[.github/workflows/ci.yml](./.github/workflows/ci.yml).

## Limitations

- Workloads persist in the current browser's localStorage only. They are not
  synchronized across devices or backed up; clearing browser storage removes
  them.
- It uses the entered averages as a representative request. Context-length
  thresholds are applied to that average, which may not reflect a distribution
  of request sizes.
- The quality tiers are catalogue classifications, not independently
  benchmarked quality results. See [MODEL_TIERS.md](./MODEL_TIERS.md).
- Region and optional service-tier modifiers are represented by the pricing
  model but are not selectable in the comparison UI. The UI uses the
  catalogue's base/global prices and selected Standard/Batch mode.
- Time-dependent rates that require a timestamp/holiday status cannot be
  resolved in the current UI and are excluded with an explanation.
- The comparison and catalogue are client-side. There is no account-based or
  server-side persistence, authentication, server-side API, rate limiting,
  report sharing, lead capture, email, chart dashboard, intelligent routing,
  or AI intake.
- Catalogue prices can change. Consult the provider source linked with each
  result before making a purchasing decision.
- A successful local build does not mean the project has been deployed.

## Screenshots and demo

No screenshot or demo video is included yet. Replace these placeholders only
with real captures of the current application.

- **Desktop screenshot:** _Placeholder — not captured yet._
- **Mobile screenshot:** _Placeholder — not captured yet._
- **Demo video:** _Placeholder — not recorded yet._

## Project documentation

- [Architecture](./ARCHITECTURE.md)
- [Tests](./TESTS.md)
- [Pricing sources and assumptions](./PRICING_SOURCES.md)
- [Model quality tiers](./MODEL_TIERS.md)
- [Build log](./BUILD_LOG.md)
- [Retrospective](./RETRO.md)
- [AI prompts](./PROMPTS.md)
- [Go-to-market hypotheses](./GTM.md)
- [Unit economics framework](./UNIT_ECONOMICS.md)
- [Customer conversations](./CUSTOMER_CONVERSATIONS.md)
- [Landing copy](./LANDING_COPY.md)
- [Metrics](./METRICS.md)
