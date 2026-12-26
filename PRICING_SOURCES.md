# Pricing sources and assumptions

## Evidence boundary

This document summarizes the catalogue and evidence recorded in
[PRICING_AUDIT.md](./PRICING_AUDIT.md). That report states that provider-owned
documentation was checked on **2026-12-24**. This documentation pass did not
independently re-open or re-verify the provider pages, their current prices, or
availability. Treat the dates and findings below as reported audit evidence,
not a new independent verification.

The catalogue attaches a provider source URL and `pricingVerifiedAt` date to
each model. The application displays those values to preserve attribution;
they do not guarantee that a provider has not changed a price since the date.
Prices in the report are USD per million tokens unless stated otherwise.

## Catalogue source map

| Catalogue/provider | Entries | Sources recorded by the audit | Assumptions and caveats |
|---|---|---|---|
| OpenAI | GPT-6.3 Astra, GPT-6.2 Sol, GPT-6.1 Terra, GPT-6 Luna | [Models](https://developers.openai.com/api/docs/models); [Pricing](https://developers.openai.com/api/docs/pricing) | Base, Batch, cached-input, and cache-write rates have separate fields. Long-context rates apply above 272,000 input tokens. Some processing, regional, and background modifiers are conditional. Batch cache-write prices are not documented; do not derive them from Batch discounts. |
| Anthropic | Claude Opus 5.5, Claude Sonnet 5.5, Claude Haiku 5.5 | [Opus 5.5](https://platform.claude.com/docs/en/models/opus-5-5/overview); [Sonnet 5.5](https://platform.claude.com/docs/en/models/sonnet-5-5/overview); [Haiku 5.5](https://platform.claude.com/docs/en/models/haiku-5-5/overview); [Pricing](https://platform.claude.com/docs/en/about-claude/pricing); [Batch](https://platform.claude.com/docs/en/build-with-claude/batch-processing) | Cache-write rates differ by TTL. Haiku has a context pricing tier above 100,000 input tokens. US-only inference is a conditional surcharge. Batch cache-write prices are not documented. The audit describes Opus/Sonnet 5.5 as Legacy but available at audit time. |
| Google Gemini | Gemini Carbon, Gemini Neon, Gemini Helium | [Models](https://aistudio.google.com/docs/models); [Pricing](https://aistudio.google.com/docs/pricing); [Caching](https://aistudio.google.com/docs/caching) | Catalogue standard/base prices are not every available tier. Batch, Flex, Priority, and Contributor conditions differ. The audit records a future cache-write pricing change effective 2027-01-12. Cache semantics and eligibility are not interchangeable with explicit cache writes. |
| Mistral | Mistral Large 4, Mistral Small 4, Ministral 3 (3B) | [Large 4](https://docs.mistral.ai/models/mistral-large-4-0/); [Small 4](https://docs.mistral.ai/models/mistral-small-4-0-26-03/); [Ministral 3 (3B)](https://docs.mistral.ai/models/ministral-3-3b-25-12/); [Pricing](https://docs.mistral.ai/inference/pricing/); [Caching](https://docs.mistral.ai/inference/conversations/advanced/prompt-caching/); [Batch](https://docs.mistral.ai/inference/batch-processing/) | The audit flags exact IDs for review. It does not establish model-specific cached prices for Small 4 and Ministral 3 (3B). Regional inference is a conditional modifier. |
| DeepSeek | DeepSeek V4.1 Flash 1214, DeepSeek V4 Pro 0813 | [Models and pricing](https://api-docs.deepseek.com/quick_start/pricing/) | Catalogue peak rates are accompanied by a UTC peak/off-peak schedule. The UI lacks the timestamp/holiday inputs needed to resolve this schedule, so estimates needing it are excluded. Batch eligibility is unknown in the audit. |
| Together AI (hosted open-weight) | Qwen3.5 9B, GLM-5.3 Flash, GLM-5.3 | [Serverless models](https://docs.together.ai/docs/serverless/models); [Batch](https://docs.together.ai/docs/inference/batch/overview); [Caching](https://docs.together.ai/docs/inference/chat/prompt-caching); [GLM quickstart](https://docs.together.ai/docs/glm-5.3-quickstart); [Pricing behavior](https://docs.together.ai/docs/serverless/overview) | These are Together-hosted entries, not first-party Qwen/Z.ai API claims. The audit says generic Batch support applies to “most” models, not necessarily each entry. Region surcharges and cached-rate behavior are model-specific. |

## Calculation assumptions in the implementation

- Input, cached-input, cache-write, and output tokens are charged in separate
  categories. Cached and cache-write counts are disjoint subsets of total input.
- Per-million-token prices are applied to token counts; Batch rates are used
  only when documented and the model is marked Batch-eligible.
- Cache-write pricing requires a matching documented TTL or an explicit
  catalogue formula. Unsupported TTLs do not fall back to another rate.
- Context tiers use the catalogue threshold and representative request input
  count. The comparison UI uses average input tokens as that representative.
- Time-based modifiers require explicit pricing context; the current UI does
  not collect a timestamp or holiday status.
- Regional/service modifiers are only applied when explicitly selected by
  engine callers. The comparison UI currently uses base/global pricing.
- Incomplete pricing produces an exclusion reason rather than a definitive
  ranked total.
- The engine rounds a completed USD estimate once to six decimal places.

## Audit snapshot note

The audit is a historical snapshot. Its closing limitations section describes
the model schema as it existed during the audit. The current repository schema
and engine now include context tiers, cache-write TTL arrays, Batch cached
input, time schedules, and pricing modifiers. Do not use that historical
section as a description of the current code; see
[ARCHITECTURE.md](./ARCHITECTURE.md) and the current files under `src/types/`
and `src/lib/`.
