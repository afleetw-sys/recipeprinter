#!/bin/bash
# portal.sh <app_user_id> : one-time authenticated Customer Portal URL for the customer's newest active subscription
D=$(dirname $0)
S=$($D/rc.sh GET "/customers/$1/subscriptions" | python3 -c "import json,sys;it=[s for s in json.load(sys.stdin)['items'] if s['status'] in('active','trialing','in_grace_period','in_billing_retry')];it.sort(key=lambda s:s.get('starts_at',0));print(it[-1]['id'] if it else '')")
[ -z "$S" ] && { echo "no active sub"; exit 1; }
$D/rc.sh GET /subscriptions/$S/authenticated_management_url | python3 -c "import json,sys;print(json.load(sys.stdin)['management_url'])"
