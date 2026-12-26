# Model quality tiers

## Meaning in this project

Each catalogue entry has one of three labels: `low`, `standard`, or `high`.
The comparison form treats them as an ordered catalogue classification:

```text
low < standard < high
```

Selecting a required tier includes models with that label or a higher label.
The classification is stored per model in the provider catalogue and validated
by the shared Zod schema.

## Evidence and limitations

These labels are **not independently benchmarked results**. The repository
does not contain a benchmark suite, evaluation dataset, scoring rubric, test
results, or third-party quality measurements supporting the labels. They
should not be interpreted as a guarantee of task performance or as proof that
two models at the same tier are equivalent.

The tier filter is a convenience for narrowing the price comparison. It does
not establish equivalent quality for a real workload. Users should validate
candidate models against their own tasks before making a migration decision.

## Catalogue assignments

| Tier | Catalogue entries |
|---|---|
| High | GPT-6.3 Astra; GPT-6.2 Sol; Claude Opus 5.5; Gemini Carbon; Mistral Large 4; DeepSeek V4 Pro 0813; Together AI - GLM-5.3 |
| Standard | GPT-6.1 Terra; Claude Sonnet 5.5; Gemini Neon; Mistral Small 4; DeepSeek V4.1 Flash 1214; Together AI - GLM-5.3 Flash |
| Low | GPT-6 Luna; Claude Haiku 5.5; Gemini Helium; Ministral 3 (3B); Together AI - Qwen3.5 9B |

Assignments reflect the repository catalogue, not a new assessment in this
document.

## Possible improvement

If tiers become a decision-critical feature, define task-specific evaluation
criteria, run reproducible benchmarks, publish methods and dates, and store
quality evidence separately from price metadata. Until then, keep these labels
clearly marked as catalogue classifications.
