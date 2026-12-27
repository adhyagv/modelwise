# Architecture

## Current application

The current app is a small Next.js App Router application. The home route
renders the landing content and an interactive client component. Comparison
logic is separate from the component and calls the deterministic cost engine.

```mermaid
flowchart TD
    U[User] --> P[App Router home page]
    P --> C[Client workload comparison form]
    C -->|Optional plain-English description| A[POST /api/workload/parse]
    A --> H[Workload intake handler]
    H -->|Server-only API key| G[Google Gemini]
    G --> H
    H -->|Zod-validated draft and field provenance| C
    C --> L[Zod-validated localStorage workload profiles]
    L --> C
    C --> V[Zod comparison input schema]
    V --> W[Workload comparison orchestrator]
    W --> R[Six-provider model registry]
    W --> E[Deterministic cost engine]
    R --> E
    E --> O[Ranked estimate, breakdown, sources, or pricing issues]
    W --> S[Independent cache, Batch, and commitment scenarios]
    W --> RT[Validated explicit route split]
    O --> C
    S --> C
    RT --> C
    C --> D[Monthly and annual costs, savings, routing, exclusions]
    C --> CH[SVG savings chart and threshold CTA]
    CH --> L[POST /api/leads]
    L --> DB[(Supabase leads)]
    L --> RS[Optional Resend notification]
    C --> RP[POST /api/reports]
    RP --> RDB[(Supabase public report summary)]
    RDB --> PUB[/reports/id public page and OG image/]
```

The optional intake path calls Google Gemini through a server-side route. The
calculator and local workload list remain client-side. Lead capture and public
report routes use Supabase's REST API with a server-only service-role key;
Resend is an optional notification provider. Public report pages read only a
PII-free summary. These integrations require environment variables and the
included SQL migration. The Gemini daily reservation uses an atomic Supabase
RPC when the project is configured, with an in-memory fallback for local use.

## Application structure

| Path | Responsibility |
|---|---|
| `src/app/page.tsx` | Landing page and comparison component composition |
| `src/app/model-comparison.tsx` | Client-side form, validation feedback, and results UI |
| `src/app/globals.css` | Global and responsive styles |
| `src/data/*-models.ts` | Provider-specific model and pricing catalogues |
| `src/data/model-registry.ts` | Combines six catalogues and provides lookup/filter helpers |
| `src/types/model.ts` | Zod model/pricing metadata schema |
| `src/types/workload.ts` | Zod workload schema |
| `src/types/cost-calculation.ts` | Cost request, scenario, and workload input schemas |
| `src/types/workload-comparison.ts` | User comparison input schema |
| `src/lib/workload-storage.ts` | Zod-validated localStorage persistence and saved-workload list operations |
| `src/lib/cost-engine.ts` | Pure pricing calculation and incomplete-pricing reporting |
| `src/lib/workload-comparison.ts` | Evaluates eligible models, independent optimization scenarios, explicit route allocations, and monthly/annual deltas |
| `src/app/api/workload/parse/route.ts` | Server-side Gemini SDK call; reads `GEMINI_API_KEY` without exposing it to the browser |
| `src/lib/workload-intake-api.ts` | Testable API request validation and error-to-response mapping |
| `src/lib/workload-intake.ts` | Intake system prompt, Gemini JSON schema, and strict output parsing |
| `src/types/workload-intake.ts` | Zod schemas for the request, structured output, provenance, result, and API errors |
| `src/lib/backend-services.ts` | Server-only Zod contracts, Supabase REST access, Resend notification, and HMAC-keyed shared request-window RPC with local fallback |
| `src/lib/gemini-budget.ts` | Conservative $4.50 daily Gemini reservation estimate using shared Supabase RPC or per-process local fallback |
| `src/app/api/leads/route.ts` | Validated lead intake, honeypot, rate limiting, Supabase insert, and optional Resend notification |
| `src/app/api/reports/route.ts` | PII-filtered public report creation with a UUID URL |
| `src/app/api/reports/[id]/route.ts` | Public report JSON read endpoint |
| `src/app/reports/[id]/page.tsx` | Public report page and social metadata |
| `src/app/reports/[id]/opengraph-image.tsx` | Dynamic Open Graph image for a public report |
| `src/app/lead-capture.tsx` | Threshold-specific lead capture / alert-interest form |
| `src/app/savings-chart.tsx` | Responsive accessible monthly-cost comparison chart |
| `src/app/share-report-button.tsx` | Creates and copies a shareable report URL |
| `src/lib/request-guards.ts` | Streamed JSON body parsing with per-route byte caps |
| `supabase/migrations/202612270001_modelwise_leads_and_reports.sql` | Leads and PII-free public report tables with RLS enabled and no client policies |

## Workload comparison and calculation flow

1. The user creates or selects a named workload, then enters monthly request
   volume, average input/output tokens, a required quality tier, a baseline,
   optional explicit cached/write token counts and TTL, and Standard or Batch
   mode.
2. The comparison input schema validates positive request volume, safe integer
   token counts, the disjoint cache-token partition, and cache-write TTL rules.
3. The orchestrator filters models below the selected catalogue quality tier.
   For each remaining catalogue entry, it builds a model-specific workload and
   invokes `calculateWorkloadCost`.
4. The existing engine selects the model's documented base rate, applicable
   context tier, supported cache/Batch rates, and explicitly selected pricing
   modifiers. The UI currently selects no regional or optional service-tier
   modifier.
5. The engine returns either a complete total with source metadata or an
   incomplete result with issues. Incomplete results are not ranked.
6. The orchestrator sorts complete estimates by monthly USD cost, calculates
   cost per request and annualized cost, and computes signed savings against a
   complete baseline. When the baseline is incomplete, savings are withheld.
