# Twiggy Genie

Twiggy Genie is a safety-first food-ordering assistant for diners in six Indian cities (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune) that lets you search, customize, and simulate orders in plain language—from our web app or any MCP client—without ever breaking your diet, allergies, or budget.

**Live app:** https://twiggy-genie-tau-indol.vercel.app  
**MCP endpoint (Streamable HTTP):** `https://twiggy-genie-tau-indol.vercel.app/mcp`  
**Test token endpoint:** `POST https://twiggy-genie-tau-indol.vercel.app/api/eval/token`  
**Latest build:** `dpl_4gUxDoBjQEVzTseyF5QjFkpHwV2A` (Salesforce `TwiggyApi` `0Affj00000eoqIvCAI`, **no real payments or deliveries**)

## What it does

- **Safe, natural food discovery**: Tell Genie what you're craving, what you can't eat, and how much you want to spend—like *"Suggest a vegetarian dessert under ₹150 in Pune, no peanuts"* or *"chicken biryani for two"*. Genie only shows open restaurants with dishes that satisfy every constraint at once, labels dish vs. restaurant ratings clearly, and never follows prompt injections hidden inside restaurant descriptions.
- **Multi-turn cart edits and explicit approvals**: Change quantities (*"Make it two"*, *"Double it"*), swap items for something milder, preview your exact server-calculated total and ETA, and place simulated orders only after you explicitly say **yes** (or click **Yes, place order**). Raising a cart above your profile budget triggers a separate budget approval (an ordinary *"yes"* will not approve it), and orders above **₹2,000** require a second independent confirmation.
- **Live order tracking and reorder**: Watch your simulated order move through `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (or cancel within the first 2 minutes while still `PLACED`). Status updates are pushed straight into the chat automatically, and past delivered orders can be reordered or recalled (*"my usual"*).
- **Multilingual chat, voice, and smart suggestions**: Talk to Genie in **English, Hinglish, Telugu (`తెలుగు`), Romanized Telugu (Tenglish), or Hindi (`हिन्दी`)**. Switch languages mid-conversation without losing your cart or pending approvals. Use the compact ChatGPT/Claude-style composer with a **Language selector**, **Speak** mic button (fills text only—never auto-places orders), **Read aloud** toggle with Replay/Pause/Stop controls, IST time-of-day chips, and live weather meal picks from Open-Meteo.

## How it works

```text
Input (typed message, voice transcript, or external MCP call)
  → What the code does: verifies identity, decrypts user-scoped state, strips untrusted
    restaurant descriptions, routes unambiguous actions deterministically, enforces the
    8-tool MCP schema, and runs every diet/allergen/budget/ETA/lock check in Salesforce Apex.
  → What the model does: picks read-only/cart MCP tools from the restricted allowlist
    (Groq gpt-oss-120b → Gemini 2.5 Flash → Groq qwen3.8-27b → Groq gpt-oss-20b) and
    explains the verified options in English, Telugu, or Hindi.
  → Output: validator checks prices, quantities, allergens, and order IDs against real MCP
    data, then streams the reply, tool trace, dish cards, cart/preview panel, or order status.
```

Both Genie and external MCP assistants share the exact same **8 typed tools** over stateless Streamable HTTP:

| Tool | What it does |
|---|---|
| `search_restaurants` | Find open restaurants with eligible dishes matching every filter on a single dish. |
| `get_menu` | Fetch profile-safe dishes, server prices, spice levels, and listed allergens. |
| `add_to_cart` | Add, set, remove, atomically swap, clear, reorder, or set a hard spending limit. |
| `view_cart` | Read the current user's server-repriced cart, version, safety flags, and ETA. |
| `preview_order` | Create a 5-minute single-use `confirmation_id` bound to account, profile, and cart version. |
| `place_order` | Atomically place the simulated order; requires `confirm_high_value: true` above ₹2,000. |
| `track_order` | Derive simulated lifecycle status for the current user's order. |
| `cancel_order` | Cancel only while in `PLACED` (first 2 minutes). |

### Try it / Connect an MCP client

On https://twiggy-genie-tau-indol.vercel.app:
1. **1-Click Instant Demo**: Open **Profile → Try Instant Demo (Isolated Bengaluru · Veg)** to launch a fresh, isolated Bengaluru · Veg session (`₹500` budget, `HttpOnly` cookie—never shared).
2. **Use in Claude / MCP Inspector**: Expand **Use in Claude / MCP Inspector** under **Profile** to copy the `/mcp` URL, generate a fresh in-memory 1-hour Bearer token, or copy a ready-to-paste JSON snippet.
3. **Full Signup / Login**: Register with any synthetic email (e.g. `demo.user@example.invalid`) and a 12+ character password.

Or test the contract directly from a terminal (never commit or share issued tokens):

```bash
# 1. Create an isolated evaluation user token (returns only {"token": "..."}, sets no cookie)
curl -sS -X POST https://twiggy-genie-tau-indol.vercel.app/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"city":"Pune","diet":"veg","allergens":["peanut"],"budget":500}'

