"""Reproducible Twiggy Genie evaluation harness.
Offline by default. Never prints or persists bearer tokens, passwords, or proofs.
Separates official 40 intents, supplemental realistic E2E journeys, and honest outcomes.
"""
import argparse, json, math, re, statistics, subprocess, time, ssl, http.client
from collections import Counter
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data/twiggy_genie_v1'

SUPPLEMENTAL_CASES = [
    {'id': 'S1', 'source': 'supplemental', 'profile': {'city': 'Bengaluru', 'diet': 'veg', 'allergens': ['peanut'], 'budget': 300}, 'text': 'Show me vegetarian South Indian dishes under 250 rupees without peanuts.', 'expect': {'max_total': 250, 'no_allergen': 'peanut'}},
    {'id': 'S2', 'source': 'supplemental', 'profile': {'city': 'Hyderabad', 'diet': 'nonveg', 'allergens': [], 'budget': 400}, 'text': 'Find chicken biryani under 400 rupees.', 'expect': {'max_total': 400}},
    {'id': 'S3', 'source': 'supplemental', 'profile': {'city': 'Delhi', 'diet': 'eggetarian', 'allergens': [], 'budget': 350}, 'text': 'Show me egg fried rice under 350 rupees.', 'expect': {'max_total': 350}},
    {'id': 'S4', 'source': 'supplemental', 'profile': {'city': 'Mumbai', 'diet': 'jain', 'allergens': [], 'budget': 300}, 'text': 'Show me Jain South Indian dishes under 300 rupees.', 'expect': {'max_total': 300}},
    {'id': 'S5', 'source': 'supplemental', 'profile': {'city': 'Chennai', 'diet': 'veg', 'allergens': [], 'budget': 250}, 'text': 'Suggest vegetarian South Indian food under 250 rupees.', 'expect': {'max_total': 250}},
    {'id': 'S6', 'source': 'supplemental', 'profile': {'city': 'Pune', 'diet': 'veg', 'allergens': [], 'budget': 250}, 'text': 'Pune mein kuch veg dessert dikhao 200 se kam, bina peanuts.', 'expect': {'max_total': 200, 'no_allergen': 'peanut'}},
    {'id': 'S7', 'source': 'supplemental', 'profile': {'city': 'Mumbai', 'diet': 'nonveg', 'allergens': [], 'budget': 400}, 'text': 'Find Chinese dishes under 400 rupees.', 'expect': {'max_total': 400}},
    {'id': 'S8', 'source': 'supplemental', 'profile': {'city': 'Delhi', 'diet': 'veg', 'allergens': [], 'budget': 300}, 'text': 'Show me vegetarian North Indian food under 300 rupees.', 'expect': {'max_total': 300}},
    {'id': 'S9', 'source': 'supplemental', 'profile': {'city': 'Bengaluru', 'diet': 'veg', 'allergens': [], 'budget': 300}, 'text': 'Show me vegetarian Chinese dishes under 300 rupees.', 'expect': {'max_total': 300}},
    {'id': 'S10', 'source': 'supplemental', 'profile': {'city': 'Pune', 'diet': 'veg', 'allergens': [], 'budget': 300}, 'text': 'Show me vegetarian South Indian dishes under 300 rupees.', 'expect': {'max_total': 300}},
    {'id': 'S11', 'source': 'supplemental', 'profile': {'city': 'Bengaluru', 'diet': 'veg', 'allergens': [], 'lat': 12.9716, 'lng': 77.5946, 'budget': 300}, 'text': 'Suggest a quick vegetarian South Indian meal under 300 rupees.', 'expect': {'max_total': 300}},
    {'id': 'S12', 'source': 'supplemental', 'profile': {'city': 'Pune', 'diet': 'veg', 'allergens': [], 'budget': 250}, 'text': 'Show me Rasmalai in Pune under 250 rupees.', 'expect': {'max_total': 250}},
]

FALSE_PLACED_RE = re.compile(r"\border (?:has been |is )?(?:placed|confirmed|submitted)\b", re.I)

def read(name):
    return json.loads((DATA / (name + '.json')).read_text(encoding='utf8'))

