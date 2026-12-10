"""Turns the raw RevenueCat activity downloads into ordered webhook fixtures.

Usage: python3 -I make-fixtures.py <raw-events-dir> <out.json>
Keeps the newest download per test customer, sorts each customer's events
oldest first, and rebuilds them in the shape RevenueCat POSTs to a webhook:
{"api_version": "1.0", "event": {...}}. Sandbox-only data: app user IDs are
the sbx- test customers and amounts are Stripe test-mode charges.
"""
import glob, json, os, re, sys

src, out = sys.argv[1], sys.argv[2]
EXPERIMENTS = {
    "sbx-e01-free-to-studio": "1. Free to Studio monthly",
    "sbx-e02-eur": "2 + 8 + 11 + 16. EUR purchase, deferred downgrade landing, second subscription, promotional Studio",
    "sbx-e03-studiotest": "3 + 9 + 15. Discount code, undone downgrade, failed renewal and recovery",
    "sbx-e04-pm-to-sm": "4 + 17. Pro monthly to Studio monthly, then renewal extended",
    "sbx-e05-pa-to-sm": "5 + 14. Pro annual to Studio monthly, then refund",
    "sbx-e06-pm-to-sa": "6 + 10. Pro monthly to Studio annual, then annual to monthly scheduled",
    "sbx-e07-sm-to-sa": "7 + 12 + 13. Studio monthly to annual, cancel, uncancel",
    "sbx-e18-gift": "18. Gift a Cookbook purchase",
}
DROP = {"metadata", "presented_offering_context", "app_id", "invoice_id"}
newest = {}
for f in glob.glob(os.path.join(src, "rcsbx-*.json")):
    m = re.match(r"rcsbx-(sbx-.+)-(\d+)\.json$", os.path.basename(f))
    if m and (m[1] not in newest or int(m[2]) > newest[m[1]][0]):
        newest[m[1]] = (int(m[2]), f)
fixtures = {}
for user, (_, f) in sorted(newest.items()):
    events = []
    for e in json.load(open(f)).get("events", []):
        body = {k: v for k, v in (e.get("body") or {}).items() if k not in DROP}
        body["type"] = (e.get("type") or "").removeprefix("PURCHASES_")
        body["id"] = e.get("uuid")
        events.append({"api_version": "1.0", "event": body})
    events.sort(key=lambda x: (x["event"].get("event_timestamp_ms") or 0))
    fixtures[user] = {"experiment": EXPERIMENTS.get(user, ""), "events": events}
json.dump(fixtures, open(out, "w"), indent=1, sort_keys=True)
print({u: len(v["events"]) for u, v in fixtures.items()})