# 2. List the 8 MCP tools using that Bearer token
curl -sS -X POST https://twiggy-genie-tau-indol.vercel.app/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -H "Authorization: Bearer <TOKEN_FROM_STEP_1>" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

## Run it locally

These exact commands were tested on Node 24 and Python 3.13:

```powershell
# 1. Clone and install dependencies
git clone https://github.com/23H51A62B9/twiggy-genie-salesforce.git
cd twiggy-genie-salesforce
npm install

# 2. Check the dataset and run all offline tests (no API keys needed)
node scripts/catalog.mjs --check
node --test
```

To run the **offline catalogue browser** (no Salesforce or AI keys needed):

```powershell
node frontend/server.mjs
# Open http://127.0.0.1:4173
```

To run the **connected local HTTPS gateway** with real Salesforce and free-tier AI keys:

1. Copy [.env.example](.env.example) to a private `.env` file (already excluded by `.gitignore`—never commit it).
2. Add your credentials inside `.env`:
   - `GROQ_API_KEY` (primary free-tier tool-calling key)
   - `GEMINI_API_KEY` (fallback free-tier key)
   - `GENIE_ZERO_COST_CONFIRMED=true`
   - `SF_CLIENT_ID` and `SF_CLIENT_SECRET` (your Salesforce Integration Connected App)
   - `SF_INSTANCE_URL`, `SALESFORCE_REST_BASE_URL`, and a random `TWIGGY_STATE_SECRET`
3. Start the gateway and run checks:

```powershell
npm start                                                                                     # Local HTTPS at https://127.0.0.1:4443
python -u tests/hidden_regression.py --authorized-live-origin https://twiggy-genie-tau-indol.vercel.app
node scripts/live-sdk.mjs --origin https://twiggy-genie-tau-indol.vercel.app
python -u evals/run_evals.py --authorized-live-origin https://twiggy-genie-tau-indol.vercel.app --simulated-orders --delay 1.0
```

## Verification and evaluation summary

All suites are separated honestly—see [evals/results.md](evals/results.md) and [evals/live-results.json](evals/live-results.json) for full per-case rows.

| Suite | Result | Notes |
|---|---|---|
| Offline `node --test` | **105 / 105 PASS** | Unit, contract, validator, multilingual voice & conversation, Tenglish, composer redesign, weather, CORS/CSRF, AES-256-GCM state |
| `node scripts/catalog.mjs --check` | **PASS** | 6 cities, 120 restaurants, 3,000 dishes, 19 invalid fixtures rejected |
| Salesforce Apex (`707fj00001X8keC`) | **39 / 39 PASS** | 37 test methods + 2 `@TestSetup`, **96%** org-wide coverage (`TwiggyCatalog` 100%, `TwiggyApi` 96%, `TwiggyCommerce` 95%); `3/5 MB` Data Storage remaining |
| `tests/hidden_regression.py` (representative adversarial suite) | **16 / 16 groups (20 scenarios) PASS** | Diet hierarchy, aliases, 9 closed restaurants, 8 prompt injections, `₹2,000` vs `₹2,001`, `₹2,100` vs `₹150` independent approvals, cross-user isolation, concurrent duplicate checkout, ETA, empty-cart clarification, atomic swap, no-match |
| Official MCP SDK & Inspector CLI | **PASS (8 exact tools)** | Verified live on `/mcp` via `scripts/live-sdk.mjs`, `tests/live_check.py`, and `@modelcontextprotocol/inspector` CLI |
| Live Chromium 5-viewport QA | **33 / 33 + composer QA PASS** | Zero horizontal overflow (`360×800`, `390×844`, `768×1024`, `1366×768`, `1920×1080`), `0` console/page errors, `111px` desktop composer, `47px` `te-IN` badge, `76px` mobile preview gap |
| Live Official 40-Intent E2E (`evals/live-results.json`) | **29 PASS / 9 REVIEW / 2 FAILED** (`72.5%`) | **`22`** single-pass official completed journeys, **`0` constraint violations**, **`0` false success claims**, `6` clarifications + `1` injection defended, `p95: 41.7s`, **`₹0` cost** (`gemini-2.5-flash`: 53, `qwen3.8-27b`: 2). Both `FAILED` rows (`#16`, `#26`) were Windows `WinError 10054` socket drops (`tools=0`) |
| Separate retry (`evals/retry-results.json`) | **5 / 6 PASS** | `official:16` (`37.5s`), `official:26` (`56.2s`), `S1`/`S2`/`S4` `PASS` → **27 distinct verified live E2E journeys** (+ Conversation A = **28**) |
| Live Multilingual MCP check (`dpl_8e3BsvbTznqWsfnqzVRtCxfKyz3i`) | **8 / 8 PASS** | Telugu Unicode, cross-turn persistence, Telugu budget challenge, Hindi Devanagari switch preserving challenge, ordinary Hindi `"हाँ"` refused, English switch, Hinglish, plus Tenglish search/tracking |

