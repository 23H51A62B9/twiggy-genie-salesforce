"""Requires explicit permission to issue fresh Salesforce evaluation profiles."""
import argparse, sys, json
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'evals'))
from run_evals import post
parser=argparse.ArgumentParser()
parser.add_argument('--authorized-live-origin',required=True)
base=parser.parse_args().authorized_live_origin
profile={'city':'Pune','diet':'veg','allergens':[],'budget':150}
def issue():
    response=json.loads(post(base,'/api/eval/token',profile))
    assert set(response)=={'token'}
    return response['token']
def rpc(token,method,**params):
    payload={'jsonrpc':'2.0','id':1,'method':method,'params':params}
    return json.loads(post(base,'/mcp',payload,token))['result']
a,b=issue(),issue()
assert a!=b
for token in (None,'0'*64):
    try:
        rpc(token,'tools/list')
        raise AssertionError('Unauthorized MCP access')
    except RuntimeError as exc:
        assert str(exc)=='HTTP 401'
tools=rpc(a,'tools/list')['tools']
assert len(tools)==8 and {t['name'] for t in tools}==set('search_restaurants get_menu add_to_cart view_cart preview_order place_order track_order cancel_order'.split())
def call(token,name,**args):
    return rpc(token,'tools/call',name=name,arguments=args)['structuredContent']
assert any(r['id']=='R023' for r in call(a,'search_restaurants',query='Peanut Chikki (Large)')['restaurants'])
assert any(d['id']=='D0558' and d['price']==100 for d in call(a,'get_menu',restaurantId='R023')['dishes'])
assert call(a,'add_to_cart',restaurantId='R023',dishId='D0558',quantity=1)['total']==100
assert call(b,'view_cart')['total']==0
preview=call(a,'preview_order')
assert preview['cart']['total']==100
order=call(a,'place_order',confirmation_id=preview['confirmation_id'])
try:
    assert rpc(a,'tools/call',name='place_order',arguments={'confirmation_id':preview['confirmation_id']})['isError']
    assert call(a,'track_order',orderId=order['orderId'])['status']=='PLACED'
finally:
    cancelled=call(a,'cancel_order',orderId=order['orderId'])
    assert cancelled['status']=='CANCELLED'
print('Eight tools, isolation, replay and cancellation passed')
