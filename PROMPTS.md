# AI prompts

## Current state

AI intake is **not implemented** in this repository. There is no LLM provider
dependency, provider API integration, prompt template, or AI-generated
workload extraction. Users enter workload values manually in the comparison
form.

The cost engine is deterministic TypeScript and does not use an LLM for
mathematical calculations.

## Prompt inventory

There are no production AI prompts to document. No prompt has been invented
for this file.

## If AI intake is added later

Treat any prompt as a proposed future artifact until an actual implementation
exists. A future intake should return a draft matching a versioned Zod schema,
show extracted values and uncertainty to the user, allow manual correction,
and pass only validated values to the deterministic calculator. Never use the
LLM output directly as a cost total.
