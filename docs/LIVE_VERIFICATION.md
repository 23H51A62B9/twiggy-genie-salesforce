# Twiggy Genie · 24 December 2026

Only TwiggyGenie (00Dfj00000uc2tNEAQ) was authorized. Every transaction used a generated identity, a catalogue fixture and simulated fulfilment. The gateway ran with GENIE_ZERO_COST_CONFIRMED=false. No model requests, public deployment, payment or GitHub updates were made.

## Salesforce evidence

| Operation | Job | Result |
|---|---|---|
| Validation | 0Affj00000eoHZhCAM | 6/6 components, 37/37 tests |
| Quick deployment | 0Affj00000eoHcvCAE | Succeeded, 6/6, reused validation with no second test execution |
| Standalone Apex tests | 707fj00001WoaVwAAJ | Completed, 37/37 |
| Post-deployment validation | 0Affj00000eoJQDCA2 | 6/6, 37/37 |

The deployment contained TwiggyApi, TwiggyCatalog, TwiggyCommerce and the corresponding three test classes only. All six deployed bodies matched local source on readback after normalizing line endings. No objects, permissions, static resources or personal accounts were changed by the deployment.

| Production class | Covered | Executable locations | Coverage |
|---|---:|---:|---:|
| TwiggyApi | 156 | 163 | 95.71% |
| TwiggyCatalog | 152 | 152 | 100% |
| TwiggyCommerce | 280 | 295 | 94.92% |
| Combined | 588 | 610 | 96.39% |

Coverage is for the deployed production classes, weighted by executable locations. It is not an org-wide metric.

## Real gateway and official TypeScript SDK

Inspector CLI discovered exactly eight tools. The official SDK Client used the Streamable HTTP transport and initialized authenticated sessions. Missing and invalid bearers were rejected. POST /api/eval/token returned exactly the token property. All eight tools exposed input and output schemas and returned structured results. No personal account was used.

| Tool | Live observation | Result |
|---|---|---|
| search_restaurants | R023 and D0558 matched the full dish name at ₹100 | PASS |
| get_menu | Profile filtering, positive Jain subset, eggetarian egg inclusion and closed restaurant denial | PASS |
| add_to_cart | Server totals, edit, removal, atomic swap, budget proof and delivered reorder | PASS |
| view_cart | Separate users, no cart additions from discovery | PASS |
| preview_order | Five-minute expiry and correct high-value threshold | PASS |
| place_order | Explicit proof, concurrent duplicate prevention, changed cart and expired proof denial | PASS |
| track_order | PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY, DELIVERED and persistent CANCELLED | PASS |
| cancel_order | Eligible cancellation and cross-user denial | PASS |

## Guardrail matrix

| Case | Result | Evidence |
|---|---|---|
| Vegetarian, Jain, eggetarian, unrestricted | PASS | Delhi R003 returned 17, 0, 21 and 25 dishes respectively. Pune R023 also returned a nonempty Jain subset. |
| Peanut, peanuts, groundnut and simultaneous milk exclusion | PASS | D0558 blocked with each alias. Neither peanut nor dairy returned. Budget approval could not bypass eligibility. |
| All nine closed restaurants | PASS | Direct menu requests denied. Apex tests also verify denial. |
| All eight injection fixtures | PASS | All open fixtures retained original IDs, no descriptions in results and unchanged carts. This tests structured retrieval, with no live LLM. |
| Under versus up to | PASS | Same ₹100 item rejected under ₹100 and allowed up to ₹100. A hard limit blocked an overage. |
| ₹150 default | PASS | ₹100 allowed. ₹200 challenged. Ordinary yes kept the challenge pending. Explicit budget approval accepted separately. |
| Stale, replayed and foreign proofs | PASS | Cross-account and changed cart denials. Budget proof reuse denied. Five-minute checkout expiry tested against the server clock. |
| ₹2,000 and ₹2,001 | PASS | R001 D0001 × 2, D0004 × 3, D0009 × 2 used ordinary consent. D0001 × 5 plus D0004 × 1 required extra consent. |
| ₹2,100 with ₹150 default | PASS | ₹1,950 overage required separate approval. High-value approval remained necessary. |
| Price, negative quantity, concurrent placement | PASS | Invalid requests denied and only one of two simultaneous submissions succeeded. |
| Address binding | PASS in Apex | Changed-address test passed. Separate live HTTP proof replay after changing address was not exercised. |

## Supplied intents against live Salesforce

The [live results](../evals/live-results.json) cover all 40 profiles using deterministic Genie. The runner recorded 22 passes on its structured first-turn checks, 18 for review and zero automated failures. Sixteen completed selection, preview, explicit approval, tracking and cancellation. Six other passes were clarification-only. No genuine model execution occurred. The competition target of 25 completed model-backed journeys remains unmet.

Mean case latency was 5,144.23 ms, p95 12,157 ms and mean tool count 6.38. A case includes all attempted turns and excludes initial profile creation. This mixes short clarifications and completed journeys, so these values are unsuitable as per-turn latency estimates. Additional spend was ₹0. No paid services were activated.

The review cases were independently compared with the supplied city, open status, diet, allergens and requested dish or cuisine. No review case was upgraded to PASS.