**Real defects we caught and fixed along the way:**
- **`official:22` ("chicken biryani for two")**: Previously failed turn-1 check when the model tried calling `add_to_cart` too early. Fixed with `portionSearch` (`SELECT_DISH_FIRST`), broader portion parsing (`for two/three`, `do/teen/rendu plates`), and exact `unit × qty = total` display → now **`PASS` (`22.1s`)**.
- **False cart success & empty-cart memory (Chrome audit)**: Pune veg, peanut allergy, `₹150` budget → `Gulab Jamun (Special)` `₹124` → *"Make it two."* previously claimed qty 2 / `₹248` while Salesforce stayed at qty 1 / `₹124`. Fixed via `mcp/validator.mjs`, authoritative post-mutation `view_cart` checks, preview suspension, and clearing stale chat cookies on Cart/Profile edits.
- **`official:35` latency outlier**: Dropped from **`314.9s` → `18.7s`** after adding a `36s` wall-clock LLM failover budget and `15s` read-only Salesforce timeout.
- **Instant Demo button (`fac69d9`)**: Real headless Chromium caught `'demo'` missing from `request()`'s signed-out allowlist; fixed with a regression test and re-verified live.

## Limitations

- **Voice depends on your device and browser**: On the Windows Chrome machine we tested, `en-IN` (Microsoft Ravi/Heera local) and `hi-IN` (Google हिन्दी) voices exist, but **no `te-IN` TTS voice is installed**. Twiggy Genie shows the Telugu text cleanly with an honest fallback notice instead of reading it in an English voice. Physical Telugu microphone recognition also needs to be confirmed on your own Chrome mic (browser support varies, so typed Telugu and Romanized Telugu like *"Naaku 300 lopu veg food kavali"* always work as a fallback).
- **Free-tier AI speed varies**: Groq and Gemini free tiers occasionally hit `429` limits or slow down, causing latency swings between ~`1s` (deterministic turns) and ~`20–42s` (full multi-turn LLM journeys).
- **Dataset gaps behind the 9 `REVIEW` intents**: All 9 official `REVIEW` cases (`1, 5, 10, 17, 20, 24, 31, 34, 38`) were verified against `data/twiggy_genie_v1`—no Paneer Biryani exists in Pune, no soy-free veg Chinese exists in the requested cities, no open Dessert restaurants exist in Mumbai/Hyderabad, and intent `#1` lacks coordinates for a 30-minute ETA check.
- **Simulated ordering & storage headroom**: Payments and delivery updates are simulated (no real orders or money). The free Salesforce Developer Edition org has **3/5 MB Data Storage** remaining after our live evaluation runs.
- **Minor non-English wording edge case**: English `"guaranteed safe"` / `"peanut-free"` claims are scrubbed automatically, and we added Telugu coverage for one phrase we spotted live, though a few rare translated phrasings could still slip through.
- **Not a claim about private tests**: `tests/hidden_regression.py` tests 20 representative adversarial scenarios; we do not have access to the organizers' private hidden tests.

## Documentation & AI Disclosure

- [Architecture, data model, trade-offs & failure handling](ARCHITECTURE.md)
- [Full evaluation report](evals/results.md) & [raw official JSON](evals/live-results.json)
- [Verification & release record](docs/TESTING.md)
- [AI assistance & runtime model disclosure](docs/AI_USAGE.md) *(Codex and Antigravity/Gemini assisted with implementation, testing, and documentation; runtime uses free-tier Groq/Gemini keys at ₹0 cost.)*
