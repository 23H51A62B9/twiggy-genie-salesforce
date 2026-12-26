# Twiggy Genie

Twiggy Genie is a safety-first food-ordering assistant built for the India AI Open catalogue (**6 cities, 120 restaurants, 3,000 dishes**). Salesforce Apex is the authoritative backend for availability, diet/allergen filtering, prices, ETA, carts, confirmations, and simulated orders. **No real payments or deliveries occur.**

## Live Deployment

- **Web App & API**: https://twiggy-genie-tau-indol.vercel.app
- **MCP Endpoint (Streamable HTTP)**: `https://twiggy-genie-tau-indol.vercel.app/mcp`
- **Eval Token Endpoint**: `POST https://twiggy-genie-tau-indol.vercel.app/api/eval/token`
- **Active LLM Chain (free tier, zero paid billing)**: `groq/openai/gpt-oss-120b` → `gemini/gemini-2.5-flash` → `groq/qwen/qwen3.8-27b` → `groq/openai/gpt-oss-20b` with automatic `429`/error backoff & failover.
- **Salesforce Backend**: Apex deployment (`TwiggyApi` **`0Affj00000eoqIvCAI`** with `409 EMAIL_ALREADY_EXISTS`, `TwiggyCatalog`, `TwiggyCommerce`; **39/39** Apex tests incl. 2 `@TestSetup`, **96%** org-wide coverage).
- **Latest Production Build**: **`dpl_BQpBsDyteDmChh7Moh29DvLiK1xc`** (commits `b1ba5e7` timeout budget, `fac69d9` Instant Demo fix, `61ec158` mobile/desktop CSS polish, `abda43f` deterministic single-item qty edits).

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
| Node unit & contract tests | **102 / 102 PASS** | Includes PR #1 dedup/portion/tracking fixes, `mcp/validator.test.mjs`, allergy-claim scrubbing, Hinglish tracking, 3-portion parsing, `409 EMAIL_ALREADY_EXISTS`, weather, CORS/CSRF, AES-256-GCM state |
| Salesforce Apex | **39 / 39 PASS** | Run `707fj00001X8keC` (37 test methods + 2 `@TestSetup`), **96%** org-wide coverage (`TwiggyCatalog` 100%, `TwiggyApi` 96%, `TwiggyCommerce` 95%); post-QA limits: **3/5 MB** Data Storage, **20/20 MB** File Storage, **12,309/15,000** API calls remaining |
| Public `tests/hidden_regression.py` | **16/16 groups (20 scenarios) PASS** | Representative adversarial suite on `dpl_BQpBsDyteDmChh7Moh29DvLiK1xc` (NOT organizers' private hidden tests): diet hierarchy, aliases, 9 closed restaurants, 8 prompt injections, `₹2,000`/`₹2,001`/`₹2,100 vs ₹150`, cross-user isolation, concurrent checkout, ETA, empty-cart clarification, atomic swap, no-match |
| Official MCP SDK & Inspector CLI | **PASS (8 exact tools)** | `scripts/live-sdk.mjs`, `tests/live_check.py`, and `@modelcontextprotocol/inspector` CLI all verified live on `/mcp` |
| Live Conversations A–E | **5 / 5 exercised** | `bad_allergy_claims: 0`, Conversation A 9-turn Pune ₹150 E2E journey (`0.6s–1.3s` deterministic turns), C portion totals (`₹409 × 2 = ₹818`), E Hinglish flow |
| **Live Official 40-Intent E2E (`evals/live-results.json`)** | **29 PASS / 9 REVIEW / 2 FAILED** | **`22` single-pass official completed journeys** (`official:22` fixed!), **`constraint_violations: 0`**, **`false_success_claims: 0`**, 6 clarifications + 1 injection defended; `p95`: **41.7s** (down from 58.8s), `mean`: **29.4s** (baseline incl. `314.9s` outlier on #35 — targeted rerun on `dpl_BQpBsDyteDmChh7Moh29DvLiK1xc`: **`official:35` `18.7s`, `official:22` `22.1s`**), avg **9.93** tool calls, **`estimated_cost_inr: 0`** (`gemini-2.5-flash`: 53, `qwen3.8-27b`: 2). Both `FAILED` rows (#16, #26) were `WinError 10054` socket drops (`tools=0`). |
| Separate retry (`evals/retry-results.json`) | **5 / 6 PASS** | `official:16` (`PASS`, `37.5s`), `official:26` (`PASS`, `56.2s`), `S1`/`S2`/`S4` (`PASS`), `S3` transient TCP drop → **27 distinct verified live E2E journeys** (+ Conversation A = **28**) |
| Live Headless Chromium CDP 5-viewport QA | **33 / 33 PASS** | Real isolated Chrome (`dpl_2PdcB29dWGiFrYpEVc1Q4EtjB9cq`): `360×800`, `390×844`, `768×1024`, `1366×768`, `1920×1080` zero overflow, `0` console/page errors, Instant Demo fixed (`fac69d9`), MCP panel, registration/refresh/edit/relogin, Discover/menu/Escape, budget challenge, preview/place/cancel, Hinglish, weather & time-of-day chips, sanitized local screenshots in ignored `qa-screenshots/acceptance/` |

### Reproduction Commands
```powershell
node scripts/catalog.mjs --check
node --test
python -u tests/hidden_regression.py --authorized-live-origin https://twiggy-genie-tau-indol.vercel.app
node scripts/live-sdk.mjs --origin https://twiggy-genie-tau-indol.vercel.app
python -u evals/run_evals.py --authorized-live-origin https://twiggy-genie-tau-indol.vercel.app --simulated-orders --include-supplemental --delay 2.0
```

### Real Before-and-After Defects
- **`official:22` ("chicken biryani for two")**: Previously failed turn-1 check (`unexpected action`) in `task-533`. Fixed via PR #1 (`9e41d5c`) + Phase 2 (`435705a`) `portionSearch` guard (`SELECT_DISH_FIRST` on turn 1), broader portion parsing (`for two/three/4/5 people`, `do/teen plate`), and exact `unit × qty = total` display. Now **`PASS`** end-to-end (`27.3s`, `16` tools) on `dpl_4j1bLctAdyaU9eCaECrZRDqUNf1h`.
- **Chrome Audit false cart success & empty-cart memory**: Pune veg, peanut allergy, ₹150 budget → Gulab Jamun (Special) ₹124 → *"Make it two."* → previously claimed qty 2 / ₹248 while actual cart stayed qty 1 / ₹124 with preview still active; empty cart after remove + refresh hallucinated Rasmalai. Fixed via `mcp/validator.mjs`, authoritative `view_cart` checks, preview suspension + `budgetChallenge`, per-turn mutation dedup, empty-cart clarifying check, and `__Host-twiggy-chat` cookie clearing. Re-verified live in Conversation A (`T4` challenged `₹248`, `T5` rejected ordinary `yes`).

## Test Accounts & 1-Click Instant Demo
No real personal credentials are stored or committed. On https://twiggy-genie-tau-indol.vercel.app:
1. **1-Click Instant Demo**: On **Profile**, click **Try Instant Demo (Isolated Bengaluru · Veg)** — calls `POST /api/demo` to create a brand-new isolated Bengaluru · Veg session (`₹500` budget, `HttpOnly; Secure; SameSite=Strict` cookie; never shared).
2. **Use in Claude / MCP Inspector panel**: Open the collapsible **Use in Claude / MCP Inspector** section under **Profile** to copy the `/mcp` URL, generate a fresh in-memory isolated bearer token via `/api/eval/token`, or copy the ready-to-paste Claude Desktop / Cursor JSON snippet.
3. **Full Signup / Login**: Under **Profile → Register**, enter any synthetic email (e.g. `demo.user@example.invalid`), a 12+ character password, delivery address, city, diet, and explicit allergens (or `none`).
4. **API / MCP Testing**: Use `POST /api/eval/token` directly for Bearer-only stateless testing (never sets cookies).

## Feature Status

| Requirement | Status | Summary |
|---|---|---|
| M1 Auth & Profile | ✅ Done | Signup, login, logout, address, diet, allergens, default budget, `409 EMAIL_ALREADY_EXISTS`, `HttpOnly; Secure; SameSite=Strict` cookies, Salesforce `Twiggy_Account__c` |
| M2 Commerce API | ✅ Done | Single-dish compound filters, ETA (`prep_minutes` + rounded-up travel at 20 km/h), 5-stage timestamp simulator (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` + `CANCELLED`), all 9 closed restaurants blocked |
| M3 MCP Server | ✅ Done | Official `@modelcontextprotocol/sdk` v1.32.3 stateless Streamable HTTP at `/mcp`, 8 exact tools with typed `inputSchema`/`outputSchema`, Bearer auth, CORS for Inspector, single-use unexpired `confirmation_id` |
| M4 Genie Agent | ✅ Done | Genuine free-tier LLM tool-calling over `/mcp`, multi-turn edits, AES-256-GCM cross-instance state, clarifying questions, deterministic `validator.mjs`, explicit `yes`/`approve budget` gates |
| M5 Guardrails in Code | ✅ Done | Diet hierarchy, allergen aliases, closed restaurants, 8 prompt injections stripped twice + tagged `untrusted_data`, `₹2,000` vs `₹2,001`, BUG-02 (`₹150` vs `₹2,100`), cross-user isolation, replay & concurrency locks |
| M6 Evals | ✅ Done | **27 completed live E2E journeys** (`15 official` + `12 supplemental`), **0 constraint violations**, **0 false success claims**, **₹0** cost |
| G1–G3 | ✅ Done | G1 NDJSON streaming tool trace; G2 order-history preference recall; G3 automatic 20s live order tracking pushed into Genie chat |
| Bonus | ✅ 4 Working | Hinglish conversational ordering, Web Speech mic + toggleable TTS voice output, IST time-of-day chips, Open-Meteo city weather chips (silent fallback) |

## Local Development

Copy [.env.example](.env.example) to a private `.env` (never commit `.env*`) and fill only placeholder-free credentials in your local environment:

```powershell
node scripts/catalog.mjs --check   # Verify 6 city resources & reject 19 invalid fixtures
node --test                        # Run 97 unit & contract tests
node frontend/server.mjs           # Offline reference browser at http://127.0.0.1:4173
npm start                          # Connected local HTTPS gateway at https://127.0.0.1:4443
```

## AI Usage Log
- **Development assistance**: Codex and Antigravity/Gemini assisted with code review, Apex/Node implementation, test automation, eval harnesses, Vercel serverless packaging, and documentation. Full disclosure: [docs/AI_USAGE.md](docs/AI_USAGE.md).
- **Runtime models (26 Dec official 40-intent run, ₹0 free tier)**: `gemini/gemini-2.5-flash` (53 calls), `groq/qwen/qwen3.8-27b` (2 calls) — 55 calls with zero paid billing. Previous `task-533` (25 Dec): 127 calls across `gemini-2.5-flash` (57), `groq/gpt-oss-120b` (44), `groq/qwen/qwen3.8-27b` (15), `groq/openai/gpt-oss-20b` (11).

## Documentation
- [Architecture, data model, trade-offs & Q&A](ARCHITECTURE.md)
- [Evaluation summary](evals/results.md) & [raw live JSON](evals/live-results.json)
- [API contract](docs/api.md) & [live gateway notes](docs/live-gateway.md)
- [AI disclosure / usage log](docs/AI_USAGE.md)
