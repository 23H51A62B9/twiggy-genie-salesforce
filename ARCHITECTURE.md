# Architecture and trust boundaries

The existing browser modules call one Node gateway. The gateway serves an allowlist of static files, issues browser cookies and adapts JSON requests to Salesforce. Genie invokes the same stateless TypeScript SDK Streamable HTTP handler used by external MCP clients. Events stream as NDJSON and the final structured reply is rendered as text. A model can suggest read-only retrieval. Deterministic code resolves edits and handles consent.

## Authentication and persistence

OAuth client credentials authorize the integration principal only. Apex checks its custom permission. The gateway normalizes the email and uses scrypt with N=131072, r=8 and p=1. Apex salts the derived key per account. Customer sessions use random 256-bit tokens with SHA-256 digests in Twiggy_Account__c and a one-hour expiry. Login rotates the session. Logout expires it server-side. Apex authorizes and locks the matching account for each operation. Order queries include that account ID.

Browser requests use an exact HTTPS origin, a custom header and a Secure, HttpOnly, SameSite=Strict host cookie. Cross-site POST requests are denied. The cookie never authenticates MCP. Evaluation issuance returns only the fresh token to the requester. Server logs must exclude headers, bodies, addresses, model inputs, approval proofs and bearer credentials.

Profile changes revalidate the cart and invalidate prior proofs. The latest ten account orders are read from Twiggy_Order__c. Delivered orders can be repriced into an empty cart. Recommendations, transient constraints and pending dialogue are scoped by a session digest in one Node process. These can disappear after restart or instance changes. Profile restrictions persist independently. Save important exclusions in Profile before switching surfaces.

## Ordering invariants

- The six city resources are immutable reference data. Original IDs are preserved. Descriptions are omitted during preparation and stripped at the gateway. Never interpret catalogue text as instructions.
- Apex validates open restaurants and filters each dish against the profile and query together. Jain requires a Jain-friendly vegetarian dish. Vegetarian excludes egg and meat. Eggetarian permits eggs. Unknown safety data is rejected. Search returns the matching dishes before ranking.
- ETA adds preparation time to the rounded-up travel time at 20 km/h using Salesforce geographic distance. Missing coordinates yield an unknown ETA. Simulated tracking uses the server clock, a 30-minute fallback duration and a two-minute cancellation window. The visible Orders screen polls every 30 seconds.
- The cart tool handles additions, absolute quantity edits, removal, same-restaurant atomic swaps, clearing by version, reorder and hard limits. A failed transaction rolls back. Prices and totals are recalculated from the catalogue.
- A temporary price query narrows recommendations. A hard spending limit blocks excess even with budget consent. Separate approval can allow one over-budget proposal. Ordinary yes cannot grant that exception.
- A preview generates a random five-minute proof. The account stores the challenge digest and SHA-256 of a fixed-order serialization with sorted lines, identity, address, profile, version, total, limits and ETA. Placement validates the live quote under lock, inserts a snapshot, clears approvals and empties the cart in one transaction. Above ₹2,000 Genie and the browser require two separate interactions. Direct MCP uses confirmation_id plus confirm_high_value=true above the threshold. A third-party client is responsible for collecting that second user interaction.
- Threats include replay, concurrent placement, prompt injection, forged identity, stale prices and cross-account reads. Separate authentication, strict input schemas, server-owned calculations, row locks and explicit challenges address these. Real concurrent traffic, distributed session handling, registration abuse and persistent retention controls still require validation.
