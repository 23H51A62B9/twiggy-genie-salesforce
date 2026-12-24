# Day 1 Salesforce review

Historical snapshot. For the updated manifest and contracts see [Step 2 walkthrough](../docs/step-2-walkthrough.md).

Target alias `TwiggyGenie` is the Developer Edition org at `orgfarm-d41468ac96-dev-ed.develop.my.salesforce.com`. The read-only inspection reported 14,390 of 15,000 daily API requests remaining, 5 MB of 5 MB data storage remaining and no visible custom objects. No Twiggy-prefixed Apex class, static resource, custom permission or permission set was returned. These counts describe the inspection time only. They do not guarantee free capacity for sustained traffic. No live traffic is authorized.

## Review scope

[Explicit API 68.0 manifest](manifest/twiggy.xml) with 24 members. Paths below are under `force-app/main/default/`.

| Directory | Members |
| --- | --- |
| classes | TwiggyApi, TwiggyCatalog, TwiggyCommerce and their three Test classes, each with its companion XML |
| objects/Twiggy_Account__c | Private account, Approval__c, Cart__c, Expires__c, Profile__c, TokenHash__c |
| objects/Twiggy_Order__c | Private order, Account__c lookup, Snapshot__c, Status__c |
| customPermissions | Twiggy_Integration |
| permissionsets | Twiggy_Integration |
| staticresources | Twiggy_Bengaluru, Twiggy_Chennai, Twiggy_Delhi, Twiggy_Hyderabad, Twiggy_Mumbai, Twiggy_Pune with companion XML |

No destructive changes or permission assignments are in the manifest. A future persistent deployment would **create permission definitions**. Review the class and field access first. Assignments inside test setup are isolated test data. There is no gateway principal provisioning, secret, OAuth setup, or public site configuration in the package.

## Salesforce check-only results

Completed 2026-12-22T09:41:52.000Z on TwiggyGenie. Final job `0Affj00000egW1FCAU` returned `Succeeded`, `checkOnly: true`, 24/24 components, 24/24 tests, zero component or test errors. No persistent deployment.

The first full check `0Affj00000egOoVCAU` compiled the package but 13 tests failed at the permission boundary. The fix creates a temporary test principal, assigns the proposed permission set inside test setup and runs the tests in that user's context. Production access checks remain in force. No persistent permission assignment was made.

| Class | Covered executable locations | Methods passed |
| --- | --- | --- |
| TwiggyApi | 97/102 | 5 |
| TwiggyCatalog | 146/146 | 11 |
| TwiggyCommerce | 172/184 | 8 |

**TwiggyApiTest**

- apiRejectsEggAndIsolatesCart
- distinctOpaqueSessionsAndProfiles
- menuSearchAndClosedCartAreServerControlled
- rejectMalformedSignupWithoutWriting
- rejectUnknownAndExpiredSessions

**TwiggyCatalogTest**

- blockedDishesCannotDriveSearch
- eggetarianProfileAndEggAllergy
- etaUsesDistanceAndPrep
- ignoreInjectedDescription
- inconsistentLabelsAreNeverEligible
- jainAndAllergens
- missingValuesCannotSatisfyFilters
- rejectUnavailableAndMalformed
- sameDishMustMeetAllBounds
- searchAndIsolation
- validateInputBeforeFiltering

**TwiggyCommerceTest**

- aboveThresholdRequiresNewChallenge
- cancellationCutoffAndDelivery
- exactThresholdAndOwnership
- invalidationAndExpiry
- proofBoundToAccountCartAndLatestPreview
- recheckSafetyAtCheckout
- trackingWithoutAddressUsesSimulationOnly
- untrustedInputsAndDiet

The local catalogue check rejected 19 malformed fixtures. Node passed 42 local tests including synthetic gateway tests. These results are separate from the 24 Salesforce tests.

## Commands for review

Run from `salesforce/` only after confirming the target, unchanged scope and zero-cost allowance. Recheck if any file changes.

```powershell
sf project deploy start --dry-run --manifest manifest/twiggy.xml --target-org TwiggyGenie --test-level RunSpecifiedTests --tests TwiggyCatalogTest --tests TwiggyApiTest --tests TwiggyCommerceTest --wait 5 --json
```

**Persistent command for later approval only. This has not been run.** It would write metadata and rerun the specified tests.

```powershell
sf project deploy start --manifest manifest/twiggy.xml --target-org TwiggyGenie --test-level RunSpecifiedTests --tests TwiggyCatalogTest --tests TwiggyApiTest --tests TwiggyCommerceTest --wait 5 --json
```

## Boundaries

[API contract and server simulation](../docs/api.md). Tests exercise Apex REST through RestContext and isolated Salesforce test transactions. They do not exercise a deployed HTTP endpoint, real integration permissions, simultaneous independent clients, SDK negotiation, browser behavior or complete user intents. Account creation needs storage quotas and a retention plan before exposure. No paid overage, model API, Data 360 or hosting dependency was used for validation.
