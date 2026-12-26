# Product metrics

## Current measurement status

No product analytics, telemetry, or usage database is implemented. The
repository contains no measured traffic, conversion, retention, savings
realized, or customer counts. The test suite's pass count is an engineering
check, not a user metric.

## Suggested metrics (not currently collected)

| Metric | Definition | Privacy-conscious collection |
|---|---|---|
| Comparison completion rate | Submitted valid comparisons / comparison form starts | Aggregate event counts; no raw token values or model selections unless needed and disclosed |
| Validation failure rate | Invalid submissions / attempted submissions | Aggregate schema issue codes; avoid retaining submitted values |
| Complete-estimate rate | Comparisons with a complete baseline and at least one ranked model / valid comparisons | Aggregate outcomes and exclusion categories |
| Exclusion reasons | Counts by engine issue code | Aggregate code counts; do not include free text or personal data |
| Source-link usage | Clicks on a provider pricing source | Aggregate counts; avoid unique-user tracking by default |
| Reported usefulness | Voluntary, clearly disclosed feedback | Collect only with consent and define retention |

Before adding analytics, document consent, purpose, retention, access, and
deletion behavior. Do not infer financial savings achieved from calculator
estimates; realized savings require subsequent usage/billing evidence and an
appropriate comparison method.

## Targets

No targets or baselines have been set. Define them only after collecting a
reliable baseline and validating that the metric serves a product decision.
