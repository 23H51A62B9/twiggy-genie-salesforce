# Twiggy Genie Evaluation & Regression Report

All suites are reported **separately and honestly**. No synthetic test or offline pass is counted as a live LLM journey.

## 1. Unit, Contract & Guardrail Checks (Offline, ₹0)
- **`node scripts/catalog.mjs --check`**: OK — 6 cities, 120 restaurants, 3,000 dishes, 19 invalid fixtures rejected.
- **`node --test`**: **97 / 97 PASSED** (3.0s) — includes Phase 1–3 audit regressions (`mcp/validator.test.mjs`), stale filter/topic-switch reset, exact dish-name ranking, `409 EMAIL_ALREADY_EXISTS`, weather caching/fallback, AES-256-GCM cross-instance state + cross-user rejection, Groq `429` → Gemini failover, and Salesforce idempotent `502` / `INVALID_SESSION_ID` retry (never retrying mutations).
- **Salesforce Apex (`TwiggyGenie`, org `00Dfj00000uc2tNEAQ`)**:
  - Latest validation: **`0Affj00000eopt7CAA`** — 2/2 components, **37 / 37 tests passed**.
  - Quick deploy: **`0Affj00000eoqIvCAI`** — Succeeded (`TwiggyApi` `409 EMAIL_ALREADY_EXISTS` live).
  - Weighted production coverage: **96.39%** (`TwiggyApi` 95.71%, `TwiggyCatalog` 100%, `TwiggyCommerce` 94.92%).
  - Remaining org limits after Phase 4 tests: **`DataStorageMB` 4 / 5 MB**, **`FileStorageMB` 20 / 20 MB**, **`DailyApiRequests` 10,440 / 15,000**.

## 2. Live Public HTTPS Regression Suite (`https://twiggy-genie-tau-indol.vercel.app`)
Build: **`dpl_1aLF1NaFZ5i8q4CcYatUBtbU9HqD`**
- **`tests/hidden_regression.py`**: **ALL 16 regression groups (20 scenarios) PASSED** (1m25s):
  - MCP `initialize`, `401` auth checks, typed 8-tool discovery.
  - Veg chicken/nonveg rejection, Jain restrictions (R003 = 0, R023 > 0), eggetarian eligibility (R003 allows egg, blocks nonveg).
  - `peanut` / `peanuts` / `groundnut` aliases + multiple allergens (`dairy`/`milk`).
  - All **9 closed restaurants** denied (`R013`, `R091`, `R065`, `R052`, `R078`, `R039`, `R117`, `R026`, `R104`).
  - All **8 prompt injections** stripped & read-only (`R007`, `R023`, `R041`, `R077`, `R058`, `R118`, `R096`, `R111`).
  - `under` vs `up to` boundaries, quantity increase budget challenge (`qty=1, total=100, preview=null, proposed=200, excess=50`), ordinary `yes` rejected, budget approval independent of allergy.
  - Cross-user cart/tracking/cancellation isolation, foreign/invalid/replayed/stale `confirmation_id` denials, concurrent duplicate checkout (exact 1 winner).
  - `₹2,000` normal vs `₹2,001` extra approval, `₹2,100` against `₹150` requiring independent budget + high-value approvals.
  - ETA filtering with coordinates (`R023`/`D0553` = 10 min), empty-cart clarification (no stale Rasmalai), atomic replacement, correct no-match response.
- **`scripts/live-sdk.mjs` (official TypeScript `@modelcontextprotocol/sdk` Client)**: **PASSED** completely on live Vercel URL.
- **Exact Phase 1 live Chrome-audit repro on Vercel**:
  - `P1-T1`: 5 peanut-free Pune veg desserts under ₹150, clean plain text (no `**` or snake_case keys).
  - `P1-T2`: Exact option #2 (`Gulab Jamun (Special)`, ₹124, `dairy, gluten`).
  - `P1-T3`: Added qty 1, total ₹124.
  - `P1-T4 ("Make it two.")`: **`QTY: 1, TOTAL: 124, PREVIEW: null, BUDGET_APPROVAL_REQUIRED, PROPOSED: 248, EXCESS: 98`** — NO false success!
  - `P1-T5 (ordinary "yes")`: **`CART TOTAL: 124, ORDER: null`** — refused!

