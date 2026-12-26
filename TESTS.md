# Tests

## Current result

The latest `npm test` run completes successfully with **13 test files and 134
passing tests**.

```powershell
npm test
```

Related engineering checks:

```powershell
npx tsc --noEmit
npm run lint
npm run build
```

## Existing coverage

- Provider catalogue contents, identifiers, pricing fields, modifiers, and
  Zod model-schema validity.
- Model registry aggregation, unique IDs, provider/quality filters, and lookup.
- Workload schema validation.
- Cost calculation for standard, cached, cache-write, and supported Batch
  requests; unknown rates and unsupported conditions.
- Context thresholds, time pricing and holiday requirements, effective dates,
  selected modifiers, surcharge handling, rounding, and workload aggregation.
- Comparison input cache validation, cross-catalogue orchestration,
  quality-tier filtering, incomplete-pricing exclusion, deterministic ranking,
  baseline costs, per-request cost, savings, zero-cost baselines, and Batch
  behavior.
- Saved-workload add/edit/delete list operations, localStorage round-trips,
  empty storage, malformed/invalid stored data, and storage read/write errors.

Test sources include:

- `src/data/*.test.ts`
- `src/types/model.test.ts`
- `src/types/workload.test.ts`
- `src/lib/cost-engine.test.ts`
- `src/lib/workload-comparison.test.ts`
- `src/lib/workload-storage.test.ts`
- `src/lib/example.test.ts` (Vitest/jsdom setup smoke test)

## Not tested

- There are no component-rendering or browser automation tests in the checked-in
  Vitest suite.
- No live Supabase, Resend, AI provider, deployment, authentication, rate-limit,
  analytics, or report-sharing integration exists to test.
- Test success verifies implementation behavior against the current catalogue
  data; it does not independently verify provider pricing or model quality.
- Responsive layout is implemented in CSS but has no automated viewport
  regression suite.

GitHub Actions is configured in `.github/workflows/ci.yml` to run tests, lint,
TypeScript, and the production build for pushes and pull requests to `main`.
