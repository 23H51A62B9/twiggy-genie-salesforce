# Twiggy Genie integration contract

Historical baseline contract. See ../ARCHITECTURE.md for the current cookie and evaluation response contracts. No deployed endpoint. No paid service, platform credentials or TLS configuration is assumed. The browser should use same-origin HTTPS with JSON POST bodies and no caching. Keep tokens in memory only. Never expose Salesforce transport access to the browser. Render all restaurant and dish strings as plain text.

## Selected Salesforce backend

The bridge targets `orgfarm-d41468ac96-dev-ed.develop.my.salesforce.com` (TwiggyGenie). The read-only Salesforce CLI inventory returned no visible custom objects and no Twiggy-prefixed Apex classes, static resources, permission sets or custom permissions. This does not exhaust standard or inaccessible metadata. The two proposed private objects isolate persistent and temporary accounts and orders without changing existing business records. Review integration licensing, sharing, retention and storage before any persistent deployment.

- `Twiggy_Account__c` stores a unique token digest, expiry, profile, one versioned cart and one pending approval. Keeping cart and approval together permits one row lock. No duplicate restaurant or dish objects are required. Static resources are shared reference data only.
- `Twiggy_Order__c` requires the account lookup, a status and the checkout snapshot in application code. The lookup is mandatory in metadata. Ownership checks include the verified account ID on every order query even though the integration user may see many accounts.
- `TwiggyApi.post` gates the integration permission, verifies the end-user session and rolls back errors. `TwiggyCommerce.priceCart` reloads eligible menu data and recomputes totals. `verify` checks expiry and hashed challenge against the recalculated quote and account. `place` inserts an order and clears the cart and approval in one transaction. `existingOrder` derives the simulated status when read.
- The approved Salesforce transport must supply its own authorization separately. No binding, database outside Salesforce, credential, or TLS material is provided. No browser-supplied price or account ID is authoritative.

The profile budget is inclusive. Exceeding it requires separate approval of a specific cart. Use the preview total for any requested spending limit. The API does not yet persist natural-language constraints, verify addresses, purge expired sessions, limit registration rates or process payments. Temporary accounts cannot retrieve orders after session expiry. Add retention controls and quotas before opening registration. Verify a zero-spend ceiling for storage, API usage, hosting, transport and any optional model before any live work.

## Identity and tools

- POST /api/signup accepts the profile below plus email (case-insensitive unique login), password (12 to 128 characters) and address (1 to 255 nonblank characters). POST /api/login accepts only email and password. Both return {token, expiresAt}. Login replaces the previous hour-long session, invalidates its preview and retains the cart, address and orders. Profile returns address for registered users. Coordinates remain optional and paired. The gateway derives a scrypt key scoped to the normalized email. Apex stores a digest with a random per-account salt. Treat the derived key like a password and keep it inside the authenticated HTTPS binding.
- `POST /api/eval/token` with a direct profile object creates a new isolated account. Required fields are `city`, `diet`, `allergens`. Optional fields are `lat` and `lng` together and `budget` in rupees. No caller-supplied user ID. Returns `{token, expiresAt}` with one hour of access. These are temporary sessions, without recovery or repeat login.
- Example profile: `{"city":"Delhi","diet":"eggetarian","allergens":["egg"]}`. Cities match the dataset. Diet is veg, jain, eggetarian or nonveg. Allergens use peanut, tree_nut, dairy, egg, soy, gluten or shellfish.
- All subsequent requests require the issued bearer in Authorization. `POST /api/profile` with `{}` reads the session profile. Errors use `{error: code}`. On an expired session, stop mutations. Never retry placement blindly.
- Genie calls `POST /api/tools/<name>` with the argument object below. MCP clients use Streamable HTTP at `/mcp` with the same eight tool names and arguments. The bridge sends the session token in X-Twiggy-User-Token to authenticated Salesforce REST at `/services/apexrest/twiggy/v1/` plus the API path after `/api/`. Only a dedicated integration identity with the Twiggy_Integration permission can invoke that route. Apex verifies the token against its stored digest and expiry and locks the account. A present header alone confers no authority.

| Tool | Arguments | Result |
| --- | --- | --- |
| search_restaurants | query and filters optional | {restaurants} |
| get_menu | restaurantId, optional filters | {dishes} |
| add_to_cart | restaurantId, dishId, quantity (0 to 99), optional mode add/set/remove | Cart |
| view_cart | {} | Cart |
| preview_order | {} | {cart,confirmation_id,expiresAt,requires_high_value_confirmation,safety} |
| place_order | confirmation_id, confirm_high_value above Rs 2000 | Order |
| track_order | orderId | Order |
| cancel_order | orderId | Order |