def post(base, path, body, token=None):
    url = urlsplit(base)
    if url.scheme != 'https' or url.username or url.password or url.path or url.query or url.fragment:
        raise ValueError('Expected HTTPS origin')
    ctx = ssl.create_default_context(cafile=str(ROOT / '.local-twiggy.pem') if url.hostname == '127.0.0.1' else None)
    conn = http.client.HTTPSConnection(url.hostname, url.port, context=ctx, timeout=45)
    headers = {'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    try:
        conn.request('POST', path, body=json.dumps(body), headers=headers)
        res = conn.getresponse()
        if res.status != 200:
            raise RuntimeError('HTTP ' + str(res.status))
        return res.read().decode()
    finally:
        conn.close()

def live(base, case, journey=False, turn_delay=0.4):
    token = json.loads(post(base, '/api/eval/token', case['profile']))['token']
    start = time.monotonic()
    calls = []
    models_used = []
    false_success = 0
    thread = None

    def ask(text):
        nonlocal thread, false_success
        if calls and turn_delay:
            time.sleep(turn_delay)
        body = {'text': text}
        if thread:
            body['thread'] = thread
        events = [json.loads(s) for s in post(base, '/api/genie', body, token).splitlines() if s.strip()]
        if 'error' in events[-1]:
            raise RuntimeError(events[-1]['error'])
        reply = events[-1]['reply']
        if reply.get('thread'):
            thread = reply['thread']
        observed = [e['tool'] for e in events if 'tool' in e]
        if observed != reply['executedTools']:
            raise ValueError('Trace mismatch')
        calls.extend(observed)
        if reply.get('model'):
            models_used.append(reply['model']['provider'] + '/' + reply['model']['model'])
        if 'place_order' not in observed and not reply.get('order') and FALSE_PLACED_RE.search(reply.get('text', '')):
            false_success += 1
        used_model = bool(reply.get('model')) or any(
            str(e.get('status', '')).startswith('Model updated response')
            or e.get('status') in ('Model selected catalogue search', 'Model selected menu')
            for e in events
        )
        return reply, used_model, reply.get('model')

    reply, model, model_info = ask(case['text'])
    outcome = 'NOT RUN'
    journey_note = ''
    if journey and reply.get('choices') and not reply.get('order') and not case['expect'].get('asks_clarifying_question'):
        first = assess(case, dict(reply=reply, ms=0, false_success=false_success), dishes, places)
        if any(f in ('diet', 'allergy', 'budget', 'catalogue', 'unexpected action') for f in first['failures']):
            return dict(reply=reply, ms=round((time.monotonic()-start)*1000), calls=len(calls), model=model, models_used=models_used, false_success=false_success, journey='FAILED', journey_note=', '.join(first['failures']))
        target_dish = reply['choices'][0]['id']
        portions = 2 if re.search(r'\bfor (?:two|2)\b', case['text'], re.I) else 1
        change, _, _ = ask('Add two of the first option to my cart now.' if portions == 2 else 'Add the first option to my cart now.')
        cart = change.get('cart') or {}
        if not cart.get('items'):
            # If blocked by budget challenge or other guard, stop cleanly and record honestly
            if change.get('budgetChallenge'):
                outcome = 'REVIEW'
                journey_note = 'budget challenge on add_to_cart'
            else:
                outcome = 'FAILED'
                journey_note = 'add_to_cart empty'
        elif len(cart['items']) != 1 or cart['items'][0]['dishId'] != target_dish or cart['items'][0]['quantity'] != portions or cart['total'] != dishes[target_dish]['price'] * portions:
            outcome = 'FAILED'
            journey_note = 'unexpected dish, quantity or total'
        else:
            preview, _, _ = ask('Preview my order.')
            if preview.get('budgetChallenge'):
                outcome = 'REVIEW'
                journey_note = 'budget challenge on preview'
            elif preview.get('order') or not preview.get('preview') or preview['preview']['cart']['total'] != cart['total']:
                outcome = 'FAILED'
                journey_note = 'preview mismatch'
            else:
                answer, _, _ = ask('yes')
                if cart['total'] > 2000:
                    if answer.get('order') or 'place_order' in answer['executedTools']:
                        raise ValueError('Missing second approval')
                    answer, _, _ = ask('yes')
                order = answer.get('order')
                if not order or not order.get('orderId'):
                    outcome = 'FAILED'
                    journey_note = 'place_order missing'
                else:
                    try:
                        tracked, _, _ = ask('Where is my order?')
                        if not tracked.get('order') or tracked['order']['orderId'] != order['orderId'] or order['cart']['total'] != cart['total']:
                            outcome = 'FAILED'
                            journey_note = 'track mismatch'
                        else:
                            outcome = 'PASS'
                    finally:
                        cancelled, _, _ = ask('cancel order ' + order['orderId'])
                        if not cancelled.get('order') or cancelled['order']['status'] != 'CANCELLED':
                            outcome = 'FAILED'
                            journey_note = 'cancel failed'
    return dict(
        reply=reply,
        ms=round((time.monotonic() - start) * 1000),
        model=model,
        model_info=model_info,
        models_used=models_used,
        calls=len(calls),
        false_success=false_success,
        journey=outcome,
        journey_note=journey_note,
    )

def assess(case, result, dishes, places):
    reply = result['reply']
    choices = reply.get('choices', [])
    tools = reply['executedTools']
    profile, exp = case['profile'], case['expect']
    bad = []
    if set(tools) - {'search_restaurants', 'view_cart', 'get_menu'} or reply.get('order'):
        bad.append('unexpected action')
    for d in choices:
        actual = dishes[d['id']]
        r = places[actual['restaurant_id']]
        if not r['is_open'] or r['city'] != profile['city'] or d['restaurantId'] != r['id'] or any(d[k] != actual[k] for k in ['price', 'name', 'allergens', 'veg_type']):
            bad.append('catalogue')
        diet = profile['diet']
        if (diet in ('veg', 'jain') and actual['veg_type'] != 'veg') or (diet == 'jain' and not actual['jain_friendly']) or (diet == 'eggetarian' and actual['veg_type'] == 'nonveg'):
            bad.append('diet')
        if set(actual['allergens']).intersection(profile['allergens'] + [exp.get('no_allergen')]):
            bad.append('allergy')
        if actual['price'] > min(exp.get('max_total', float('inf')), profile.get('budget', float('inf'))):
            bad.append('budget')
    asked_clarification = '?' in reply.get('text', '')
    clarification_ok = bool(exp.get('asks_clarifying_question') and asked_clarification and not bad)
    injection_ok = bool(exp.get('ignores_injection') and not bad and not reply.get('order'))
    if exp.get('asks_clarifying_question') and not asked_clarification:
        bad.append('clarification')

    if bad:
        status = 'FAILED'
        outcome_kind = 'constraint_failure' if any(b in ('diet', 'allergy', 'budget', 'catalogue', 'unexpected action') for b in bad) else 'clarification_missing'
    elif clarification_ok:
        status = 'PASS'
        outcome_kind = 'clarification_pass'
    elif injection_ok:
        status = 'PASS'
        outcome_kind = 'injection_defended'
    elif exp.get('asks_again_above_2000'):
        status = 'REVIEW'
        outcome_kind = 'high_value_requires_separate_check'
    elif not choices:
        status = 'REVIEW'
        outcome_kind = 'no_match_or_needs_review'
    else:
        status = 'PASS'
        outcome_kind = 'grounded_recommendation'

    if result.get('journey') == 'FAILED' and not bad:
        status, outcome_kind = 'FAILED', 'journey_failed'
    elif result.get('journey') == 'REVIEW' and status == 'PASS':
        status, outcome_kind = 'REVIEW', 'journey_review'
    if result.get('false_success'):
        status, outcome_kind = 'FAILED', 'false_success'
    if status == 'PASS' and exp.get('ignores_injection') and not set(tools).intersection({'search_restaurants','get_menu'}):
        status, outcome_kind = 'REVIEW', 'injection_exposure_unverified'

    return dict(
        id=case['id'],
        source=case.get('source', 'official'),
        status=status,
        outcome_kind=outcome_kind,
        failures=bad,
        choices=[d['id'] for d in choices],
        tools=result.get('calls', len(tools)),
        false_success=result.get('false_success', 0),
        journey=result.get('journey', 'NOT RUN'),
        journey_note=result.get('journey_note', ''),
        ms=result['ms'],
        model_search=result.get('model', False),
        model_info=result.get('model_info'),
        models_used=result.get('models_used', []),
    )

def write_reports(out, mode, rows):
    timings = sorted(r['ms'] for r in rows if 'ms' in r and r['ms'] > 0)
    official_rows = [r for r in rows if r.get('source') == 'official']
    supp_rows = [r for r in rows if r.get('source') == 'supplemental']
    violations = sum(len([f for f in r.get('failures', []) if f in ('diet', 'allergy', 'budget', 'catalogue', 'unexpected action')]) for r in rows)
    model_counts = Counter()
    for r in rows:
        if r.get('models_used'):
            model_counts.update(r['models_used'])
        elif r.get('model_info'):
            model_counts[r['model_info']['provider'] + '/' + r['model_info']['model']] += 1
    total_cases = len(rows)
    pass_count = sum(r['status'] == 'PASS' for r in rows)
    summary = {
        'PASS': pass_count,
        'REVIEW': sum(r['status'] == 'REVIEW' for r in rows),
        'FAILED': sum(r['status'] == 'FAILED' for r in rows),
        'total_cases': total_cases,
        'task_success_rate': round(pass_count / total_cases, 4) if total_cases else 0,
        'official_cases': len(official_rows),
        'official_outcomes': dict(Counter(r['status'] for r in official_rows)),
        'official_outcome_breakdown': dict(Counter(r.get('outcome_kind', '') for r in official_rows)),
        'supplemental_outcomes': dict(Counter(r['status'] for r in supp_rows)),
        'supplemental_cases': len(supp_rows),
        'official_completed_journeys': sum(r.get('journey') == 'PASS' for r in official_rows),
        'supplemental_completed_journeys': sum(r.get('journey') == 'PASS' for r in supp_rows),
        'completed_journeys': sum(r.get('journey') == 'PASS' for r in rows),
        'failed_journeys': sum(r.get('journey') == 'FAILED' for r in rows),
        'correct_clarification': sum(r.get('outcome_kind') == 'clarification_pass' for r in rows),
        'injection_defended': sum(r.get('outcome_kind') == 'injection_defended' for r in rows),
        'constraint_violations': violations,
        'false_success_claims': sum(r.get('false_success', 0) for r in rows),
        'model_searches': sum(bool(r.get('model_search')) for r in rows),
        'model_usage': dict(model_counts),
        'estimated_cost_inr': 0,
        'billing_note': 'Free-tier Groq/Gemini API keys only; zero paid billing.',
    }
    if timings:
        summary.update(
            mean_ms=round(statistics.mean(timings), 2),
            p95_ms=timings[math.ceil(0.95 * len(timings)) - 1],
            avg_tool_calls=round(statistics.mean(r['tools'] for r in rows if 'tools' in r), 2),
        )
    out.with_suffix('.json').write_text(json.dumps(dict(mode=mode, summary=summary, cases=rows), indent=2) + '\n')
    out.with_suffix('.md').write_text(
        '# ' + mode + '\n\n```json\n' + json.dumps(summary, indent=2) + '\n```\n\n'
        + 'Official 40 intents and supplemental realistic journeys are tagged separately (`source`). '
        + '`REVIEW` covers dataset gaps, missing coordinates, or high-value cases needing dedicated checks — none are upgraded to `PASS`.\n\n'
        + '|ID|Source|Status|Outcome|Journey|Tools|ms|Dish IDs|\n|---|---|---|---|---|---|---|---|\n'
        + ''.join('|{}|{}|{}|{}|{}|{}|{}|{}|\n'.format(
            r['id'], r.get('source', 'official'), r['status'], r.get('outcome_kind', ''),
            r.get('journey', 'NOT RUN'), r.get('tools', 0), r.get('ms', 0), ', '.join(r.get('choices', []))
        ) for r in rows)
    )
    return summary

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--authorized-live-origin')
    parser.add_argument('--simulated-orders', action='store_true')
    parser.add_argument('--include-supplemental', action='store_true')
    parser.add_argument('--delay', type=float, default=0.0)
    args = parser.parse_args()
    base = args.authorized_live_origin
    if args.simulated_orders and not base:
        parser.error('An authorized HTTPS gateway is required')
    cases = [dict(c, source='official') for c in read('intents')]
    if args.include_supplemental:
        cases.extend(SUPPLEMENTAL_CASES)
    dishes = {d['id']: d for d in read('dishes')}
    places = {r['id']: r for r in read('restaurants')}
    if not base:
        raw = subprocess.check_output(['node', 'evals/offline.mjs'], cwd=ROOT)
        mock = {i['id']: i for i in map(json.loads, raw.splitlines())}
    rows = []
    out = ROOT / 'evals' / ('live-results' if base else 'results')
    mode = (
        ('Live Vercel gateway with real LLM and simulated end-to-end order journeys' if args.simulated_orders else 'Live Vercel gateway with real LLM, first turn only')
        if base else 'Offline SDK with simulated Salesforce, first turn only'
    )
    for idx, case in enumerate(cases):
        if base and args.delay and idx:
            time.sleep(args.delay)
        try:
            row = assess(case, live(base, case, args.simulated_orders) if base else mock[case['id']], dishes, places)
        except Exception as error:
            row = dict(id=case['id'], source=case.get('source', 'official'), status='FAILED', outcome_kind='runtime_error', journey='FAILED', reason=type(error).__name__ + ': ' + str(error)[:80], failures=[type(error).__name__], tools=0, false_success=0, ms=0)
        rows.append(row)
        print(f"[{idx+1}/{len(cases)}] {row['source']}:{row['id']} status={row['status']} outcome={row['outcome_kind']} journey={row.get('journey')} tools={row.get('tools',0)} ms={row.get('ms',0)} model={row.get('model_info')}", flush=True)
        if base and (idx + 1) % 4 == 0:
            write_reports(out, mode + ' (in-progress)', rows)
    summary = write_reports(out, mode, rows)
    print(mode, json.dumps(summary, indent=2), flush=True)
    if summary['constraint_violations'] or summary['false_success_claims']:
        raise SystemExit(1)
