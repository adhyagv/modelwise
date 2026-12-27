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
  workloads, including their plain-English descriptions, persist in this
  browser's localStorage only and restore when selected or after refresh.
- Select a current baseline model and compare it with models from six
  provider/hosting catalogues.
- Optionally enter explicit cached-input tokens, cache-write tokens, and a
  cache-write TTL. Cache use is never inferred from repeated prefixes.
- Compare an all-Standard or all-Batch workload. A model is not Batch-priced
  when eligibility or a required Batch price is unknown.
- Calculate estimates with the deterministic engine; rank complete estimates
  by monthly cost; show cost per request and savings against a complete
  baseline.
- Compare prompt-caching, Batch, and 20% committed-capacity scenarios
  independently against standard, uncached pricing. Unsupported scenarios are
  marked incomplete instead of being treated as savings.
- Cost an explicit request split across up to two compatible models, with
  deterministic integer request allocation, monthly/annual deltas, and
  per-model source attribution.
- Show annualized cost/savings, line-item breakdowns, calculation time, pricing
  sources, and catalogue verification dates.
- Exclude incomplete estimates with pricing issues, and show catalogue pricing
  sources and verification dates.
- Validate form inputs and pricing/workload data with Zod.
- Optionally describe a workload in plain English. A server-side Gemini request
  returns a schema-validated draft with field provenance; users review and edit
  it before applying it to the calculator. Manual entry remains available.
- Show a responsive comparison chart, savings overview, annualized opportunity,
  and threshold-specific Meterline / savings-alert lead-capture prompts.
- Submit lead requests through a validated server route. Supabase stores leads;
  Resend notification is optional and reports its configured/unconfigured state.
- Create public cost-summary reports stored in Supabase, with privacy-filtered
  content, report pages, dynamic Open Graph artwork, and Twitter metadata.

The catalogue currently contains 18 model entries. Pricing evidence and
discrepancies recorded during the catalogue audit are in
[PRICING_AUDIT.md](./PRICING_AUDIT.md). Read
[PRICING_SOURCES.md](./PRICING_SOURCES.md) for the evidence boundary and
pricing caveats.

## Technology

- Next.js 16 App Router and React 19
- TypeScript
- Zod 4 for runtime schemas
- Supabase REST API for lead, public-report and shared Gemini-budget persistence
- Resend REST API for optional internal lead notification
- Vitest 4, jsdom, and ESLint
- Exact rational/BigInt arithmetic in the cost engine; no LLM is used for
  mathematical calculations
- Responsive native CSS bar charts; no charting dependency is required

## Run locally

