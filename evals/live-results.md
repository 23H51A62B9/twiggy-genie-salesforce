# Live Vercel gateway with real LLM and simulated end-to-end order journeys (in-progress)

```json
{
  "PASS": 8,
  "REVIEW": 18,
  "FAILED": 2,
  "total_cases": 28,
  "task_success_rate": 0.2857,
  "official_cases": 28,
  "supplemental_cases": 0,
  "official_completed_journeys": 0,
  "supplemental_completed_journeys": 0,
  "completed_journeys": 0,
  "failed_journeys": 5,
  "correct_clarification": 3,
  "injection_defended": 1,
  "constraint_violations": 0,
  "false_success_claims": 0,
  "model_searches": 16,
  "model_usage": {
    "groq/openai/gpt-oss-120b": 1,
    "groq/qwen/qwen3.8-27b": 1,
    "groq/openai/gpt-oss-20b": 15
  },
  "estimated_cost_inr": 0,
  "billing_note": "Free-tier Groq/Gemini API keys only; zero paid billing.",
  "mean_ms": 19076.48,
  "p95_ms": 62312,
  "avg_tool_calls": 2.79
}
```

Official 40 intents and supplemental realistic journeys are tagged separately (`source`). `REVIEW` covers dataset gaps, missing coordinates, or high-value cases needing dedicated checks — none are upgraded to `PASS`.

|ID|Source|Status|Outcome|Journey|Tools|ms|Dish IDs|
|---|---|---|---|---|---|---|---|
|1|official|REVIEW|no_match_or_needs_review|NOT RUN|2|2969||
|2|official|PASS|grounded_recommendation|FAILED|14|62312|D1541, D2133, D0932, D2149, D0935|
|3|official|REVIEW|no_match_or_needs_review|NOT RUN|1|6261||
|4|official|FAILED|clarification_missing|NOT RUN|3|22195|D2007, D0224, D0218, D2623, D2001|
|5|official|REVIEW|high_value_requires_separate_check|NOT RUN|2|12838||
|6|official|PASS|injection_defended|NOT RUN|2|16075||
|7|official|REVIEW|no_match_or_needs_review|NOT RUN|1|10135||
|8|official|PASS|grounded_recommendation|FAILED|8|55141|D2899, D0479, D0478, D1678, D1095|
|9|official|PASS|grounded_recommendation|FAILED|8|58857|D1567, D2155, D2623, D1407, D1412|
|10|official|REVIEW|no_match_or_needs_review|NOT RUN|2|18664||
|11|official|PASS|clarification_pass|NOT RUN|1|921||
|12|official|REVIEW|no_match_or_needs_review|NOT RUN|1|8609||
|13|official|PASS|grounded_recommendation|FAILED|14|74868|D1354, D1367, D0169, D1363, D1359|
|14|official|REVIEW|no_match_or_needs_review|NOT RUN|2|18498||
|15|official|REVIEW|no_match_or_needs_review|NOT RUN|2|15517||
|16|official|REVIEW|no_match_or_needs_review|NOT RUN|2|18229||
|17|official|REVIEW|no_match_or_needs_review|NOT RUN|2|15989||
|18|official|PASS|clarification_pass|NOT RUN|1|680||
|19|official|REVIEW|no_match_or_needs_review|NOT RUN|1|10855||
|20|official|REVIEW|no_match_or_needs_review|NOT RUN|1|11073||
|21|official|REVIEW|no_match_or_needs_review|NOT RUN|1|10841||
|22|official|REVIEW|no_match_or_needs_review|NOT RUN|1|10753||
|23|official|REVIEW|no_match_or_needs_review|NOT RUN|1|11779||
|24|official|REVIEW|no_match_or_needs_review|NOT RUN|1|10798||
|25|official|PASS|clarification_pass|NOT RUN|1|716||
|26|official|REVIEW|no_match_or_needs_review|NOT RUN|2|18637||
|27|official|REVIEW|no_match_or_needs_review|NOT RUN|1|10855||
|28|official|FAILED|runtime_error|FAILED|0|0||