7. Separate cache, Batch, and committed-capacity scenarios each compare
   independently against standard, uncached cost. Their savings are not added.
   Batch eligibility is checked for every model. Commitment pricing is only
   calculated from model-specific documented metadata; the 20% input is a
   workload share, not an assumed discount.
8. An optional route mix validates unique model IDs and shares summing to 100%.
   Integer monthly request counts use largest-remainder allocation with
   deterministic model-ID tie-breaking. Every routed model must meet the
   selected quality tier and have complete standard, uncached pricing.
9. The selected workload is stored in browser localStorage; results include
   line items, provider/source attribution, source verification dates, and the
   calculation timestamp.

The separate optional intake flow sends only the user's description to
`POST /api/workload/parse`. The route uses the server-side `GEMINI_API_KEY`,
requests JSON using the intake schema, and validates the generated fields with
Zod. The client then lets the user review and edit each extracted field before
applying it. A baseline is preselected only for an exact provider and catalogue
model match. The intake's repeated-prefix and batch-eligible percentages do not
become cache-token or Batch-pricing assumptions; those remain explicit manual
calculator inputs. Reviewed intake data and field-source labels are stored
alongside the saved local workload.

The engine uses rational arithmetic backed by `BigInt` and rounds the final
USD result to six decimal places. Missing pricing is not treated as zero.

## Current limitations

- Inputs describe one representative request profile, not a distribution of
  request sizes or traffic periods. Multiple named profiles are stored in the
  current browser's localStorage, not remotely synchronized.
- The comparison and saved-workload list run in the browser. Workload profiles
  are not synchronized across devices and there is no account identity or
  authentication. Lead capture, public reports and the Gemini reservation use
  server-side API routes when configured.
- Cache usage must be entered explicitly; repeated-prefix percentage is not
  converted into cache hits.
- The UI does not collect pricing dates, holiday status, region, or provider
  service-tier choices. Models requiring unresolved context are excluded or
  use the catalogue's default/base rates as described in the UI.
- Catalogue quality tiers are labels, not benchmark scores.
- Route shares are specified by the user and priced as a cost scenario. The
  application does not choose routes by request intent or benchmarked model
  quality.
- No current catalogue entry contains verified committed-capacity rates.
  Therefore the 20% commitment scenarios remain incomplete unless documented
  model-specific rates are added; no savings are inferred.
- Annualized figures multiply the current monthly estimate by 12 and do not
  predict changing traffic, price updates, or seasonality.
- Gemini intake requires `GEMINI_API_KEY`; live provider availability is not
  guaranteed and a successful request has not been verified in this source-only
  build. Submitted descriptions are sent to Google. Intake does not make pricing
  or model-quality decisions.
- The $4.50/day Gemini budget is based on a conservative character/token
  estimate, not returned usage metadata. With Supabase configured, atomic
  database functions enforce aggregate budget reservations and fixed-window
  request limits across instances; without it, both fall back to per-process
  memory and are not global.
- Public reports are unlisted UUID URLs, not authenticated or password-protected.
  Public labels are constrained to display-safe characters and contact data is
  excluded from the report schema. Lead notifications through Resend and
  report/lead storage require correct credentials and external configuration.

## Scaling to 10,000 public reports per day

This is a capacity design target, not a measured benchmark. Ten thousand
reports per day averages roughly 0.12 report creations per second, but peak
traffic and public page/image reads can be much higher. The current application
uses stateless Next.js route handlers, Supabase PostgREST, a UUID primary key,
and a created-at index. It is a reasonable prototype foundation, not a proven
10k/day service.

For that target: keep API handlers stateless and deploy behind the Vercel edge;
keep public report payloads small and versioned; serve report pages and OG images
through CDN caching with bounded stale-while-revalidate windows; keep database
indexes on report ID and creation time; use Supabase connection pooling for any
future direct database workers; and move notification delivery to a queue so
Resend latency does not hold the user-facing request open. Monitor report write
latency, 4xx/5xx rates, rate-limit denials, database storage, and cache hit ratio.
Run a load test at expected peak traffic before advertising the capacity.

The present migration includes fixed-window request-limit rows and a manual
seven-day cleanup statement. At sustained volume, run that cleanup on a schedule
and decide on a public-report retention policy before introducing partitioning
or archival. Do not add retention deletion until product requirements decide
how long a shared link must remain valid. The current code has not been load
tested or benchmarked at 10,000 reports/day.

## Future architecture (proposal, not implemented)

Further production hardening could add user authentication, cloud-synchronized
workload profiles, shared distributed rate limiting, measured token-usage
reconciliation against provider billing, report expiry/deletion controls, and
browser end-to-end tests. The current cost engine remains deterministic; AI is
used only to draft workload fields for review.


### Portable public-report fallback

The report button first attempts Supabase persistence. If the report service is unconfigured or unavailable, it creates a self-contained `share-` URL from the validated public-report schema. The server decodes and validates that payload before rendering the report and social image. Portable URLs are bearer links: they are not stored centrally, cannot be revoked, and should contain only aggregate cost/workload metrics and public model labels. Supabase-backed UUID reports remain the persistent/revocable storage path.


### External-service fallback behavior

If Supabase is absent, report creation falls back to a stateless portable URL validated against the same public report schema. This is useful for demos but is not centrally stored or revocable. Lead capture fails closed and explicitly tells the user that no data was stored or emailed; it does not silently save personal information in browser storage. Production lead capture, shared rate limiting, the daily Gemini budget guard, and persistent reports require the Supabase migration and server-only credentials. Resend notification delivery additionally requires a verified sender and notification recipient.
