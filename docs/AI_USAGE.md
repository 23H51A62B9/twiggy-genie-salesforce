# AI assistance and runtime disclosure

AI coding assistants (Codex and Antigravity/Gemini) assisted with architecture review, Apex & Node implementation, test automation, evaluation tooling, Vercel deployment, and documentation. All code, Apex metadata, and evaluation outputs were reviewed and verified against live tests before submission.

## Runtime Free-Tier LLM Disclosure
- The live gateway (`mcp/genie.mjs`) calls free-tier OpenAI-compatible tool-calling endpoints gated by `GENIE_ZERO_COST_CONFIRMED=true` with zero paid billing:
  - Chain: `groq/openai/gpt-oss-120b` → `gemini/gemini-2.5-flash` → `groq/qwen/qwen3.8-27b` → `groq/openai/gpt-oss-20b` with automatic `429`/transient backoff & failover.
- Providers receive sanitized chat text, compact state snapshot (`profile`, `cart`, `lastChoices`, `mealPeriod`, optional `weather`, `recentTurns`), and compacted `untrusted_data` tool results (with catalogue `description` fields stripped). Never send credentials, confirmation proofs, or real personal data.
- Checkout confirmation (`place_order`), cancellation (`cancel_order`), spending limits (`mode:"limit"`), and budget exceptions (`budget_approval_id`) are **blocked from LLM tool execution** and enforced deterministically in Apex code.
- Latest verified live official 40-intent evaluation (`dpl_4j1bLctAdyaU9eCaECrZRDqUNf1h`, 2026-12-26, `evals/live-results.json`): **55** model calls (`gemini/gemini-2.5-flash`: 53, `groq/qwen/qwen3.8-27b`: 2), **22** single-pass official completed journeys (**27** distinct verified live journeys incl. `evals/retry-results.json`), **0** constraint violations, **0** false success claims, **₹0** cost.
- Previous combined baseline (`task-533`, 2026-12-25): **127** model calls (`gemini-2.5-flash`: 57, `groq/openai/gpt-oss-120b`: 44, `groq/qwen/qwen3.8-27b`: 15, `groq/openai/gpt-oss-20b`: 11), **27** completed journeys, **0** constraint violations, **0** false success claims, **₹0** cost.