Use Node.js 24 (the CI workflow's configured version) and npm.

```powershell
npm ci
npm run dev
```

Open <http://localhost:3000>. Enter a workload name and assumptions, choose a
baseline model, then use **Save workload** to keep it in this browser. Select a
saved workload to switch, edit its values and save again, or delete it. Submit
**Compare models** to calculate results for the current form values. For
plain-English intake, set the optional `GEMINI_API_KEY` in `.env.local`, enter a
description, review/edit all extracted fields, and apply the reviewed draft.

## Environment variables

- `GEMINI_API_KEY` — optional server-only key for workload intake. Without it,
  intake returns a clear unavailable response and manual entry still works.
  Never use a `NEXT_PUBLIC_` prefix for this key. Intake is limited to six
  requests per ten minutes and uses a conservative daily budget reservation
  capped at $4.50 based on an input-token upper estimate and a 1,024-token
  output cap. With Supabase configured this is shared atomically; without it,
  it is per process. The estimate uses $0.75/$3.75 per million tokens through
  2026-12-31 and $1.50/$7.50 from 2027-01-01.
- `NEXT_PUBLIC_APP_URL` — public site origin used in shareable report URLs.
- `SUPABASE_URL` — Supabase project URL, used only by server routes.
- `SUPABASE_SERVICE_ROLE_KEY` — server-only service-role key. Never expose it
  with a `NEXT_PUBLIC_` prefix or commit it.
- `RESEND_API_KEY` — optional server-only key for lead notification email.
- `RESEND_FROM_EMAIL` — verified sender address for Resend.
- `LEADS_NOTIFICATION_EMAIL` — destination for internal lead notifications.

Copy `.env.example` to `.env.local`. Run the SQL in
`supabase/migrations/202612270001_modelwise_leads_and_reports.sql` in the
Supabase SQL editor before enabling lead capture or public reports. Set the
Supabase variables to enable persistence and shared request controls. Set all
three Resend variables to send internal notification emails; leads can still
be stored without Resend. If Supabase Cron is enabled, schedule this cleanup
statement daily to delete old hashed request-window keys:

```sql
delete from public.modelwise_rate_limits
where window_start < now() - interval '7 days';
```

Descriptions submitted for intake are sent to Google Gemini; do not include
sensitive information. Without Supabase credentials, lead capture returns a
clear setup-required message and does not store personal information. The share
button instead creates a validated portable report URL that does not require a
database; portable reports are not centrally stored or revocable.

## Deploy to Vercel

1. Push the project to a GitHub repository and import that repository into
   [Vercel](https://vercel.com/new) as a Next.js project.
2. Add the required environment variables from the section above in the Vercel
   project settings. Keep all secret variables server-only; do not use a
   `NEXT_PUBLIC_` prefix for service credentials.
3. In Supabase, run the included migration in the SQL Editor before enabling
   persistent lead capture, shared rate limits, the daily Gemini budget guard,
   or public reports.
4. Configure a verified Resend sender and notification destination if internal
   lead emails are required.
5. Set `NEXT_PUBLIC_APP_URL` to the final HTTPS deployment origin, deploy, and
   verify the home page, a comparison, lead submission, report creation, and
   the report's social preview.

A deployment has not been performed from this source bundle. Supabase and
Resend routes intentionally return setup errors until real credentials and
the SQL migration are configured.

## Checks

```powershell
npm test
npx tsc --noEmit
npm run lint
npm run build
```

The current suite includes workload-intake schema, parser, and API-handler
tests. GitHub Actions is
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
- The route mix is user-specified and costed deterministically; it is not
  task-aware automatic routing and does not infer quality from benchmarks.
- The 20% committed-capacity scenario is a usage-share assumption, not a
  20%-off discount. Current catalogue entries do not have verified
  committed-capacity rates, so those scenario results remain incomplete.
- Optimization deltas are separate counterfactuals against the same
  standard/uncached reference. They are not additive and do not represent
  combined savings.
- Saved workload profiles remain in this browser's localStorage; they are not
  synchronized across devices or accounts. Lead and report data use Supabase
  only when the migration and server credentials are configured.
- With the Supabase migration and service-role credentials configured, API
  request windows and the $4.50/day Gemini reservation use atomic shared
  database functions. Without Supabase, rate limits and budget reservations
  fall back to in-memory per-process guards and are not global across
  serverless workers. The Gemini reservation is an estimated upper bound,
  not provider billing telemetry.
- Resend notifications require a verified sender and configured destination.
  A lead is saved before notification is attempted, so an email failure does
  not discard the lead.
- The Meterline prompt records an explicit review request; it does not imply a
  partnership, guarantee a response, or automatically open an external sales
  workflow. Low-savings signups are stored as interest; no recurring alert is
  activated by this prototype.
- Public reports include only model and cost summaries. They exclude prompts,
  email, company, role and other lead data. Anyone with the generated link can
  view the report; links are unlisted, not password-protected.
- Workload intake is optional, requires a Google Gemini API key, and depends on
  Google's service availability. Manual entry remains available.
- Gemini intake produces a draft only. Users must review it; inferred/defaulted
  fields are labelled. It does not infer cached tokens or select Batch pricing,
  and Gemini is never used for cost calculations.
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


### Shareable report behavior

When Supabase is configured, report summaries are stored in `modelwise_reports` and shared with persistent UUID URLs. When Supabase is not configured or the report store is temporarily unavailable, the share button creates a self-contained portable URL containing only the Zod-validated aggregate cost summary. Portable links work without a database, but they are not stored centrally and cannot be revoked; anyone who has the URL can decode its public summary. Never put prompts, emails, company names, or other personal information in the report payload.


### Local demo mode and external services

Without Supabase credentials, public report sharing falls back to a self-contained `share-` URL containing only validated aggregate cost data. This link is not centrally stored or revocable. Lead capture is deliberately disabled in demo mode: the form reports that no lead was stored or emailed. Configure `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, and `LEADS_NOTIFICATION_EMAIL`, then apply the migration in `supabase/migrations/` to enable persistent leads, rate limits, the Gemini budget guard, and persistent report links. Never use a service-role key in a `NEXT_PUBLIC_` variable.
