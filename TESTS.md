# Tests

## Current result

Run the test suite with:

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
- Zero-token Batch eligibility validation and documented committed-capacity
  rate blending, source attribution, and incomplete commitment pricing.
- Context thresholds, time pricing and holiday requirements, effective dates,
  selected modifiers, surcharge handling, rounding, and workload aggregation.
- Comparison input cache validation, cross-catalogue orchestration,
  quality-tier filtering, incomplete-pricing exclusion, deterministic ranking,
  baseline costs, per-request cost, savings, zero-cost baselines, and Batch
  behavior; independent caching/Batch/commitment scenarios, annualization,
  explicit route-share validation, deterministic integer request allocation,
  route savings, and incomplete route pricing.
- Saved-workload add/edit/delete list operations, localStorage round-trips,
  exact plain-English description persistence, backward-compatible loading of
  older records without descriptions, empty storage, malformed/invalid stored
  data, and storage read/write errors.
- Model-comparison UI regression coverage for restoring a selected workload's
  description, saving edited descriptions, reloading and re-selecting records,
  and clearing descriptions when starting a new workload.
- Workload-intake request, model-output and provenance schemas; workload parsing,
  generated identifiers, malformed JSON/schema, timeouts and provider failures;
  API request validation, missing-key handling, and HTTP error mapping.
- Backend lead/report contracts: email validation, spend-band validation,
  report cost bounds, PII-field stripping, public-label contact-detail rejection,
  and per-key request-window limits.
- Request-body guards reject oversized JSON payloads, including streamed bodies,
  on the lead, report, and Gemini intake routes.
- Gemini budget estimates apply a 1,024 output-token cap, a daily $4.50
  reservation ceiling, and the announced 2027 price transition in tests.

Test sources include:

- `src/data/*.test.ts`
- `src/types/model.test.ts`
- `src/types/workload.test.ts`
- `src/lib/cost-engine.test.ts`
- `src/lib/workload-comparison.test.ts`
- `src/lib/workload-storage.test.ts`
- `src/app/model-comparison.test.tsx`
- `src/types/workload-intake.test.ts`
- `src/lib/workload-intake.test.ts`
- `src/lib/workload-intake-api.test.ts`
- `src/lib/backend-services.test.ts`
- `src/lib/request-guards.test.ts`
- `src/lib/gemini-budget.test.ts`
- `src/lib/example.test.ts` (Vitest/jsdom setup smoke test)

## Not tested

- The workload comparison UI has targeted jsdom component tests for workload
  description persistence. There is still no full browser automation suite for
  cross-browser behavior or the complete Gemini intake review/edit flow.
- The Gemini SDK is exercised through an injected fake generator in unit tests;
  there is no live Gemini request test. Supabase, Resend, public report routing,
  social previews, and browser form submissions require external credentials
  and have not been live-tested in this source-only environment.
- Rate-limit unit tests exercise the in-memory fallback. The Supabase RPC
  migration has not been executed against a live project here, so shared
  enforcement across serverless instances remains unverified until configured.
- Test success verifies implementation behavior against the current catalogue
  data; it does not independently verify provider pricing or model quality.
- Scenario tests use synthetic catalogue records for documented
  committed-capacity multipliers; no current production catalogue entry has
  committed-capacity pricing, so those live comparison scenarios are expected
  to remain incomplete.
- Route calculations test the user's explicit shares. There is no test or
  implementation for task-aware automatic routing because the workload form
  has no per-task traffic distribution or benchmark evidence.
- Responsive layout is implemented in CSS but has no automated viewport
  regression suite.

GitHub Actions is configured in `.github/workflows/ci.yml` to run tests, lint,
TypeScript, and the production build for pushes and pull requests to `main`.


The backend-services suite also covers portable-report URL decoding, schema validation, and rejection of malformed/oversized portable IDs. The workload-intake suite covers Google's `DEADLINE_EXCEEDED` wording being classified as a 504 timeout. These newly added tests are included in the source bundle but have not been executed in the source-only editing environment.