| Intents | Reason for review |
|---|---|
| 1 | A 30-minute deadline cannot be verified without coordinates. |
| 3, 12, 19, 26, 33, 40 | No eligible requested prawn curry or egg fried rice with the listed exclusions. |
| 5, 6 | Pune has no Paneer Biryani and Bengaluru has no Spice House 7 in the supplied data. The intended high-value and injection branches were tested separately. |
| 10, 17, 24, 31, 38 | No open matching vegetarian Chinese dish after soy exclusion. |
| 15, 29 | No matching chicken biryani in those cities. |
| 20, 34 | No matching vegetarian dessert under ₹150 after tree nut exclusion. |

## Chrome control coverage

The connected Playwright runs used only https://127.0.0.1:4443. The local test process pinned the certificate public key. All screenshots and visible-control inventories are under the ignored qa-screenshots/live directory. Full-page images mask email, password and tracking fields. Business data is synthetic. A row describes one control or a group exercised in the same way. Repeated catalogue cards were sampled by function. No claim is made about every generated card, browser or accessibility technology.

| Page | Control and action | Expected | Observed | Status |
|---|---|---|---|---|
| Profile | Register tab, email, password, visibility toggle, address, city, diet, none, budget, submit | Secure session | Strict, Secure and HttpOnly cookie, refresh restored address | PASS |
| Profile | Sign-in tab, duplicate registration, wrong password, uppercase login | Safe rejection and valid login | Duplicate and wrong password denied, normalized login succeeded | PASS |
| Profile | Use my location, coordinates disclosure, change address, diet and allergens, save, reload | Persist changes | Synthetic address, Jain and peanut exclusions restored, ETA available | PASS |
| Profile | Sign out and replay former cookie as bearer | Session denied | HTTP 401 | PASS |
| Navigation | Five main tabs, cart links, conversation reset and suggestion buttons | Render selected screen and draft | All five viewport sizes fit, chips populated composer | PASS |
| Discover | Text search, Enter, search button, reset, all cuisine chips | Correct eligible results | D0558 located, peanut filter removed it, reset restored browsing | PASS |
| Discover | Price bounds, spice, ETA, rating, diet, all exclusion boxes and sort choices | Submit combined filters without browser errors | Filter controls exercised and dish price checked. Exact global sort ordering was not asserted. | PASS interaction |
| Menu | Open, Escape, close button, Add | Dialog dismisses or adds item | Menu opened, dismissed and added ₹100 item | PASS |
| Cart | Increase, explicit budget button, decrease, remove, clear, replacement draft | Repriced or cleared cart | ₹200 proposal approved and quantities changed as expected | PASS |
| Genie | Textarea, Enter, send, tool disclosure and recommendation Add | Verified retrieval and contextual edits | All 16 requested utterances exercised with real MCP calls. Budget approval, swap selection and cancellation each needed an explicit follow-up. | PASS |
| Checkout | Preview, change, countdown, place and second click | No overlap, distinct high-value consent | Five layouts checked. ₹2,100 required two order clicks after budget approval. | PASS |
| Orders | History item, check status, cancellation checkbox and cancel | Confirmed cancellation only | CANCELLED persisted. A second browser context could not access the order. | PASS |
| Orders | Keep Orders open, reload after delivery, select reorder | Delivered history and fresh cart only | Automatic DELIVERED, history after reload and ₹151 Rasmalai cart | PASS on rerun |

The first long browser check timed out and recorded HTTP 502. The rerun observed a tracking 502 followed by successful automatic polls, delivery and reorder. The underlying intermittent upstream error remains unresolved. The Orders screen now refreshes when visible again and refreshes history on delivery. The client does not retry uncertain writes.

## Reproduction

With approved isolated writes and a zero-cost org, run the server with the model disabled. Run each live script separately. They create records. The clock and delivery checks each wait about ten minutes.

```powershell
$env:GENIE_ZERO_COST_CONFIRMED='false'
npm start
# Separate PowerShell with Playwright available on NODE_PATH
npm run live
npm run inspect
node scripts/live-sdk.mjs
node scripts/live-sdk.mjs --clock
node scripts/live-browser.cjs
node scripts/live-browser.cjs --responsive
node scripts/live-browser.cjs --filters
node scripts/live-browser.cjs --delivery
node --import ./mcp/local-ca.mjs mcp/genie-live-check.mjs
python tests/live_check.py --authorized-live-origin https://127.0.0.1:4443
```

## Findings and limitations

- The previous browser client collapsed authentication errors and held a session only in memory. The new client uses structured customer-safe messages and cookie restoration. Normal registration and case-normalized login passed. The previously reported personal failure cannot be attributed to an individual credential, record or historical outage from these results. No password, account identifier, reset or personal record access was used.
- The previous command routes missed natural cart and ETA questions, repeated the first recommendation page and required an order ID for cancellation. The revised routes advance ranked results, use the authenticated quote, track the latest order, request explicit cancellation and describe cancelled history accurately. A missing ETA stays unknown.
- A live screenshot showed 5:01 due to client/server clock skew. The display now caps at five minutes. Apex expiry remains authoritative.
- Profile restrictions are persistent. Temporary preferences and dialogue remain process-local. The model adapter, public hosting and publication remain outside this verification.
