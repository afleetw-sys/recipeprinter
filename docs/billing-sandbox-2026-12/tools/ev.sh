#!/bin/bash
# ev.sh <app_user_id> : save RC customer state + staging webhook log lines
D=$(dirname $0); U=$1; O=$D/ev/$U-$(date +%H%M%S); mkdir -p $O
for p in "" /active_entitlements /subscriptions /purchases; do $D/rc.sh GET "/customers/$U$p" > $O/rc${p//\//_}.json; done
gcloud logging read "resource.labels.function_name=recipePrinterRevenueCatWebhook OR resource.labels.service_name=reciperinterrevenuecatwebhook OR textPayload:\"$U\" OR jsonPayload.message:\"$U\"" --project recipeprinter-staging --freshness=3h --limit=50 --format=json > $O/logs.json 2>/dev/null
python3 - $O <<'PY'
import json,sys,os
o=sys.argv[1]
def L(n):
  try: return json.load(open(os.path.join(o,n)))
  except Exception as e: return {}
ae=L('rc_active_entitlements.json'); print('ENTITLEMENTS', [(e.get('entitlement_id'),e.get('expires_at')) for e in ae.get('items',[])])
for s in L('rc_subscriptions.json').get('items',[]):
  print('SUB', s.get('id'), s.get('product_id'), s.get('status'), 'auto_renew', s.get('auto_renewal_status'), 'ends', s.get('current_period_ends_at'), 'pending', s.get('pending_changes'), 'gives', [e.get('entitlement_id') if isinstance(e,dict) else e for e in (s.get('entitlements') or {}).get('items',[])])
for p in L('rc_purchases.json').get('items',[]): print('PURCHASE', p.get('product_id'), p.get('status'), p.get('revenue_in_usd'))
c=L('rc.json'); print('CUSTOMER', c.get('id'), 'last_seen', c.get('last_seen_at'), c.get('message',''))
logs=L('logs.json') or []
print('LOG LINES', len(logs))
for l in logs[:15]: print('  ', l.get('timestamp'), str(l.get('textPayload') or l.get('jsonPayload'))[:300])
PY
echo "saved $O"
