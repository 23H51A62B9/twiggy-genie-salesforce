# UI plan and acceptance cases

This is the original planning record. Current verification and remaining work are in ../docs/TESTING.md.

- Start disconnected. Catalogue loading → labelled unfiltered test reference, empty city/query/cuisine, or recoverable read error. Try Bengaluru, Chaat Hub 1 and Mysore Masala Dosa. Preserve IDs, show closed status and never render descriptions.
- Profile draft → city, diet, explicit allergies or none and optional budget. Reject conflicting choices. No local identity or safety claims. Save requires server acknowledgement.
- Menu → inspect labels and price. Only verified server eligibility enables adding. Cart empty → lines → server preview or denial. Test unavailable actions without network.
- Preview → inspect server lines, total, ETA and expiry. Test missing data, stale version, expiry, explicit clicks, ₹2000 vs above, extra approval and duplicate submission. Never infer an order from chat or a timeout.
- Genie → suggested prompt, follow-up, busy, safe failure and retry. Preserve turns in memory. Orders → lookup, status, cancellable vs locked and separate cancellation confirmation. No simulated success.
- Manual checks pending at 360 and 1280 px. Check chat first, stacked vs side-by-side panels, tab focus, wrapped filters, full search controls and one bounded result for Chaat Hub 1. Open via Enter, press Escape and verify focus returns to the card. Check reduced motion, live announcements, long text and zoom.

## Local use

Run `node frontend/server.mjs` from the repository root and open http://127.0.0.1:4173/ . Stop with Ctrl+C. Run `node --test frontend/frontend.test.mjs`. No dependencies, credentials or external assets. Use synthetic drafts only.

## Integration TODOs

Order stages are PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY and DELIVERED. Cancellation is available only while PLACED.

Persistent accounts and temporary profiles are separate. Addresses are stored without verification. See ../docs/api.md for safety and confirmation requirements.

Keep genieAvailable false until the backend supplies a trusted conversation service. The internal adapter expects thread and text, plus optional executedTools (ordered allowlisted tool names from authenticated execution records), cart and preview. These are UI needs, not an endpoint declaration. Never parse a model reply for execution records, approval or order data. Change something drops the local preview and returns to the composer. Cart replacement/removal needs backend support.

The offline demo remains disconnected. createSession in client.mjs provides a same-origin adapter for an HTTPS gateway. Registration and login stay disabled until connected. The evaluation endpoint is separate from the UI.

| Operation | Body and response |
| --- | --- |
| /api/signup | Profile plus email, password and address |
| /api/login | Email and password, rotates session |
| /api/eval/token | Temporary profile with city, diet, allergens, optional budget and paired lat/lng |
| /api/profile | {} → verified profile |
| /api/tools/search_restaurants | query → restaurants with dataset id, name, is_open, rating, price_band, cuisine |
| /api/tools/get_menu | restaurantId → eligible dishes with id, name, price, veg_type and allergens |
| /api/tools/add_to_cart and view_cart | restaurantId, dishId, quantity and optional mode or {} respectively → version, items (name, quantity, subtotal), total and etaMinutes |
| /api/tools/preview_order | {} → cart, confirmation_id, expiresAt, safety and requires_high_value_confirmation |
| /api/tools/place_order | confirmation_id plus confirm_high_value=true above Rs 2000 → orderId, status, cart |
| /api/tools/track_order and cancel_order | orderId → same Order. Server checks time and ownership. |
| Genie (unresolved) | Agree on authenticated route, thread continuity, error and timeout behavior. UI expects logical genie({thread?,text}) → {thread,text}. Chat cannot trigger approval. |

Confirm ISO timestamps, error codes and recovery after ambiguous placement (no lookup without ID specified). Server owns filtering, safety, budget, prices, ETA and order transitions. Browser checks and authorized real evaluations remain separate.
