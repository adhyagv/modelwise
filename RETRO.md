# Retrospective

This retrospective is based on the repository implementation, tests, catalogue
audit, and visible feature-commit history. It does not claim user validation or
production usage.

## Decisions reflected in the code

- Kept provider catalogues separate and combined them through a central
  registry, preserving provider attribution and source URLs.
- Used Zod schemas for workloads, models, pricing metadata, and comparison
  inputs so invalid or unsupported values are explicit.
- Kept cost calculations in a pure TypeScript module rather than UI code.
- Used rational arithmetic backed by `BigInt` and rounded the completed total
  once, rather than relying on repeated floating-point rounding.
- Represented unknown eligibility/pricing explicitly. An estimate with
  unresolved required pricing is incomplete and cannot enter the definitive
  ranking.
- Required explicit, disjoint cached-input and cache-write counts; the
  implementation does not infer cache hits from a repeated-prefix percentage.

## Important tradeoffs and limitations

- A single representative average request makes comparison simple, but can
  misstate cost when request sizes cross context thresholds or cache behavior
  varies.
- Quality tiers are manually assigned catalogue labels, not benchmark
  evidence.
- The comparison UI exposes a limited set of pricing dimensions. It does not
  ask for region, optional provider tiers, DeepSeek pricing time, or holiday
  status; some models are consequently excluded or priced only at the base
  default.
- The client-side app has no persistence, server-side validation boundary,
  accounts, sharing, or external integrations.
- Provider pricing changes over time. A source URL and catalogue date improve
  traceability but do not automatically refresh prices.

## Lessons visible from the implementation

- Provider price tables cannot safely be reduced to one input/output pair:
  context, cache TTL, Batch, region, time, and service-tier conditions matter.
- A documented unknown is safer than a guessed price or a zero-cost fallback.
- Tests for threshold boundaries and incomplete rates are important because a
  plausible total can still be wrong when a pricing dimension is missing.
- Separating comparison orchestration from arithmetic keeps rankings and
  savings dependent on the same calculation engine as individual estimates.

## Improvements if work continues

1. Validate catalogue quality labels with a published, task-relevant evaluation.
2. Model request distributions and multiple workload profiles instead of only
   one average request.
3. Add UI/browser regression tests and test the production deployment.
4. Add server-side validation and security controls before introducing
   persistence, lead capture, sharing, or third-party calls.
5. Refresh provider evidence and dates through a documented review process.
