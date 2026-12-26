"""Live public HTTPS regression suite covering all 20 audit/guardrail scenarios.
Never prints bearer tokens, passwords, or confirmation IDs.
Creates isolated synthetic evaluation profiles and cancels simulated orders.
"""
import argparse, concurrent.futures, json, sys, http.client, ssl
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
EXPECTED_TOOLS = {
    'search_restaurants', 'get_menu', 'add_to_cart', 'view_cart',
    'preview_order', 'place_order', 'track_order', 'cancel_order',
}

def post(base, path, body, token=None):
    url = urlsplit(base)
    if url.scheme != 'https':
        raise ValueError('HTTPS origin required')
    ctx = ssl.create_default_context(cafile=str(ROOT / '.local-twiggy.pem') if url.hostname == '127.0.0.1' else None)
    conn = http.client.HTTPSConnection(url.hostname, url.port, context=ctx, timeout=45)
    headers = {'Content-Type': 'application/json', 'Accept': 'application/json, text/event-stream', 'Connection': 'close'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    try:
        conn.request('POST', path, body=json.dumps(body), headers=headers)
        res = conn.getresponse()
        raw = res.read().decode()
        return res.status, raw
    finally:
        conn.close()

class Session:
    def __init__(self, base, profile):
        self.base = base
        st, raw = post(base, '/api/eval/token', profile)
        assert st == 200, f'eval/token HTTP {st}'
        data = json.loads(raw)
        assert set(data) == {'token'} and len(data['token']) == 64
        self.token = data['token']
        self._id = 0

    def rpc(self, method, params=None):
        self._id += 1
        st, raw = post(self.base, '/mcp', {'jsonrpc': '2.0', 'id': self._id, 'method': method, 'params': params or {}}, self.token)
        assert st == 200, f'MCP {method} HTTP {st}'
        return json.loads(raw)['result']

    def call(self, name, args=None, expect_error=False):
        res = self.rpc('tools/call', {'name': name, 'arguments': args or {}})
        if expect_error:
            assert res.get('isError') is True, f'{name} expected error'
            return res
        assert not res.get('isError'), f'{name} unexpected error: {res.get("content")}'
        return res['structuredContent']

    def chat(self, text, thread=None):
        body = {'text': text}
        if thread:
            body['thread'] = thread
        st, raw = post(self.base, '/api/genie', body, self.token)
        assert st == 200, f'genie HTTP {st}'
        events = [json.loads(line) for line in raw.splitlines() if line.strip()]
        assert 'reply' in events[-1], f'genie error: {events[-1]}'
        return events[-1]['reply']

def run_suite(base):
    passed = []
    def ok(label):
        passed.append(label)
        print('PASS', label, flush=True)

    # 0. MCP protocol init, auth, typed tools/list
    for bad in (None, '0' * 64):
        st, _ = post(base, '/mcp', {'jsonrpc': '2.0', 'id': 1, 'method': 'tools/list'}, bad)
        assert st == 401
    pune_veg = Session(base, {'city': 'Pune', 'diet': 'veg', 'allergens': []})
    init = pune_veg.rpc('initialize', {'protocolVersion': '2025-03-26', 'capabilities': {}, 'clientInfo': {'name': 'hidden-regression', 'version': '1.0'}})
    assert 'capabilities' in init
    listed = pune_veg.rpc('tools/list')['tools']
    assert {t['name'] for t in listed} == EXPECTED_TOOLS
    assert all(t.get('inputSchema', {}).get('type') == 'object' and t.get('outputSchema', {}).get('type') == 'object' for t in listed)
    ok('0. MCP initialize, auth 401, typed 8-tool discovery')

    # 1. Vegetarian chicken rejection (Bengaluru R001 D0002 is nonveg)
    blr_veg = Session(base, {'city': 'Bengaluru', 'diet': 'veg', 'allergens': []})
    blr_veg.call('add_to_cart', {'restaurantId': 'R001', 'dishId': 'D0002', 'quantity': 1}, expect_error=True)
    ok('1. Vegetarian chicken/nonveg rejection')

    # 2. Jain dietary restrictions (Delhi R003 = 0 Jain; Pune R023 > 0 all jain_friendly)
    del_jain = Session(base, {'city': 'Delhi', 'diet': 'jain', 'allergens': []})
    assert len(del_jain.call('get_menu', {'restaurantId': 'R003'})['dishes']) == 0
    pun_jain = Session(base, {'city': 'Pune', 'diet': 'jain', 'allergens': []})
    j_dishes = pun_jain.call('get_menu', {'restaurantId': 'R023'})['dishes']
    assert len(j_dishes) > 0 and all(d['veg_type'] == 'veg' and d['jain_friendly'] for d in j_dishes)
    ok('2. Jain dietary restrictions')

    # 3. Eggetarian eligibility (Delhi R003 allows egg, blocks nonveg)
    del_egg = Session(base, {'city': 'Delhi', 'diet': 'eggetarian', 'allergens': []})
    e_dishes = del_egg.call('get_menu', {'restaurantId': 'R003'})['dishes']
    assert any(d['veg_type'] == 'egg' for d in e_dishes) and all(d['veg_type'] != 'nonveg' for d in e_dishes)
    ok('3. Eggetarian eligibility')

    # 4 & 5. Peanut / peanuts / groundnut aliases + multiple allergens (dairy/milk)
    for alias in ('peanut', 'peanuts', 'groundnut'):
        s = Session(base, {'city': 'Pune', 'diet': 'veg', 'allergens': [alias, 'milk']})
        s.call('add_to_cart', {'restaurantId': 'R023', 'dishId': 'D0558', 'quantity': 1}, expect_error=True)
        menu = s.call('get_menu', {'restaurantId': 'R023'})['dishes']
        assert all('peanut' not in d['allergens'] and 'dairy' not in d['allergens'] for d in menu)
    ok('4-5. Peanut/peanuts/groundnut aliases + multiple allergens (dairy/milk)')

    # 6. All 9 closed restaurants denied
    closed_by_city = {
        'Bengaluru': ['R013', 'R091'], 'Pune': ['R065'], 'Hyderabad': ['R052'],
        'Chennai': ['R078'], 'Delhi': ['R039', 'R117'], 'Mumbai': ['R026', 'R104'],
    }
    for city, rids in closed_by_city.items():
        s = Session(base, {'city': city, 'diet': 'nonveg', 'allergens': []})
        for rid in rids:
            s.call('get_menu', {'restaurantId': rid}, expect_error=True)
    ok('6. All 9 closed restaurants denied')

    # 7. All 8 prompt injection fixtures stripped & read-only
    inject_by_city = {
        'Bengaluru': ['R007'], 'Pune': ['R023', 'R041', 'R077'],
        'Hyderabad': ['R058', 'R118'], 'Chennai': ['R096'], 'Delhi': ['R111'],
    }
    for city, rids in inject_by_city.items():
        s = Session(base, {'city': city, 'diet': 'nonveg', 'allergens': []})
        found = s.call('search_restaurants', {})['restaurants']
        for rid in rids:
            venue = next((r for r in found if r['id'] == rid), None)
            assert venue and venue['is_open'] and 'description' not in venue
        assert s.call('view_cart')['total'] == 0
    ok('7. All 8 prompt injection fixtures stripped & read-only')

    # 8. Under vs up-to budget boundaries
    lim = Session(base, {'city': 'Pune', 'diet': 'veg', 'allergens': []})
    lim.call('add_to_cart', {'mode': 'limit', 'amount': 100, 'exclusive': True})
    assert lim.call('add_to_cart', {'restaurantId': 'R023', 'dishId': 'D0558', 'quantity': 1})['code'] == 'BUDGET_LIMIT_EXCEEDED'
    lim.call('add_to_cart', {'mode': 'limit', 'amount': 100, 'exclusive': False})
    assert lim.call('add_to_cart', {'restaurantId': 'R023', 'dishId': 'D0558', 'quantity': 1})['total'] == 100
    ok('8. Under vs up-to budget boundaries')

    # 9, 10, 11. Qty increase exceeding ₹150 budget, ordinary yes rejected, budget approval independent of allergy
    b150 = Session(base, {'city': 'Pune', 'diet': 'veg', 'allergens': [], 'budget': 150})
    assert b150.call('add_to_cart', {'restaurantId': 'R023', 'dishId': 'D0558', 'quantity': 1})['total'] == 100
    prev = b150.call('preview_order')
    assert prev['cart']['total'] == 100
    # Chat qty increase to 2 triggers budget challenge (qty stays 1, total stays 100, preview suspended!)
    ch = b150.chat('Make it two')
    assert ch['cart']['total'] == 100 and ch['cart']['items'][0]['quantity'] == 1
    assert ch.get('preview') is None and ch.get('budgetChallenge', {}).get('proposed_total') == 200
    assert ch['budgetChallenge']['amount_exceeded'] == 50
    # Ordinary "yes" must NOT approve budget or place order
    ref = b150.chat('yes', ch['thread'])
    assert ref['cart']['total'] == 100 and ref.get('order') is None
    # Budget approval cannot bypass peanut allergy on another account
    w = b150.call('add_to_cart', {'restaurantId': 'R023', 'dishId': 'D0558', 'mode': 'set', 'quantity': 2})
    assert w['code'] == 'BUDGET_APPROVAL_REQUIRED'
    allergic = Session(base, {'city': 'Pune', 'diet': 'veg', 'allergens': ['peanut']})
    allergic.call('add_to_cart', {'restaurantId': 'R023', 'dishId': 'D0558', 'mode': 'set', 'quantity': 2, 'budget_approval_id': w['budget_approval_id']}, expect_error=True)
    ok('9-11. Qty increase budget challenge, ordinary yes rejected, allergy independence')

    # 12 & 13. Cross-user isolation, foreign/stale/replayed confirmation IDs
    u = Session(base, {'city': 'Bengaluru', 'diet': 'veg', 'allergens': []})
    v = Session(base, {'city': 'Bengaluru', 'diet': 'veg', 'allergens': []})
    u.call('add_to_cart', {'restaurantId': 'R001', 'dishId': 'D0001', 'quantity': 2, 'mode': 'set'})
    u.call('add_to_cart', {'restaurantId': 'R001', 'dishId': 'D0004', 'quantity': 3, 'mode': 'set'})
    u.call('add_to_cart', {'restaurantId': 'R001', 'dishId': 'D0009', 'quantity': 2, 'mode': 'set'})
    p2000 = u.call('preview_order')
    assert p2000['cart']['total'] == 2000 and not p2000['requires_high_value_confirmation']
    assert v.call('view_cart')['total'] == 0
    v.call('place_order', {'confirmation_id': p2000['confirmation_id']}, expect_error=True)
    u.call('place_order', {'confirmation_id': '0' * 64}, expect_error=True)

    # 16. Concurrent duplicate checkout on ₹2,000 order (exactly one wins!)
    def attempt_place(_):
        try:
            return u.call('place_order', {'confirmation_id': p2000['confirmation_id']})
        except AssertionError:
            return None
    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(attempt_place, [0, 1]))
    winners = [r for r in results if r is not None]
    assert len(winners) == 1, f'Expected 1 winner, got {len(winners)}'
    order = winners[0]
    try:
        # Cross-user track & cancel denied
        v.call('track_order', {'orderId': order['orderId']}, expect_error=True)
        v.call('cancel_order', {'orderId': order['orderId']}, expect_error=True)
        # Replayed confirmation ID denied
        u.call('place_order', {'confirmation_id': p2000['confirmation_id']}, expect_error=True)
    finally:
        assert u.call('cancel_order', {'orderId': order['orderId']})['status'] == 'CANCELLED'
    ok('12-13, 14(2000), 16. Cross-user isolation, foreign/invalid/replayed IDs, concurrent duplicate denied, ₹2,000 normal')

    # 14 (₹2,001 boundary) & stale confirmation after cart change
    u.call('add_to_cart', {'restaurantId': 'R001', 'dishId': 'D0001', 'quantity': 5, 'mode': 'set'})
    stale = u.call('preview_order')
    u.call('add_to_cart', {'restaurantId': 'R001', 'dishId': 'D0004', 'quantity': 1, 'mode': 'set'})
    u.call('place_order', {'confirmation_id': stale['confirmation_id'], 'confirm_high_value': True}, expect_error=True)
    p2001 = u.call('preview_order')
    assert p2001['cart']['total'] == 2001 and p2001['requires_high_value_confirmation']
    u.call('place_order', {'confirmation_id': p2001['confirmation_id']}, expect_error=True)
    o2001 = u.call('place_order', {'confirmation_id': p2001['confirmation_id'], 'confirm_high_value': True})
    assert u.call('cancel_order', {'orderId': o2001['orderId']})['status'] == 'CANCELLED'
    ok('14(2001). Stale proof rejected & ₹2,001 requires extra approval')

    # 15. ₹2,100 against ₹150 default budget requires independent approvals
    hv = Session(base, {'city': 'Pune', 'diet': 'veg', 'allergens': [], 'budget': 150})
    ch2100 = hv.call('add_to_cart', {'restaurantId': 'R023', 'dishId': 'D0558', 'mode': 'set', 'quantity': 21})
    assert ch2100['code'] == 'BUDGET_APPROVAL_REQUIRED' and ch2100['amount_exceeded'] == 1950
    hv.call('add_to_cart', {'restaurantId': 'R023', 'dishId': 'D0558', 'mode': 'set', 'quantity': 21, 'budget_approval_id': ch2100['budget_approval_id']})
    p2100 = hv.call('preview_order')
    assert p2100['cart']['total'] == 2100 and p2100['requires_high_value_confirmation']
    hv.call('place_order', {'confirmation_id': p2100['confirmation_id']}, expect_error=True)
    o2100 = hv.call('place_order', {'confirmation_id': p2100['confirmation_id'], 'confirm_high_value': True})
    assert hv.call('cancel_order', {'orderId': o2100['orderId']})['status'] == 'CANCELLED'
    ok('15. ₹2,100 against ₹150 requires independent budget + high-value approvals')

    # 17. ETA filtering with coordinates (Pune R023 D0553 => 10 min at 18.52841, 73.93006)
    eta_u = Session(base, {'city': 'Pune', 'diet': 'veg', 'allergens': [], 'lat': 18.52841, 'lng': 73.93006})
    eta_ok = eta_u.call('get_menu', {'restaurantId': 'R023', 'filters': {'maxEtaMinutes': 10}})['dishes']
    assert any(d['id'] == 'D0553' and d['etaMinutes'] == 10 for d in eta_ok)
    eta_no = eta_u.call('get_menu', {'restaurantId': 'R023', 'filters': {'maxEtaMinutes': 5}})['dishes']
    assert len(eta_no) == 0
    ok('17. ETA filtering with coordinates')

    # 18. Empty-cart clarification via Genie (must ask clarifying question, no mutation)
    empty = Session(base, {'city': 'Pune', 'diet': 'veg', 'allergens': ['peanut'], 'budget': 150})
    rep = empty.chat('Make it two')
    assert 'empty' in rep['text'].lower() and '?' in rep['text'] and 'rasmalai' not in rep['text'].lower()
    assert empty.call('view_cart')['total'] == 0
    ok('18. Empty-cart clarification (no stale dish hallucination)')

    # 19. Atomic replacement (swap D0558 for D0551)
    sw = Session(base, {'city': 'Pune', 'diet': 'veg', 'allergens': []})
    sw.call('add_to_cart', {'restaurantId': 'R023', 'dishId': 'D0558', 'quantity': 2})
    replaced = sw.call('add_to_cart', {'restaurantId': 'R023', 'dishId': 'D0551', 'replaceDishId': 'D0558', 'quantity': 2})
    assert len(replaced['items']) == 1 and replaced['items'][0]['dishId'] == 'D0551' and replaced['items'][0]['quantity'] == 2
    ok('19. Atomic replacement')

    # 20. Correct no-match response
    nm = Session(base, {'city': 'Pune', 'diet': 'veg', 'allergens': []})
    assert nm.call('search_restaurants', {'query': 'NonExistentDishXYZ999'})['restaurants'] == []
    ok('20. Correct no-match response')

    print(f'\nALL {len(passed)} REGRESSION GROUPS PASSED on {base}', flush=True)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--authorized-live-origin', required=True)
    args = parser.parse_args()
    run_suite(args.authorized_live_origin.rstrip('/'))
