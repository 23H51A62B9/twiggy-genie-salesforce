# Twiggy Genie

Twiggy Genie is a safety-first food-ordering assistant built for the India AI Open catalogue (**6 cities, 120 restaurants, 3,000 dishes**). Salesforce Apex is the authoritative backend for availability, diet/allergen filtering, prices, ETA, carts, confirmations, and simulated orders. **No real payments or deliveries occur.**

## Live Deployment

- **Web App & API**: https://twiggy-genie-tau-indol.vercel.app
- **MCP Endpoint (Streamable HTTP)**: `https://twiggy-genie-tau-indol.vercel.app/mcp`
- **Eval Token Endpoint**: `POST https://twiggy-genie-tau-indol.vercel.app/api/eval/token`
- **Active LLM Chain (free tier, zero paid billing)**: `groq/openai/gpt-oss-120b` → `gemini/gemini-2.5-flash` → `groq/qwen/qwen3.8-27b` → `groq/openai/gpt-oss-20b` with automatic `429`/error backoff & failover.
- **Salesforce Backend**: Preserved Apex deployment (`TwiggyApi`, `TwiggyCatalog`, `TwiggyCommerce`, **37/37 tests**, **96.39%** coverage).

## Quick MCP / Eval Token Example (`curl`)

> Never commit, print, or share issued tokens. Each call creates an isolated 1-hour session for synthetic evaluation.

```bash
# 1. Request a fresh isolated evaluation bearer token (synthetic profile)
curl -sS -X POST https://twiggy-genie-tau-indol.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"city":"Pune","diet":"veg","allergens":["peanut"],"budget":500}'

# 2. Discover the 8 MCP tools over stateless Streamable HTTP
curl -sS -X POST https://twiggy-genie-tau-indol.vercel.app/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "Authorization: Bearer <TOKEN_FROM_STEP_1>" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'

# 3. Inspect via official MCP Inspector CLI (with header supplied securely)
npx @modelcontextprotocol/inspector@latest --cli https://twiggy-genie-tau-indol.vercel.app/mcp --transport http --method tools/list
```

## Shared 8-Tool MCP Interface

Both Genie and external MCP clients execute the exact same 8 authenticated tools via `@modelcontextprotocol/sdk`:

| Tool | Input Schema | Purpose |
|---|---|---|
| `search_restaurants` | `{query?, filters?}` | Find open restaurants with eligible dishes matching all constraints on one dish. |
| `get_menu` | `{restaurantId, filters?}` | Fetch profile-safe dishes, server prices, spice levels, and listed allergens. |
| `add_to_cart` | `{restaurantId, dishId, quantity, mode?, replaceDishId?, budget_approval_id?}` or `{mode:"clear", version}` / `{mode:"limit", amount, exclusive}` / `{mode:"reorder", orderId}` | Add, set, remove, atomic swap, clear, reorder, or set spending limit. |
| `view_cart` | `{}` | Read the current user's server-repriced cart, version, and ETA. |
| `preview_order` | `{budget_approval_id?}` | Generate a 5-minute single-use `confirmation_id` bound to account, profile, and cart version. |
| `place_order` | `{confirmation_id, confirm_high_value?}` | Atomically place order; orders **> ₹2,000** require a second explicit approval (`confirm_high_value: true`). |
| `track_order` | `{orderId}` | Derive simulated status (`PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED` / `CANCELLED`). |
| `cancel_order` | `{orderId}` | Cancel current user's order only during `PLACED` (first 2 minutes). |

> `place_order`, `cancel_order`, `mode:"limit"`, and `budget_approval_id` are **blocked** from direct LLM execution and require explicit user confirmation turns.

## Bonus Features
- **Hinglish conversational ordering**: Understands requests like *"Pune mein kuch veg dessert dikhao 200 se kam, bina peanuts"* and contextual follow-ups (*"Dusra option kya hai, kitne ka hai aur kya allergens hain?"*), plus explicit `haan` / `nahi` confirmation/dismissal while keeping all safety rules strict.
- **Browser Voice ordering**: Web Speech API mic input (`en-IN`) populates the message box (**never** auto-places orders) + toggleable TTS voice replies (`speechSynthesis`, default OFF).
- **Time-of-day suggestions**: Dynamic IST morning / lunch / evening snacks / dinner suggestion chips grounded in real available dishes from Salesforce.

## Evaluation Results (Separated Honestly)

See full breakdown in [evals/results.md](evals/results.md) and [evals/results.json](evals/results.json).

| Suite | Result | Details |
|---|---|---|
| Node unit & contract tests | **90 / 90 PASS** | Guardrails, schema, CORS/CSRF, AES-256-GCM state, Groq→Gemini failover, Salesforce 502/OAuth retry |
| Salesforce Apex | **37 / 37 PASS** | 96.39% weighted coverage across `TwiggyApi`, `TwiggyCatalog`, `TwiggyCommerce` |
| Live MCP Inspector CLI | **8 / 8 tools** | Verified on `https://twiggy-genie-tau-indol.vercel.app/mcp` |
| Live Adversarial SDK (`scripts/live-sdk.mjs`) | **PASS** | 9 closed restaurants, 8 prompt injections, diet hierarchy, allergen aliases, BUG-02 (₹150 vs ₹2,100), ₹2,000 vs ₹2,001, replay, concurrency |
| Genuine LLM Evals (40 official intents, live Vercel) | **23 PASS / 17 REVIEW / 0 FAIL** | **40/40 model-backed** (`groq/gpt-oss-120b`: 20, `groq/qwen3.8-27b`: 10, `groq/gpt-oss-20b`: 9, `gemini-2.5-flash`: 1); mean 5.8s, p95 10.2s |

## Test Accounts
No real personal credentials are stored or committed. To test manually in Incognito on https://twiggy-genie-tau-indol.vercel.app:
1. Open **Profile → Register**.
2. Enter any synthetic email (e.g. `demo.user@example.invalid`), a 12+ character password, a delivery address, city (e.g. `Pune`), diet (`veg`), and explicit allergens (or `none`).
3. Alternatively, use `POST /api/eval/token` for stateless API/MCP testing.

## Local Development

```powershell
node scripts/catalog.mjs --check   # Verify 6 city resources & reject 19 invalid fixtures
node --test                        # Run 90 unit & contract tests
node frontend/server.mjs           # Offline reference browser at http://127.0.0.1:4173
npm start                          # Connected local HTTPS gateway at https://127.0.0.1:4443
```

## Documentation & AI Usage Log
- [Architecture, data model, trade-offs & Q&A](ARCHITECTURE.md)
- [Evaluation summary](evals/results.md) & [raw 40-intent live JSON](evals/live-results.json)
- [API contract](docs/api.md) & [live gateway notes](docs/live-gateway.md)
- [AI disclosure / usage log](docs/AI_USAGE.md)
