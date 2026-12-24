# Step 2 walkthrough notes

## Validation record

On 22 December 2026, TwiggyGenie check-only job 0Affj00000ehKSgCAM succeeded with 27/27 components and 26/26 tests. The three classes covered 457/475 executable lines (96.2%). TwiggyCommerce covered 174/185, TwiggyCatalog 146/146 and TwiggyApi 137/144. The earlier attempt 0Affj00000ehOT4CAM failed compilation before tests. The corrected run supersedes it. No persistent metadata changes or assignments were made.

The offline catalogue check and 63 Node tests passed. No live SDK, OAuth binding, connected browser or end-to-end intent runs were performed.

## Validate from the repository root

Run these in PowerShell. The offline suite includes synthetic gateway and browser transports. The Salesforce command runs the three test classes in isolated transactions.

```powershell
node scripts/catalog.mjs --check
node --test scripts/catalog-fixtures.test.mjs scripts/contracts.test.mjs frontend/frontend.test.mjs mcp/gateway.test.mjs
Set-Location salesforce
sf project deploy start --manifest manifest/twiggy.xml --target-org TwiggyGenie --dry-run --test-level RunSpecifiedTests --tests TwiggyApiTest TwiggyCatalogTest TwiggyCommerceTest --wait 20
```

## Persistent deployment

Only after successful validation and approval, from salesforce, run the following. Check for Succeeded, zero errors, all components and all tests complete. For an unfinished job use sf project deploy report --job-id JOB_ID --target-org TwiggyGenie. Do not submit another deployment while a job is queued.

```powershell
sf project deploy start --manifest manifest/twiggy.xml --target-org TwiggyGenie --test-level RunSpecifiedTests --tests TwiggyApiTest TwiggyCatalogTest TwiggyCommerceTest --wait 20
```

## Integration setup after approval

1. Confirm a free API-enabled dedicated integration user and capacity for storage, CLI and gateway traffic. Stop if this requires a paid license. Assign Twiggy_Integration to that user. It grants the custom permission, Apex access and user-mode object and field permissions. Keep this principal stable because the records are private.
2. In Salesforce Setup, use External Client App Manager to configure an OAuth app for the server. Select the api scope, enable client credentials and set the integration user as the run-as user in app policies. Restrict use to authorized principals. Follow the [Salesforce client credentials guide](https://help.salesforce.com/s/articleView?id=remoteaccess_oauth_client_credentials_flow.htm&language=en_US).
3. Keep the consumer key and secret in server-side secret storage. Implement the injected Salesforce binding using a form-encoded HTTPS POST to the verified My Domain /services/oauth2/token with grant_type=client_credentials, client_id and client_secret. Omit scope from the token request. Never print the response. Use the returned access token in Authorization only on the pinned Salesforce origin. Preserve the separate X-Twiggy-User-Token from the gateway. Disable redirects, body logging and automatic write retries.
4. Before exposing registration, set request quotas, rate limits, retention and redaction for credentials, addresses, sessions and confirmation IDs. Allow memory for two concurrent scrypt operations of about 128 MiB each. The gateway requires Node crypto. The scrypt settings use N=131072, r=8 and p=1 per [OWASP guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Treat passwordKey as a credential. Never expose the Apex binding to the browser.
5. Install the official SDK only after approval. Mount createTwiggyHandler on a verified HTTPS origin with the binding. Keep the local reference server disconnected. Use createSession() in the connected frontend build on the same origin. Verify actual SDK initialization and discovery of exactly eight tools before enabling Genie.

## Acceptance checks after connection

- Register with a synthetic email, password, delivery address and profile. Read profile, edit a cart, then log in with the same email. Check address and cart persistence, rejection of the old session and denial of a wrong password. Use POST /api/eval/token separately with profile fields alone.
- With Pune, veg and an empty allergens array, add R023 / D0558. Set quantity to 2, remove with quantity zero and swap to D0551. Remove it using mode remove. Verify an empty cart releases the restaurant. A second user should see only their own cart.
- Set D0558 to 20 for Rs 2000, then 21 for Rs 2100. Check both safety objects and the high-value flag. Above the threshold, collect two separate user approvals. Only then send confirmation_id and confirm_high_value=true. External clients are responsible for collecting the gestures. Verify missing and false flags fail. Test a new preview, cart edits, five-minute expiry, cross-user use and replay in isolated scenarios. Never record confirmation values.
- Track PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY and DELIVERED. Test cancellation separately during PLACED and at the two-minute cutoff. These are simulated orders. Run at least 25 real intent evaluations separately when connected and authorized.

See [API contract](api.md) for fields, timing and failure behavior.
