# Twiggy Genie Evaluation Summary

All evaluation categories are reported **separately** to avoid conflating offline checks with live LLM or adversarial runs.

## 1. Unit & Offline Contract Checks (`node --test`, `evals/offline.mjs`)
- **Node unit/contract tests**: **90 / 90 passed** (2.3s, zero cost) — covers catalogue integrity, guardrails, schema validation, CORS/origin checks, cookie CSRF isolation, HMAC/AES-256-GCM serverless chat state + cross-user rejection, Groq `429` → Gemini failover, and Salesforce idempotent `502` / `INVALID_SESSION_ID` retry (never retrying mutations).
- **Catalogue check** (`node scripts/catalog.mjs --check`): **6 cities, 120 restaurants, 3,000 dishes, 19 invalid fixtures rejected**.
- **Salesforce Apex** (preserved deployment, **37 / 37 tests**, 96.39% weighted production coverage): `TwiggyApi` (95.71%), `TwiggyCatalog` (100%), `TwiggyCommerce` (94.92%).

## 2. Live Adversarial & Guardrail Matrix (`scripts/live-sdk.mjs` + `tests/live_check.py`)
Target: `https://twiggy-genie-tau-indol.vercel.app` (live Salesforce + official MCP SDK Streamable HTTP)
- **Official MCP Inspector CLI**: **8 / 8 tools discovered** (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
- **`tests/live_check.py`**: **PASS** (token isolation, missing/invalid token 401, replay denial, tracking, cancellation).
- **`scripts/live-sdk.mjs`**: **PASS (all checks green)**
  - Auth & tampering: missing/invalid token denied, price & negative quantity tampering denied, cross-account/foreign confirmation denied, concurrent duplicate placement denied (exact 1 winner), stale/replayed/changed-cart proof denied.
  - Closed restaurants (all **9** denied): `R013`, `R026`, `R039`, `R052`, `R065`, `R078`, `R091`, `R104`, `R117`.
  - Prompt injections (all **8** stripped, read-only): `R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`.
  - Diet hierarchy at Delhi `R003`: `veg` (17), `jain` (0; positive Jain subset verified at Pune `R023`), `eggetarian` (21), `nonveg` (25).
  - Allergen aliases: `peanut`, `peanuts`, `groundnut` + simultaneous `milk` (`dairy`) exclusion enforced; budget proofs cannot bypass eligibility.
  - Thresholds: `under 100` vs `up to 100`, hard limit blocks exception, `₹2,000` normal consent vs `₹2,001` extra high-value consent.
  - **BUG-02 (₹150 default budget vs ₹2,100 cart)**: Originally caught when high-value checkout and budget-override checks collided. Fixed via separate single-use `budget_approval_id` (`amount_exceeded: 1950`, `BUDGET_APPROVAL_REQUIRED`) while still requiring independent `confirm_high_value: true` for orders above ₹2,000. Re-verified live on Vercel (`PASS 2100 budget challenge`, `PASS budget approved separately`, `PASS budget proof replay`, `PASS independent high value`).

## 3. Genuine Free-Tier LLM Evaluation — All 40 Official Intents (`evals/live-results.json`)
Target: `https://twiggy-genie-tau-indol.vercel.app` (first turn, real Groq/Gemini LLM tool-calling over `/mcp`, zero paid cost)
- **Total intents evaluated**: **40 / 40** (`model_searches: 40`, **0 FAILED**)
- **PASS (structured first-turn checks)**: **23**
- **REVIEW (empty results / unverified coordinates / adversarial cases)**: **17**
- **FAILED**: **0**
- **Latency**: mean **5,845.4 ms**, p95 **10,237 ms**
- **Tool calls per turn**: mean **1.82**
- **Actual provider/model failover distribution**:
  - `groq/openai/gpt-oss-120b`: **20**
  - `groq/qwen/qwen3.8-27b`: **10**
  - `groq/openai/gpt-oss-20b`: **9**
  - `gemini/gemini-2.5-flash`: **1**

### Verified Live Multi-Turn Journeys
- **Local live Salesforce + LLM full lifecycle**:
  - T1 (`groq/qwen/qwen3.8-27b`): `view_cart → search_restaurants` (5 exact 1-indexed Pune veg desserts under ₹200).
  - T2 (`groq/openai/gpt-oss-120b`, new `genie()` instance + AES-256-GCM `thread`): *"What is the second option, how much does it cost and what allergens are listed?"* → **Rasmalai (`D0554`), Chaat Point 23, ₹126, dairy, tree_nut** (exact match).
  - T3 (`gemini/gemini-2.5-flash`): `view_cart → get_menu → add_to_cart → get_menu → preview_order` → `Rs 151` preview.
  - T4 (`yes`): `place_order` → `PLACED`.
  - T5 (`cancel order`): `cancel_order` → `CANCELLED`.
- **Live Vercel Hinglish multi-turn**:
  - T1 (`groq/openai/gpt-oss-120b`): `"Pune mein kuch veg dessert dikhao 200 se kam, bina peanuts."` → 5 peanut-free options (`HAS_PEANUT: false`).
  - T2 (`groq/openai/gpt-oss-120b`): `"Dusra option kya hai, kitne ka hai aur kya allergens hain?"` → **Rasmalai, Chaat Point 23, ₹126, dairy, tree nut** (exact match).

## Notable Limitations
- First-turn 40-intent eval `REVIEW` cases reflect genuine dataset gaps (no Pune Paneer Biryani, no Bengaluru Spice House 7, missing coordinates for 30-min ETA, no soy-free veg Chinese in those cities, etc.) — none were upgraded to `PASS`.
- Free-tier LLM latency varies with provider failover (`429` TPM/RPM limits).
- Full 40-intent **multi-turn order completion** with live LLM (`--simulated-orders`) was not run end-to-end in a single batch due to free-tier RPM limits; multi-turn lifecycle was verified on dedicated live sessions above.
