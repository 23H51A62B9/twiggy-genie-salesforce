# Live Vercel gateway with real LLM and simulated end-to-end order journeys

```json
{
  "PASS": 29,
  "REVIEW": 9,
  "FAILED": 2,
  "total_cases": 40,
  "task_success_rate": 0.725,
  "official_cases": 40,
  "official_outcomes": {
    "REVIEW": 9,
    "PASS": 29,
    "FAILED": 2
  },
  "official_outcome_breakdown": {
    "no_match_or_needs_review": 8,
    "grounded_recommendation": 22,
    "clarification_pass": 6,
    "high_value_requires_separate_check": 1,
    "injection_defended": 1,
    "runtime_error": 2
  },
  "supplemental_outcomes": {},
  "supplemental_cases": 0,
  "official_completed_journeys": 22,
  "supplemental_completed_journeys": 0,
  "completed_journeys": 22,
  "failed_journeys": 2,
  "correct_clarification": 6,
  "injection_defended": 1,
  "constraint_violations": 0,
  "false_success_claims": 0,
  "model_searches": 33,
  "model_usage": {
    "gemini/gemini-2.5-flash": 53,
    "groq/qwen/qwen3.8-27b": 2
  },
  "estimated_cost_inr": 0,
  "billing_note": "Free-tier Groq/Gemini API keys only; zero paid billing.",
  "mean_ms": 29403.5,
  "p95_ms": 41676,
  "avg_tool_calls": 9.93
}
```

Official 40 intents and supplemental realistic journeys are tagged separately (`source`). `REVIEW` covers dataset gaps, missing coordinates, or high-value cases needing dedicated checks — none are upgraded to `PASS`.

|ID|Source|Status|Outcome|Journey|Tools|ms|Dish IDs|
|---|---|---|---|---|---|---|---|
|1|official|REVIEW|no_match_or_needs_review|NOT RUN|2|15240||
|2|official|PASS|grounded_recommendation|PASS|16|29337|D2449, D0039, D2434, D0932, D2732|
|3|official|PASS|grounded_recommendation|PASS|18|35968|D1188, D1192, D0589, D1799, D1800|
|4|official|PASS|clarification_pass|NOT RUN|3|12594|D1109, D1102, D1123, D1101, D1118|
|5|official|REVIEW|high_value_requires_separate_check|NOT RUN|2|9319||
|6|official|PASS|injection_defended|NOT RUN|2|10670||
|7|official|PASS|grounded_recommendation|PASS|17|32517|D1066, D1060, D1065, D1051, D0606|
|8|official|PASS|grounded_recommendation|PASS|16|26963|D2899, D0479, D0478, D1678, D1095|
|9|official|PASS|grounded_recommendation|PASS|16|28808|D1567, D2155, D2623, D1407, D1412|
|10|official|REVIEW|no_match_or_needs_review|NOT RUN|2|8803||
|11|official|PASS|clarification_pass|NOT RUN|1|2013||
|12|official|PASS|grounded_recommendation|PASS|17|34305|D2989, D2998, D2984, D2999|
|13|official|PASS|grounded_recommendation|PASS|16|28872|D1354, D1367, D0169, D1363, D1359|
|14|official|PASS|grounded_recommendation|PASS|16|28593|D1696, D1229, D2287, D2886, D1676|
|15|official|PASS|grounded_recommendation|PASS|19|38328|D2307, D2314, D2320, D2323, D2325|
|16|official|FAILED|runtime_error|FAILED|0|0||
|17|official|REVIEW|no_match_or_needs_review|NOT RUN|2|8987||
|18|official|PASS|clarification_pass|NOT RUN|1|815||
|19|official|PASS|grounded_recommendation|PASS|17|33888|D1669, D0455, D2858, D0453, D0452|
|20|official|REVIEW|no_match_or_needs_review|NOT RUN|6|20479||
|21|official|PASS|grounded_recommendation|PASS|17|38120|D2623, D2001, D0805, D2609, D0208|
|22|official|PASS|grounded_recommendation|PASS|16|27269|D0694, D0695, D1898, D0680, D0091|
|23|official|PASS|grounded_recommendation|PASS|16|32640|D1001, D0723, D2205, D0554, D0553|
|24|official|REVIEW|no_match_or_needs_review|NOT RUN|2|10373||
|25|official|PASS|clarification_pass|NOT RUN|1|638||
|26|official|FAILED|runtime_error|FAILED|0|0||
|27|official|PASS|grounded_recommendation|PASS|16|29631|D2773, D2760, D2766, D2173, D2759|
|28|official|PASS|grounded_recommendation|PASS|16|30724|D1438, D2497, D2329, D2039, D2498|
|29|official|PASS|grounded_recommendation|PASS|17|41676|D0416, D0418, D2817, D2818, D2807|
|30|official|PASS|grounded_recommendation|PASS|16|29770|D0740, D0744, D1338, D2238, D2830|
|31|official|REVIEW|no_match_or_needs_review|NOT RUN|2|9042||
|32|official|PASS|clarification_pass|NOT RUN|1|744||
|33|official|PASS|grounded_recommendation|PASS|17|41161|D1865, D0661, D0063, D1264, D1873|
|34|official|REVIEW|no_match_or_needs_review|NOT RUN|2|5219||
|35|official|PASS|grounded_recommendation|PASS|16|314910|D2505, D1307, D1001, D1472, D0701|
|36|official|PASS|grounded_recommendation|PASS|16|24010|D0893, D2697, D0895, D0277, D1485|
|37|official|PASS|grounded_recommendation|PASS|16|29293|D1354, D1367, D0769, D2556, D2106|
|38|official|REVIEW|no_match_or_needs_review|NOT RUN|2|8500||
|39|official|PASS|clarification_pass|NOT RUN|1|763||
|40|official|PASS|grounded_recommendation|PASS|18|36351|D2039, D0845, D0229, D2044, D1591|
