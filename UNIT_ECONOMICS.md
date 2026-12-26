# Unit economics framework

> **No actual business economics are available in this repository.** There is
> no product price, customer count, revenue, acquisition spend, usage
> telemetry, hosting bill, or support-cost measurement.

## Variables to measure if a paid product is tested

| Variable | Definition | Current value |
|---|---|---|
| `P` | Monthly revenue per paying account | Unknown |
| `N` | Paying accounts in the period | Unknown |
| `H` | Hosting and infrastructure cost per account | Unknown |
| `S` | Support and operations cost per account | Unknown |
| `A` | Acquisition spend in the period | Unknown |
| `New` | New paying accounts attributed to that spend | Unknown |

Illustrative formulas:

- Monthly recurring revenue = `P × N`
- Contribution per account = `P − H − S`
- Contribution margin = `(P − H − S) / P`, when `P > 0`
- Acquisition cost per new account = `A / New`, when `New > 0`
- Simple payback months = acquisition cost / contribution per account, when
  contribution per account is positive

## Illustrative example format (not a forecast)

If a future experiment assumes a hypothetical price `P_example`, hypothetical
account count `N_example`, and measured/estimated costs `H_example` and
`S_example`, report:

```text
Illustrative MRR = P_example × N_example
Illustrative contribution/account = P_example − H_example − S_example
```

Replace every placeholder with a dated, sourced assumption before presenting
numeric economics. Do not interpret this framework as evidence of willingness
to pay, margin, revenue, or a viable business.

## Cost-specific considerations

If ModelWise later calls external LLMs for intake, include their metered usage
in `H`, set explicit per-account/request spending limits, and measure actual
cost. The current implementation makes no LLM calls, so it has no LLM intake
cost to report.
