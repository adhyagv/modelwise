# Architecture

## Current application

The current app is a small Next.js App Router application. The home route
renders the landing content and an interactive client component. Comparison
logic is separate from the component and calls the deterministic cost engine.

```mermaid
flowchart TD
    U[User] --> P[App Router home page]
    P --> C[Client workload comparison form]
    C --> L[Zod-validated localStorage workload profiles]
    L --> C
    C --> V[Zod comparison input schema]
    V --> W[Workload comparison orchestrator]
    W --> R[Six-provider model registry]
    W --> E[Deterministic cost engine]
    R --> E
    E --> O[Complete estimate or pricing issues]
    O --> C
    C --> D[Ranked estimates, baseline, savings, exclusions, source links]
```

The Mermaid diagram describes the current request path. It does not imply a
backend, database, external AI call, or report-storage service.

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
| `src/lib/workload-comparison.ts` | Adapts one comparison input to each eligible model, ranks complete results, computes savings |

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
   cost per request, and computes signed savings against a complete baseline.
   When the baseline is incomplete, savings are withheld.
7. The selected workload is stored in browser localStorage; the UI presents
   ranked results and exclusions, including provider, source URL, pricing
   date, and API-ID review status where applicable.

The engine uses rational arithmetic backed by `BigInt` and rounds the final
USD result to six decimal places. Missing pricing is not treated as zero.

## Current limitations

- Inputs describe one representative request profile, not a distribution of
  request sizes or traffic periods. Multiple named profiles are stored in the
  current browser's localStorage, not remotely synchronized.
- The form, comparison, and persistence run in the browser. There is no API
  boundary, account identity, sharing, or server-side enforcement.
- Cache usage must be entered explicitly; repeated-prefix percentage is not
  converted into cache hits.
- The UI does not collect pricing dates, holiday status, region, or provider
  service-tier choices. Models requiring unresolved context are excluded or
  use the catalogue's default/base rates as described in the UI.
- Catalogue quality tiers are labels, not benchmark scores.

## Future architecture (proposal, not implemented)

If product requirements justify it, a later design could put validation and
cost calculation behind a server-side API, store user-authorized workload
profiles and reports, and add separately secured integrations for lead capture
or email. Any AI intake should produce a schema-validated draft with a manual
editing path; the deterministic engine must remain responsible for all cost
math. These are proposals, not existing services or commitments.