Filters and catalogue fields follow [CATALOG.md](../CATALOG.md). Use camelCase for filter keys. Restaurant and dish records retain dataset names plus fastestEtaMinutes and etaMinutes respectively. No description. Pass only server IDs. An unavailable restaurant must not be presented for ordering.

Cart fields are restaurantId, version, items, total, etaMinutes, safety. Each item has dishId, name, quantity, unitPrice, subtotal. Prices are integer rupees. No delivery fee or tax is specified. ETA is the longest preparation plus one travel estimate. An unknown ETA is null. Order fields are orderId, status, cart, createdAt.

## Server-owned tracking

Show the status returned by Salesforce. Never advance it in the browser. Apex uses the persisted order CreatedDate, server time and the ETA frozen in the order snapshot. Tracking does not rewrite the row. The simulated duration D is the snapshot ETA in minutes with a 10-minute minimum. If ETA is unknown, D is 30 minutes for simulation only. The API still returns null ETA.

| Elapsed minutes, inclusive start and exclusive end | Status |
| --- | --- |
| 0 to 2 | PLACED |
| 2 to 4 | ACCEPTED |
| 4 to D minus 5 | PREPARING |
| D minus 5 to D | OUT_FOR_DELIVERY |
| D and later | DELIVERED |

Cancellation checks the same clock after locking the order. Only PLACED is cancellable. At exactly two minutes the request fails. CANCELLED is a separate persisted terminal outcome and overrides all later tracking. These time boundaries are implementation choices for the simulation, not courier events.

## Spending limits

Use add_to_cart with {"mode":"limit","amount":150,"exclusive":true} for a hard limit under Rs 150. False means up to and including Rs 150. This versioned cart setting persists across turns and checkout. Only an explicit new limit replaces it. The profile budget is never edited. For an atomic replacement send replaceDishId alongside the new dishId, restaurantId and quantity, without mode.

Inspect the result code before treating an edit, preview or placement as successful. BUDGET_LIMIT_EXCEEDED blocks checkout and has no override. BUDGET_APPROVAL_REQUIRED on an edit or preview supplies a five-minute budget_approval_id. Show proposed_total, budget, exclusive and amount_exceeded (whole rupees to reduce). The proposed edit has not been saved. Only after budget-specific consent repeat the same request with that ID. A placement warning requires a new preview. Never log proofs.

Genie accepts “approve budget” immediately after the warning. A plain yes cannot approve a budget exception. After an approved edit, request a fresh preview and explicit checkout approval. Above Rs 2000 ask again. Reductions remain available to bring an existing cart down to a tighter limit. Any change invalidates previous approval.

## Cart edits and checkout

Add increments by default. Set replaces the quantity. Zero or remove deletes the line. Only remove may omit quantity. Remove the final line before switching restaurants. Missing lines fail removal. Every successful edit advances the version and voids the previous confirmation.

Cart and preview include safety with diet_ok, allergens_ok, restaurant_open and high_value_confirmation_required. Apex rejects unsafe dishes. Empty carts have no open restaurant. These checks use the catalogue and cannot establish kitchen cross-contact safety.

1. Display the preview, total and ETA. Keep confirmation_id private. It expires after five minutes and is bound to the user, cart version and recalculated quote. A new preview replaces it.
2. Ask for explicit approval. Above Rs 2000 ask separately again with the total visible. Only after that second approval send confirm_high_value as boolean true. Apex checks the flag. External clients must collect the actual gestures.
3. Call place_order once with confirmation_id and the applicable flag. No other endpoint is needed. Never log proofs or blindly retry a placement.

## Evidence and next checks

Run `node scripts/catalog.mjs --check` and `node --test scripts/catalog-fixtures.test.mjs scripts/contracts.test.mjs mcp/gateway.test.mjs` from the root. These check data, local contract consistency and in-process gateway behavior with synthetic transports. The 40 profiles are input fixtures. No intent has run end to end. See [catalogue evidence](../CATALOG.md) and [MCP dependencies](../mcp/README.md).

The earlier [Day 1 Salesforce check-only review](../salesforce/REVIEW.md) records job `0Affj00000egW1FCAU`, with all 24 components and 24 Apex tests passing. No persistent deployment was performed. Before launch, verify actual integration permissions, concurrent requests and real SDK discovery and calls through an authorized binding. Run at least 25 of the supplied intents through Genie, recording actual responses, sanitized tool calls, denials, confirmations and resulting order state. Do not count routing fixtures as evaluations.