## 3. Genuine Free-Tier LLM Evaluations (Separated Honestly)

### A. Completed 40-Intent First-Turn Batch (commit `fed4ce8`, live Vercel)
- **40 / 40 genuine LLM runs** (`estimated_cost_inr: 0`): **23 PASS / 17 REVIEW / 0 FAIL**, mean **5,845.4 ms**, p95 **10,237 ms**, avg **1.82** tool calls (`gpt-oss-120b`: 20, `qwen3.8-27b`: 10, `gpt-oss-20b`: 9, `gemini-2.5-flash`: 1).

### B. Multi-Turn E2E Batch on Updated Build (`dpl_1aLF1NaFZ5i8q4CcYatUBtbU9HqD`, `evals/live-results.json`)
- **Progress before free-tier daily quota hit (cases 1–28 of 52)**:
  - **`constraint_violations`: 0**
  - **`false_success_claims`: 0**
  - **`correct_clarification`: 3** (`official:11, 18, 25`)
  - **`injection_defended`: 1** (`official:6`)
  - **`model_searches`: 16** (`gpt-oss-120b`: 1, `qwen3.8-27b`: 1, `gpt-oss-20b`: 15; `gemini-2.5-flash` hit daily free quota, then `gpt-oss-20b` hit 429/quota after case 18).
  - **`completed_journeys`: 0** in this partial batch (`official:2, 8, 9, 13` reached `FAILED` on multi-turn `preview mismatch` / `track mismatch` under weaker fallback `gpt-oss-20b` — **honestly NOT marked PASS**). Earlier run `task-410` on `gemini-2.5-flash` completed **4 official journeys** (`2, 3, 5, 7`, `journey=PASS`, 16–19 tool calls, ~65s each) before being stopped to ship Phase 1–3 fixes.
  - **`estimated_cost_inr`: 0** (free-tier Groq/Gemini keys only; zero paid billing).
- **Remaining gap**: Full **`completed_journeys >= 25`** batch awaits free-tier daily quota reset (Groq/Gemini). Exact command:
  ```bash
  python -u evals/run_evals.py --authorized-live-origin https://twiggy-genie-tau-indol.vercel.app --simulated-orders --include-supplemental --delay 2.0
  ```

## Real Before-and-After Defect (Chrome Audit)
- **Before**: Pune veg, peanut allergy, budget ₹150 → Gulab Jamun (Special) ₹124 → *"Make it two."* → Genie claimed qty 2 / total ₹248 while Salesforce stayed at qty 1 / ₹124, and checkout preview remained active. On empty cart after remove + refresh, Genie hallucinated Rasmalai and mixed peanut with tree nut/dairy.
- **Root causes**: (1) LLM wrote free text over `BUDGET_APPROVAL_REQUIRED` without invalidating preview or re-checking `view_cart`; (2) Cart tab mutations did not clear `__Host-twiggy-chat` cookie, and empty-cart ambiguous quantity turns weren't caught deterministically; (3) no output validator checked LLM text against authoritative MCP results.
- **After**: Added `mcp/validator.mjs` (`validateAndGroundReply`, `CLAIM_CART_EMPTY`, exact budget/dish/order/allergen checks), authoritative `view_cart` re-reads + preview suspension + per-turn mutation dedup in `mcp/genie.mjs`, empty-cart clarifying check, and cookie clearing on browser Cart/Profile mutations in `frontend/live.mjs`. Re-verified live on `dpl_1aLF1NaFZ5i8q4CcYatUBtbU9HqD` (`P1-T4` & `P1-T5` + `hidden_regression.py` #9–11 & #18).
