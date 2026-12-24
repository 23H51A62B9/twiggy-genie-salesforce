# Twiggy local gateway

## Live verification on 22 December 2026

Persistent Salesforce job `0Affj00000ehwPtCAI` succeeded for TwiggyApi and TwiggyApiTest with 26/26 Apex tests. The earlier `0Affj00000ehrzhCAA` job was check-only. OAuth, evaluation session issuance and Pune vegetarian search passed with 19 restaurants.

The loopback HTTPS suite exercised signup, login, old-token denial, profile and all eight tools against Salesforce. It rejected a peanut dish and a nonvegetarian dish, isolated carts, denied cross-user tracking and cancellation, and rejected missing and false second confirmations on Rs 2100 before accepting true. Replay failed after placement. Inspector discovered eight tools through the authenticated discovery adapter.

Run `node --import ./mcp/local-ca.mjs mcp/genie-live-check.mjs` against the listener to repeat the command-mode chat scenario. It checks streamed tool names, one clarification, quantity editing, preview, explicit consent, preference recall and tracking. Both commerce and chat tests cancel their simulated orders. Test accounts and cancelled orders consume Salesforce storage. Repeat only within confirmed limits. Append `--model` for the separate natural-language check on a model-enabled listener after confirming free capacity.

## Hosting constraints

MCP uses a new SDK server per POST and no MCP session ID. The chat handler keeps pending confirmations, last order, menu choices, preferences and conversation history in a process-local map. Before scaling across instances, move this data into a verified-user-scoped store with expiry and atomic updates. Preserve Salesforce as the authority for cart version, approval validity and order ownership. The current listener is loopback-only. Public hosting requires a request handler using the actual HTTPS origin, protected environment configuration, registration quotas and abuse controls.

Use Node 24 or newer from the repository root. The live entry point is frontend/live.mjs. The original frontend/server.mjs entry point serves reference data only.

## Credentials and transport

The root .env file holds SF_CLIENT_ID and SF_CLIENT_SECRET. SF_INSTANCE_URL and SALESFORCE_REST_BASE_URL default to the pinned TwiggyGenie My Domain and its /services/apexrest/twiggy/v1/ base. Overrides must exactly match the pinned destinations. The gateway never forwards the user's bearer as the Salesforce OAuth token. Never enable HTTP body or header logging.

The local HTTPS listener binds only 127.0.0.1 port 4443. The existing .local-twiggy.key and .local-twiggy.pem are ignored local files. Replace them with a trusted local certificate for 127.0.0.1 before browser use. Do not disable TLS verification. The Node live checks trust just the local certificate in their own process.

## Verification order

1. Run npm test and node scripts/catalog.mjs --check. These are local checks.
2. Confirm the corrected TwiggyApi is deployed. Salesforce supplies /twiggy/v1/... in requestURI. The HTTP client still sends /services/apexrest/twiggy/v1/...
3. Run npm run smoke. This obtains OAuth credentials in memory, creates a synthetic evaluation account through the gateway handler and checks Pune search. It does not test the HTTPS listener.
4. Run npm start. Open https://127.0.0.1:4443 with a trusted certificate. Sign up or sign in. Check the profile address, cart editing, checkout countdown, separate high-value approval and tracking.
5. In another terminal run npm run live. It creates synthetic accounts and places then cancels a simulated Salesforce order. Run npm run inspect for Inspector discovery. The Windows Inspector wrapper uses the cached CLI in offline mode and a discovery-only loopback adapter to inject an evaluation bearer privately. Running node mcp/inspect.mjs without --live uses a synthetic Salesforce transport.
6. Do not count these scenarios as end-to-end intent evaluations. Before public exposure, establish quotas, rate limits, real TLS, retention controls and confirmed zero-cost hosting.

## Genie

The server streams tool events and a final reply over NDJSON. Each Genie action invokes the same authenticated /mcp handler through the SDK. Try menu R023, add D0558 1, make it two, preview, yes, track and my usual with a Pune vegetarian test profile without peanut allergies. Above Rs 2000 reply yes a second time. Past order recall is scoped to the bearer session. A user can supply a past order ID to track it and recover its dish preferences after login. A same-restaurant swap now submits one atomic cart mutation. If a step fails, view the cart before retrying.

Command mode works without a model. For optional language planning, first verify a free tier with billing disabled. Set GENIE_PROVIDER to gemini or groq, GENIE_MODEL to a verified free model, the corresponding GEMINI_API_KEY or GROQ_API_KEY locally, and GENIE_ZERO_COST_CONFIRMED=true only after verification. Restart the listener. The planner receives chat text, recent turns, cart items, menu choices and preferences. Use synthetic inputs and never enter credentials or personal data in chat. It cannot authorize checkout. Model responses are parsed as plans, not streamed directly to the UI.

