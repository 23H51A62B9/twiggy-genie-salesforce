# Verification and release record

## Competition readiness pass on 26 December 2026

Supersedes earlier local-only checklists for deployment **`dpl_4j1bLctAdyaU9eCaECrZRDqUNf1h`** (`https://twiggy-genie-tau-indol.vercel.app`, PR #1 merge `9e41d5c` + P0 hardening `435705a`).

| Rubric area | Status | Evidence |
|---|---|---|
| Auth & data model | DONE | `Twiggy_Account__c` / `Twiggy_Order__c`, `409 EMAIL_ALREADY_EXISTS`, `/api/demo` `HttpOnly; Secure; SameSite=Strict`, `/api/eval/token` zero-cookie Bearer only |
| Commerce API | DONE | 39/39 Apex tests (run `707fj00001X8keC`, 96% org-wide coverage), 9 closed restaurants blocked, 5-stage timestamp simulator; **3/5 MB** Data Storage remaining |
| MCP server | DONE | Official `@modelcontextprotocol/sdk` (`scripts/live-sdk.mjs`), `tests/live_check.py`, and `@modelcontextprotocol/inspector` CLI all verified **8 exact tools** on public HTTPS `/mcp` |
| Agent quality | DONE | Conversations A–E verified live (`bad_allergy_claims: 0`), `official:22` fixed, Hinglish tracking & empty-cart clarification `<1s`, `p95: 41.7s` |
| Guardrails | DONE | `tests/hidden_regression.py` **16/16 groups (20 scenarios) PASS** (representative adversarial suite), `0` constraint violations, `0` false success claims |
| Evaluations | DONE | `evals/live-results.json`: **40/40 official** (`29 PASS / 9 REVIEW / 2 FAILED` due to `WinError 10054`, `22` single-pass journeys, `₹0`); `evals/retry-results.json`: `official:16, 26` + `S1, S2, S4` `PASS` (`27` distinct verified E2E journeys) |
| Engineering & docs | DONE | `102/102` Node tests, `catalog.mjs --check` OK, `py_compile` OK, `README.md`, `ARCHITECTURE.md`, `evals/results.md`, `docs/AI_USAGE.md` updated |
| Live headless Chromium CDP 5-viewport QA | DONE | **33/33 PASS** (`0` console/page errors, `360×800`–`1920×1080` zero overflow), fixed Instant Demo click bug (`fac69d9`) + CSS nits (`61ec158`), sanitized screenshots in ignored `qa-screenshots/acceptance/` |
| Latency & deterministic qty QA | DONE | `36s` LLM failover budget (`b1ba5e7`), `15s` read-only SF timeout, deterministic single-item qty edits (`abda43f`); `official:35` `18.7s` (down from `314.9s`), `official:22` `22.1s`, `hidden_regression.py` `16/16 PASS`, `live_check.py` `PASS` on `dpl_BQpBsDyteDmChh7Moh29DvLiK1xc` |
| Review intents audit | DONE | All 9 `REVIEW` intents (`1, 5, 10, 17, 20, 24, 31, 34, 38`) mathematically confirmed against `data/twiggy_genie_v1` as genuine missing-coord/catalogue/soy-allergen gaps |

## Live milestone on 24 December 2026

The [live verification record](LIVE_VERIFICATION.md) supersedes the earlier local-only checklist below. All isolated runs used the approved org and simulated orders.

| Rubric area | Current status | Evidence |
|---|---|---|
| Authentication and data model | DONE for isolated live tests | Signup, case-normalized login, expiry handling for revoked credentials, address and profile edits, isolation and logout. Personal account cause unresolved. |
| Commerce API | DONE for live milestone | Six deployed classes, 37/37 tests, 96.39% weighted production coverage, real clock transitions and reorder |
| MCP | DONE on loopback | Inspector discovery, official client, eight typed tools and concurrent submission checks. Public URL NOT RUN. |
| Agent quality | IN PROGRESS | 16 connected prompts exercised. Genuine model BLOCKED on confirmed free provider capacity. |
| Guardrails | DONE for requested regression | See matrix and qualifications in live verification. |
| Evaluations | IN PROGRESS | [40 connected cases](LIVE_VERIFICATION.md), 16 complete deterministic order journeys, 18 cases for review. No model-backed evaluations. |
| Engineering | IN PROGRESS | 87 Node tests, five live Chrome viewport sizes. Broader accessibility and external hosting checks remain. |
| Public deployment and repository publication | NOT RUN | Explicitly outside this milestone. |
| Bonus | NOT RUN | Outside this milestone. |

## Historical pre-deployment checklist on 24 December 2026

| Area | Status | Evidence and remaining work |
|---|---|---|
| Source and data | DONE | Local checkpoint 8ac8f52. Six cities, 120 restaurants and 3,000 dishes. Four catalogue tests passed. |
| Authentication and data model | IN PROGRESS | Org ID 00Dfj00000uc2tNEAQ, OAuth and one integration permission assignment verified. Cookie, signup, login, refresh, logout, profile edits tested with a synthetic backend. Live mutations NOT RUN. |
| Commerce API | IN PROGRESS | Existing cart, proof and simulator code extended. Apex tests added for address changes, profile lifecycle, history, reorder and boundary prices. Compilation, current coverage, concurrency and live transitions NOT RUN. |
| MCP | IN PROGRESS | Cached Inspector CLI discovered eight tools using synthetic Salesforce. Public interoperability and live tool execution NOT RUN. |
| Agent quality | IN PROGRESS | Five reported failures covered locally. Ordinals, preferences, quantity and replacement tests pass. Genuine provider BLOCKED pending zero-cost verification. Open-ended dialogue and preference ranking incomplete. |
| Guardrails | IN PROGRESS | Local fixtures and SDK denials passed. New Apex tests cover all nine closed restaurants and eight injection fixtures. Execution NOT RUN. |
| Evaluations | BLOCKED | 40 offline first turns, 22 structured checks passed and 18 require review. No live model calls or genuine journeys. Minimum 25 outstanding. |
| Engineering | IN PROGRESS | 84 Node tests passed. Browser smoke at five sizes passed. Exhaustive control, accessibility and live user isolation testing NOT RUN. |
| Release | BLOCKED | No new deployment ID, current Apex coverage, public app, public MCP, hosted incognito check or GitHub push. Explicit approval and zero-spend deployment capacity required. |
| Bonus | NOT RUN | Deferred pending mandatory gates. |

The earlier mobile preview FAILED visual review because a sticky composer covered checkout controls. The corrected layout passed a new overlap assertion and screenshot review. No new external spend was incurred.

## Reproduce locally

From the repository root on Node 24 and Python 3.12 run

```powershell
node scripts/catalog.mjs --check
node --test scripts/catalog-fixtures.test.mjs
node --test
node --import ./mcp/local-ca.mjs mcp/inspect.mjs
python evals/run_evals.py
```

The cached Inspector runs offline. If Python is absent from PATH, use the installed interpreter under the Codex runtime dependencies. The offline evaluation uses a synthetic read-only Salesforce transport and official catalogue. Review evals/results.json and evals/results.md. Missing coordinates prevent deadline confirmation. Missing local dishes, allergy conflicts and untested high-value or injection expectations need review. No Pune Paneer Biryani or restaurant named Spice House 7 exists in the seed files.

For browser reproduction start `node frontend/server.mjs`, `node frontend/live.mjs` and `node scripts/browser-fixture.mjs` in separate terminals. Point NODE_PATH at the installed Playwright module parent and run `node scripts/browser.cjs`. Stop the three listeners after testing. The script uses isolated Chrome contexts, pins the public key of the local certificate and never submits a customer form to the real gateway. Fixture port 4444 is for automation only. Do not share a browser profile across the fixture and connected listener.

## Browser evidence

Tested 360×800, 390×844, 768×1024, 1366×768 and 1920×1080. The ignored qa-screenshots folder contains the visible control inventory, error list and screenshots at 390 and 1366. The table records tested interactions across all sizes. Other inventoried controls remain NOT RUN for interaction.

| Page | Control and action | Expected | Actual | Status |
|---|---|---|---|---|
| Offline Discover | Choose Pune, search Peanut Chikki (Large), press Enter and open first matching card | ₹100 variation | ₹100 variation visible | PASS |
| Menu | Escape | Dismiss dialog | Discover visible | PASS |
| Connected Profile | Switch tabs, toggle password, select none then peanut, select veg and open advanced location | Editable form and exclusive none | Form visible, password type changed, none unchecked | PASS |
| Navigation | Click Genie, Cart and Orders | Views render within viewport | No horizontal overflow | PASS |
| Fixture Profile | Submit signup, refresh, save address, sign out and sign in | Session restored and new address retained | Pune and synthetic updated address verified | PASS |
| Fixture Discover | Submit dish search and Add | One matching variation and cart count 1 | Both verified | PASS |
| Fixture Cart | Increase and approve ₹200 proposal | Cart count 2 | Count 2 | PASS |
| Fixture Genie | Press Enter on Place my order | Preview above composer | No overlap | PASS |
| Fixture Checkout | Click explicit approval | Simulated order placed | PLACED | PASS |
| Fixture Orders | Check cancellation and cancel | Cancelled status | CANCELLED | PASS |
| Multiple | Geolocation, all filter combinations, reorder, every quantity action, keyboard traversal and real concurrent users | Verified individually | Incomplete | NOT RUN |

## Authorized Salesforce and hosting steps

AGENTS.md requires explicit approval before deployment, external changes or publication. Verify storage, API quotas, disabled billing and the exact org before running writes. From salesforce use the following validation command only after approval.

```powershell
sf project deploy start --dry-run --manifest manifest/twiggy.xml --target-org TwiggyGenie --test-level RunSpecifiedTests --tests TwiggyApiTest --tests TwiggyCommerceTest --tests TwiggyCatalogTest --coverage-formatters text-summary
```

Review failures and coverage. A persistent deploy requires separate authorization and the same command without --dry-run. The supplied historical job 0Affj00000elTHHCA2 does not validate this branch. Do not assign integration privileges to other users.

The candidate api/index.mjs entry expects a trusted HTTPS terminator preserving the exact host and original raw request path, an unconsumed Node request stream, Node 24 TypeScript support, bundled frontend assets and TWIGGY_PUBLIC_ORIGIN. Route /, the allowlisted assets, /api/* and /mcp to that entry. Inject credentials server-side only. Validate streaming, disable request logging and caching, and enforce shared abuse limits and retention at ingress. The process-local rate ceiling and dialogue map are insufficient for multi-instance deployment. Vercel packaging and routing have not been verified.

After deployment approval and explicit authorization to create test records, use a private terminal. Never display credentials.

```powershell
npm run live
npm run inspect
python tests/live_check.py --authorized-live-origin https://127.0.0.1:4443
python evals/run_evals.py --authorized-live-origin https://127.0.0.1:4443 --simulated-orders
```

The npm live scripts target loopback. Repeat the Python checks with the authorized public origin and use an isolated browser. Each evaluation creates an account. The journey flag attempts selection, preview, explicit confirmation, status and cancellation when choices exist. Review live-results separately, including tool counts, model-assisted searches and completed journeys. Only verified model-backed flows count toward the model target. Investigate failed cleanup manually using the approved org. Do not treat first-turn passes as completed orders.
