# Architecture & Trust Boundaries

## System Diagram

```mermaid
flowchart LR
    U["Browser UI (HTML/ESM + Voice + Hinglish)"] -->|"Same-origin HTTPS + HttpOnly Cookie"| V["Vercel Serverless Entry (api/index.mjs)"]
    M["External MCP Client / Inspector"] -->|"Bearer Token + CORS"| V
    V --> G["Gateway (frontend/live.mjs + mcp/gateway.mjs)"]
    G --> S["Stateless MCP Server (mcp/streamable.mjs, @modelcontextprotocol/sdk)"]
    G --> A["Genie Agent (mcp/genie.mjs, AES-256-GCM state token)"]
    A -->|"Free-tier failover (429 backoff)"| L["Groq (gpt-oss-120b / qwen3.8-27b / gpt-oss-20b) -> Gemini 2.5 Flash"]
    A -->|"Authenticated tool calls"| S
    S -->|"OAuth Client Credentials + X-Twiggy-User-Token"| SF["Salesforce Apex REST (TwiggyApi / TwiggyCommerce / TwiggyCatalog)"]
    SF --> DB[("Twiggy_Account__c & Twiggy_Order__c + 6 City Static Resources")]
```

## Data Model (Salesforce)

- **6 immutable city Static Resources** (`Twiggy_Bengaluru`, `Twiggy_Mumbai`, `Twiggy_Delhi`, `Twiggy_Hyderabad`, `Twiggy_Chennai`, `Twiggy_Pune`) generated from `data/twiggy_genie_v1` via `node scripts/catalog.mjs --build`. Restaurant `description` fields are **stripped at build time and again at the gateway** to eliminate embedded prompt injections.
- **`Twiggy_Account__c`** (Private sharing): stores unique `TokenHash__c` (SHA-256 digest of 256-bit bearer), `Expires__c` (1h TTL), `Email__c`, `PasswordHash__c` (salted hash of gateway scrypt key), `Address__c`, `Profile__c`, versioned `Cart__c`, and single pending `Approval__c` (keeping cart + approval under one `FOR UPDATE` row lock).
- **`Twiggy_Order__c`** (Private sharing, mandatory `Account__c` lookup): stores checkout `Snapshot__c` and `Status__c`. Every order query filters explicitly by verified account ID.

## Security & Trust Boundaries

1. **Identity & Auth Separation**: OAuth client credentials authorize *only* the integration gateway principal (`Twiggy_Integration` custom permission). Customer identity is derived solely from the SHA-256 digest of `X-Twiggy-User-Token` verified in Apex. Header presence confers zero authority.
2. **Passwords**: Normalized email + gateway `scrypt` (`N=131072, r=8, p=1`) + per-account random salt in Apex + constant-time comparison.
3. **Browser CSRF vs. External MCP CORS**:
   - Browser routes enforce exact HTTPS `Origin`, `x-twiggy-browser: 1`, and `Secure; HttpOnly; SameSite=Strict` `__Host-twiggy` cookie. Cookies never authenticate `/mcp`.
   - `/mcp` and `/api/eval/token` accept Bearer-only auth (zero cookies) and explicitly allow cross-origin `OPTIONS` + `POST` (`Access-Control-Allow-Origin: *`) for MCP Inspector and external evaluators.
4. **Serverless-Safe Chat State**: Conversation history, ranked `choices` (1-indexed), active filters, pending `preview`, `budgetRequest`, and `cancelTarget` are encrypted inside an **AES-256-GCM** token (`v1.<iv>.<tag>.<ct>`) using `TWIGGY_STATE_SECRET` with `aad = sha256(auth)`. A token from User A cannot be decrypted or replayed by User B, and no state is trapped in Vercel process memory.
5. **LLM Safety & Injection Defense**:
   - Tool allowlist passed to the LLM omits `place_order`, `cancel_order`, `mode:"limit"`, and `budget_approval_id`.
   - Tool payloads are compacted (top ranked choices, descriptions stripped) and tagged as `untrusted_data`.
   - Assistant messages are sanitized per target provider (preserving Gemini `thought_signature`, stripping Groq `reasoning`) to prevent cross-provider HTTP 400 errors.
   - Explicit user turns (`yes`/`haan`, `approve budget`, `confirm cancellation`) are handled deterministically outside the LLM.
6. **Transient 502 / OAuth Recovery**: `mcp/salesforce.mjs` retries `502`/`503`/`504` with backoff **strictly on idempotent reads** (`profile`, `history`, `login`, `search_restaurants`, `get_menu`, `view_cart`, `track_order`) — **never** on mutations (`signup`, `add_to_cart`, `preview_order`, `place_order`, `cancel_order`). OAuth token refresh runs only on Salesforce `INVALID_SESSION_ID`, never on end-user `401`.

## Key Trade-offs

- **Encrypted client-carried state token vs. Redis**: Zero external database cost and 100% serverless safety across Vercel instances, bounded to compact top-5 choices and last-6 turns (< 4 KB cookie-safe).
- **Multi-provider free-tier LLM chain**: Automatic failover (`gpt-oss-120b → gemini-2.5-flash → qwen3.8-27b → gpt-oss-20b`) keeps cost at **₹0** with zero downtime during free-tier `429` windows, at the cost of latency variance (mean **5.8s** first-turn; mean **25.3s** / p95 **58.8s** full multi-turn E2E journeys across `task-533`).
- **Pure-ESM `mcp/streamable.mjs`**: Eliminated `.mts` TypeScript-stripping assumptions on Vercel Node runtimes while keeping `mcp/streamable.mts` as a thin re-export.
- **Compacted tool payloads**: Cutting `search_restaurants` responses sent to the LLM from ~10k tokens down to top-5 canonical 1-indexed `ranked_choices` prevented Groq TPM blowouts **and** locked displayed numbering to `state.choices`.

## Walkthrough Q&A

- **Why can't an LLM bypass a ₹150 budget or ₹2,000 confirmation?**
  Neither `budget_approval_id` nor `place_order` is exposed to the LLM tool schema, and Apex validates both independently under row lock (`FOR UPDATE`). Above ₹2,000, Apex rejects `place_order` unless `confirm_high_value: true` is sent after a second explicit user gesture.
- **Why does "What is the second option?" stay accurate across Vercel cold starts?**
  `search_restaurants` / `get_menu` store canonical 1-indexed `ranked_choices` inside the AES-256-GCM `thread` token returned with each reply. On the next turn, even on a brand-new serverless instance, Genie decrypts that token (bound to `sha256(auth)`) and passes `STATE.lastChoices` directly to the LLM.
- **How are prompt injections like `R007` neutralized?**
  Three layers: (1) stripped during static resource generation, (2) stripped again at gateway response parsing, and (3) sandboxed as `untrusted_data` inside the LLM prompt with strict server-side tool allowlists.
- **What happens if a mutation times out or Salesforce returns 502?**
  Read-only requests retry safely with backoff. Mutations (`place_order`, `add_to_cart`, `cancel_order`) never auto-retry blindly; the UI instructs users to inspect cart/order status first.
