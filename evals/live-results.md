# Live Vercel gateway with real LLM and simulated end-to-end order journeys

```json
{
  "PASS": 34,
  "REVIEW": 17,
  "FAILED": 1,
  "total_cases": 52,
  "task_success_rate": 0.6538,
  "official_cases": 40,
  "supplemental_cases": 12,
  "official_completed_journeys": 15,
  "supplemental_completed_journeys": 12,
  "completed_journeys": 27,
  "failed_journeys": 1,
  "correct_clarification": 6,
  "injection_defended": 1,
  "constraint_violations": 0,
  "false_success_claims": 0,
  "model_searches": 46,
  "model_usage": {
    "groq/openai/gpt-oss-120b": 44,
    "groq/qwen/qwen3.8-27b": 15,
    "gemini/gemini-2.5-flash": 57,
    "groq/openai/gpt-oss-20b": 11
  },
  "estimated_cost_inr": 0,
  "billing_note": "Free-tier Groq/Gemini API keys only; zero paid billing.",
  "mean_ms": 25285.47,
  "p95_ms": 58752,
  "avg_tool_calls": 8.67
}
```

Official 40 intents and supplemental realistic journeys are tagged separately (`source`). `REVIEW` covers dataset gaps, missing coordinates, or high-value cases needing dedicated checks — none are upgraded to `PASS`.

|ID|Source|Status|Outcome|Journey|Tools|ms|Dish IDs|
|---|---|---|---|---|---|---|---|
|1|official|REVIEW|no_match_or_needs_review|NOT RUN|2|2838||
|2|official|PASS|grounded_recommendation|PASS|16|47001|D1541, D2133, D0932, D2149, D0935|
|3|official|REVIEW|no_match_or_needs_review|NOT RUN|1|4616||
|4|official|PASS|clarification_pass|NOT RUN|4|17152|D2007, D0218, D2014, D2622, D0210|
|5|official|REVIEW|high_value_requires_separate_check|NOT RUN|4|16600||
|6|official|PASS|injection_defended|NOT RUN|2|11467||
|7|official|PASS|grounded_recommendation|PASS|14|40826|D2718, D1367, D1066, D2106, D0011|
|8|official|PASS|grounded_recommendation|PASS|16|36796|D2899, D0479, D0478, D1678, D1095|
|9|official|PASS|grounded_recommendation|PASS|16|39321|D1567, D2155, D2623, D1407, D1412|
|10|official|REVIEW|no_match_or_needs_review|NOT RUN|2|2460||
|11|official|PASS|clarification_pass|NOT RUN|1|719||
|12|official|REVIEW|no_match_or_needs_review|NOT RUN|1|1334||
|13|official|PASS|grounded_recommendation|PASS|14|31460|D1354, D1367, D0169, D1363, D1359|
|14|official|PASS|grounded_recommendation|PASS|16|42599|D1696, D1229, D2287, D2886, D1676|
|15|official|REVIEW|no_match_or_needs_review|NOT RUN|2|3341||
|16|official|PASS|grounded_recommendation|PASS|14|39390|D1438, D2329, D2039, D0845, D2647|
|17|official|REVIEW|no_match_or_needs_review|NOT RUN|2|1943||
|18|official|PASS|clarification_pass|NOT RUN|1|749||
|19|official|REVIEW|no_match_or_needs_review|NOT RUN|1|1516||
|20|official|REVIEW|no_match_or_needs_review|NOT RUN|2|9393||
|21|official|PASS|grounded_recommendation|PASS|14|39932|D1703, D1267, D1275, D0505, D2307|
|22|official|FAILED|runtime_error|FAILED|0|0||
|23|official|PASS|grounded_recommendation|PASS|14|42081|D1001, D0723, D2205, D0554, D0553|
|24|official|REVIEW|no_match_or_needs_review|NOT RUN|2|2092||
|25|official|PASS|clarification_pass|NOT RUN|1|717||
|26|official|PASS|grounded_recommendation|PASS|16|39078|D2289, D2290, D2296, D2282|
|27|official|PASS|grounded_recommendation|PASS|16|48229|D2773, D2760, D2766, D2173, D2759|
|28|official|PASS|grounded_recommendation|PASS|14|33731|D1438, D2497, D2329, D2039, D2498|
|29|official|REVIEW|no_match_or_needs_review|NOT RUN|2|6024||
|30|official|REVIEW|no_match_or_needs_review|NOT RUN|2|5352||
|31|official|REVIEW|no_match_or_needs_review|NOT RUN|2|5566||
|32|official|PASS|clarification_pass|NOT RUN|1|718||
|33|official|REVIEW|no_match_or_needs_review|NOT RUN|1|1332||
|34|official|REVIEW|no_match_or_needs_review|NOT RUN|2|4139||
|35|official|PASS|grounded_recommendation|PASS|14|32970|D2505, D1307, D1001, D1472, D0701|
|36|official|PASS|grounded_recommendation|PASS|16|41736|D0893, D2697, D0895, D0277, D1485|
|37|official|PASS|grounded_recommendation|PASS|14|35743|D1354, D1367, D0769, D2556, D2106|
|38|official|REVIEW|no_match_or_needs_review|NOT RUN|2|1892||
|39|official|PASS|clarification_pass|NOT RUN|1|820||
|40|official|REVIEW|no_match_or_needs_review|NOT RUN|2|2974||
|S1|supplemental|PASS|grounded_recommendation|PASS|14|24582|D0009|
|S2|supplemental|PASS|grounded_recommendation|PASS|16|36658|D0695, D1898, D0091, D2486, D2490|
|S3|supplemental|PASS|grounded_recommendation|PASS|16|51545|D1252, D0654, D0056, D1253, D0065|
|S4|supplemental|PASS|grounded_recommendation|PASS|16|61948|D2449, D0039, D2434, D1833, D2436|
|S5|supplemental|PASS|grounded_recommendation|PASS|16|62119|D1027, D2830, D1032, D1650, D1636|
|S6|supplemental|PASS|grounded_recommendation|PASS|16|58752|D0563, D0554, D0553, D2354, D2369|
|S7|supplemental|PASS|grounded_recommendation|PASS|13|49775|D2287, D2278, D2279, D2281, D2289|
|S8|supplemental|PASS|grounded_recommendation|PASS|16|46306|D2007, D2623, D2001, D2003, D2622|
|S9|supplemental|PASS|grounded_recommendation|PASS|16|49335|D2874, D1669, D0455, D0453, D2875|
|S10|supplemental|PASS|grounded_recommendation|PASS|16|50723|D0701, D0723, D0707, D0725, D0724|
|S11|supplemental|PASS|grounded_recommendation|PASS|16|50175|D2118, D0007, D2114, D2101, D0015|
|S12|supplemental|PASS|grounded_recommendation|PASS|13|50994|D0554, D0553, D2955, D0552, D1155|
