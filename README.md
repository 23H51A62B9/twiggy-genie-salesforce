# Twiggy Genie

Twiggy helps diners choose from the India AI Open catalogue, refine a meal and check a simulated order before committing. Salesforce owns prices, eligibility, carts and orders. No payment or real delivery occurs.

**Submission status** — Local implementation under verification. There is no verified public application or public MCP URL. The deployed Apex classes still match the pre-change checkpoint. Do not use this branch for a live demonstration until the new metadata passes validation and is deployed with approval.

## Run locally

Use Node 24, the locked official MCP SDK, Python 3.12 and the Salesforce CLI. The reviewed workspace already has dependencies. A clean install with `npm ci` needs explicit SDK installation approval.

1. Run `node scripts/catalog.mjs --check` and `node --test`. Use `node scripts/catalog.mjs --build` only to regenerate the six city resources from the supplied dataset.
2. Run `node frontend/server.mjs` and open [offline Discover](http://127.0.0.1:4173). This is unfiltered reference data. Ordering is disabled.
3. For connected mode use a trusted local certificate for 127.0.0.1 in .local-twiggy.pem with its ignored .local-twiggy.key. Copy the example settings to a private .env only if one does not exist. Set SF_CLIENT_ID and SF_CLIENT_SECRET locally. Keep the pinned Salesforce endpoints. Supply the existing dedicated integration principal with the Twiggy_Integration permission set. Never expose keys to browser code.
4. After authorized Salesforce validation and deployment, run `npm start` and open [local HTTPS](https://127.0.0.1:4443). Register with synthetic data. Select a diet and explicit exclusions or none. Location is optional. The browser restores an unexpired session. Use Sign out under Profile.
5. Ask for a mild dinner or a vegetarian dessert under ₹150 in Pune. Refine by allergen, choose an option by position, edit the quantity and preview. A budget exception is separate from order approval. The simulator accepts cancellation only during PLACED.

## Interfaces

POST an isolated profile such as `{"city":"Bengaluru","diet":"veg","allergens":["peanut"],"budget":500}` to `/api/eval/token` over HTTPS only after approval for record creation. Read the response's token property in the requesting process. Never print, persist or paste it. Send it as a Bearer credential on each Streamable HTTP POST to `/mcp`. Use JSON-RPC 2.0 and accept JSON and event streams.

The eight tools are `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order` and `cancel_order`. See [architecture](ARCHITECTURE.md), [testing and deployment](docs/TESTING.md), [walkthrough](docs/WALKTHROUGH.md), [AI disclosure](docs/AI_USAGE.md) and [offline evaluation results](evals/results.md).

## Troubleshooting

- For HTTP 403 use the exact scheme, host and port. Verify certificate trust and the integration permission separately. Keep origin checks enabled.
- For sign-in failures verify email, password length of 12–128 characters and OAuth configuration. A second login rotates the previous session. Check the deployed metadata before debugging missing profile, logout or history routes.
- For empty results reset filters, check the saved city and diet and review listed allergens. A deadline needs coordinates. Catalogue labels cannot establish cross-contact safety.
- If a request times out, read the cart or order history before retrying a mutation.
