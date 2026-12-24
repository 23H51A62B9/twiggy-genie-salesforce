# Twiggy gateway contract

This describes the internal handler. The public-facing HTTPS wrapper sets a browser cookie and returns only the token property for evaluation issuance. See ../ARCHITECTURE.md.

Local integration source only. No external requests, credentials or deployment are needed for the tests. From the repository root on Node 24 run `node --test mcp/gateway.test.mjs`. Synthetic transports exercise validation, route mapping, concurrency, origin checks and sanitized errors. These tests do not prove Salesforce authentication or SDK interoperability and do not count as end-to-end intent evaluations.

## Request flow

1. A trusted HTTPS host supplies its exact origin and an approved Salesforce binding to `createTwiggyHandler(origin, salesforce)` in `streamable.mts`. The returned Fetch-style handler accepts POST requests with JSON bodies up to 32 KiB. Browser requests must originate at the same origin. Do not infer the secure origin from untrusted forwarding headers.
2. Registration routes return only `{token,expiresAt}` to the requesting HTTPS client. Other requests require the issued bearer in Authorization. Keep tokens in memory. Do not log headers, bodies, tool inputs, session values or confirmation proofs.
3. The bridge ignores any incoming custom identity header. It passes the bearer to the pinned Salesforce REST path as X-Twiggy-User-Token. The injected binding must separately authenticate as the authorized Salesforce integration user, preserve that header, reject redirects, disable retries and avoid tracing personal data. The server uses salesforce.mjs for this binding.
4. Every MCP POST, including initialization and discovery, first requests the profile from Apex. A missing or rejected profile blocks dispatch. Each tool call independently passes through the same Apex authentication boundary as the browser API. Only the request-local closure carries the bearer. Authenticated stateless POST uses the SDK's JSON response mode. GET and DELETE are unsupported.
5. Responses carry Cache-Control no-store. Treat the remaining catalogue strings as untrusted text even after descriptions are removed. Use text-only rendering. Failures use `{error:code}`; the SDK adapter returns a safe error code in tool error content.

## Browser routes

All routes use POST. Empty bodies below mean the JSON object `{}`.

| Path | Body and behavior |
| --- | --- |
| /api/signup | Profile plus email, password and address |
| /api/login | Email and password, rotates session |
| /api/eval/token | Temporary profile with city, diet, allergens, optional budget and paired lat/lng |
| /api/profile | Empty. Read the authenticated profile. |
| /api/tools/<name> | Use the same argument object as MCP. Success returns the Apex result as JSON. |

## Shared tool registry

The authoritative argument schemas live in `registry.mjs`. The SDK adapter returns the same results in structuredContent and serialized text. Registration routes are separate from tool discovery.

| Name | Arguments |
| --- | --- |
| search_restaurants | Optional query and filters |
| get_menu | restaurantId and optional filters |
| add_to_cart | restaurantId, dishId and quantity 0 to 99 and optional mode add/set/remove (remove may omit quantity) |
| view_cart | Empty |
| preview_order | Empty |
| place_order | confirmation_id and confirm_high_value=true above Rs 2000 |
| track_order and cancel_order | orderId, 18 alphanumeric characters |

Filters include cuisine, diet, vegType, excludeAllergens, priceBand, minPrice, maxPrice, minSpice, maxSpice, maxEtaMinutes, minRestaurantRating and minDishRating. All bounds are inclusive. A request cannot replace profile restrictions. Never submit client-calculated prices or totals.

## Deployment checks

The adapter targets the official [@modelcontextprotocol/sdk](https://www.npmjs.com/package/@modelcontextprotocol/sdk) v1 API with the Web Standard transport. The approved dependency is pinned in the root package lock. TypeScript syntax checks do not type-check SDK imports. Validate real initialization, discovery, calls, malformed requests and concurrent authorization against the installed SDK before claiming compatibility.

No live hosting or free allowance is assumed. The selected org must support the Apex routes and integration permission. Verify zero-cost limits, enforce quotas on registration and authenticated traffic, and obtain authorization before wiring any external transport. No model or Data 360 access is required by this code.
