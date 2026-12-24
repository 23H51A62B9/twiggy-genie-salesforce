# Future Worker to Apex header check

Design only. No Worker, Apex REST route, Salesforce connection or deployment is included here. This is a separate transport check before wiring commerce to MCP. **Header presence cannot authenticate a user.** A random string must never grant access to commerce data.

## Scope and deployment plan

1. Build a test-only Apex REST POST route at `/services/apexrest/twiggy/smoke/headers`. It returns exactly one JSON boolean field, `userTokenPresent`, based on whether `X-Twiggy-User-Token` is nonblank. No body echo, identity, DML, header dumps or request logging. Set `Cache-Control: no-store`. Unit test absent, blank and random synthetic input.
2. Build a separate Worker POST route at `/smoke/headers`. Remove inbound copies of the custom header and forward only the synthetic bearer payload in the custom header to a fixed HTTPS Apex URL under `SALESFORCE_REST_BASE_URL`. Keep Salesforce transport authorization separate. Fail closed on redirects or unexpected responses. Do not trace headers or request bodies. Mock the upstream locally first, including spoofed headers.
3. Before any live step, verify zero cost and no paid overages, get deployment approval and use an isolated test environment. Check-only validate the Apex route and tests there, then deploy only the approved smoke metadata. Restrict access to the test integration identity. Use an approved existing Salesforce transport connection. If missing, stop. No public guest route.
4. Configure the Worker with that fixed upstream. Deploy the isolated test Worker only with approval. Set `TWIGGY_SMOKE_URL` to its approved HTTPS route. Verify the two cases below, then remove the temporary routes and access after testing under the approved cleanup plan.

## Future curl example for PowerShell

Use only after checking the destination. This passes a synthetic value to curl via stdin and prints only a validated boolean. Never use a real bearer, verbose curl, shell tracing or request capture. The example does not follow redirects.

```powershell
$target = [uri]$env:TWIGGY_SMOKE_URL
if ($target.Scheme -ne 'https' -or $target.AbsolutePath -ne '/smoke/headers') { throw 'Check test URL' }
foreach ($present in @($false, $true)) {
    $config = if ($present) { 'header = "Authorization: Bearer synthetic-' + [guid]::NewGuid().ToString('N') + '"' } else { '# absent' }
    $reply = $config | curl.exe -q --config - --silent --fail --max-time 15 --request POST --proto '=https' $target.AbsoluteUri
    if ($LASTEXITCODE -ne 0) { throw 'Transport failed' }
    if (($reply -join '') -cnotmatch '^\s*\{\s*"userTokenPresent"\s*:\s*(true|false)\s*\}\s*$') { throw 'Unexpected response' }
    $actual = [bool]::Parse($Matches[1])
    if ($actual -ne $present) { throw 'Header presence mismatch' }
    Write-Output $actual
}
```

Expected output is false followed by true. This cannot establish token validity, expiry, integrity, ownership or per-user isolation. Test those separately against protected routes.
