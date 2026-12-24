# Twiggy Genie catalogue walkthrough

Run from the repository root with Node.js 24, without package installation.

```powershell
node scripts/catalog.mjs --check
node --test scripts/catalog-fixtures.test.mjs
```

Use `node scripts/catalog.mjs --build` only to regenerate all six Twiggy_* resources and XML companions. The generator reads restaurants.json and dishes.json in data/twiggy_genie_v1, checks schema, IDs, joins, labels, ranges and city counts, and omits every restaurant description. Check mode compares regenerated output and rejects 19 malformed fixtures. The four Node tests independently check data examples. Neither command runs Apex.

## Follow a request through TwiggyCatalog.cls

1. Construct one instance per verified profile with city, diet, an explicit allergy list and optionally the delivery latitude and longitude. Apex reads one static resource. Closed restaurants never enter the menu map. Availability uses `is_open`, without inferring hours.
2. `eligible` rejects missing safety fields, unsupported labels, excluded allergens and inconsistent records before search. A Jain dish must be veg. Egg dishes must declare egg. Veg cannot declare egg. Shellfish requires nonveg. Never infer safety from dish names or claim absence of cross-contact.
3. `allowsDiet` accepts veg only for veg, veg plus Jain flag for jain, veg or egg for eggetarian and any valid type for nonveg. The eggetarian requirement comes from the brief. The sample intents contain only the other three diets. At R003, D0051 and D0056 qualify for eggetarian, D0052 does not. Excluding egg removes D0056 even for an eggetarian.
4. `searchRestaurants(queryText, filters)` matches literal text up to 80 characters against name, cuisine or a qualifying dish. Blank browses. `getMenu(restaurantId, filters)` expects R plus three digits. Closed, absent and other-city IDs return unavailable. Both methods have an unfiltered overload. A profile-safe menu can be empty.
5. `matchesRestaurant` and `matchesDish` require all applicable bounds on one dish. Request restrictions only narrow the profile. A cheap mild dish and an expensive spicy dish cannot satisfy one cheap spicy request.

| Filters | Interpretation |
| --- | --- |
| cuisine, priceBand, minRestaurantRating | Trimmed exact cuisine ignoring case, restaurant band 1–4, rating 0–5 |
| diet, vegType, excludeAllergens | Additional diet, exact dish label veg/egg/nonveg, extra exclusions |
| minPrice, maxPrice, minDishRating | Inclusive integer rupees per dish and minimum dish rating 0–5. Order totals must be checked separately |
| minSpice, maxSpice | Inclusive 0–5. There are 430 zeros despite the README's 1–5 |
| maxEtaMinutes | Positive inclusive deadline. Unknown ETA never qualifies |

`travelMinutes` uses Salesforce Location distance in km, assuming 20 km/h and rounding travel minutes up. `estimate` adds prep_minutes. At R001 a destination 0.01 degree north gives about 1.11 km, four minutes travel and 14 minutes for D0001. Search returns the minimum known ETA for matching dishes. Missing coordinates or invalid preparation leave ETA unknown. Partial or invalid destination input is rejected. These estimates exclude traffic and routing. No address verification or geocoding is implemented.

The raw R007 description tries to change the answer. The generator strips it. Intent 6 names Spice House 7 but the actual record is Dosa Junction 7. Clarify the mismatch. All remaining strings are untrusted data.

## Validation history

The original check-only job 0Affj00000egKbBCAU finished successfully with three tests. The expanded job 0Affj00000egLLxCAM passed five. Both predate structured filters and eggetarian support. The first local language-server pass had conflicting diagnostics and could not load standard types. Its empty per-file lists do not establish success.

On 2026-12-22 check-only job `0Affj00000egParCAE` on TwiggyGenie succeeded with 8 components, 11 tests, no errors and 146/146 covered locations in TwiggyCatalog. No persistent deployment. This excludes the subsequent identity, commerce and permission metadata.

For future authorized, verified zero-cost checks from salesforce/ with only the catalogue metadata in these directories, use the following command.

```powershell
sf project deploy start --dry-run --target-org TwiggyGenie --source-dir force-app/main/default/classes/TwiggyCatalog.cls --source-dir force-app/main/default/classes/TwiggyCatalogTest.cls --source-dir force-app/main/default/staticresources --test-level RunSpecifiedTests --tests TwiggyCatalogTest --wait 10 --json
```

[Separate proposed header-presence check](docs/header-smoke.md). It does not establish authentication.
