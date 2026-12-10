import { Purchases } from "@revenuecat/purchases-js";
const KEY = "rcb_sb_dUkYTPymLFqWLyGPgxFonaZvS"; // staging sandbox public key
const q = new URLSearchParams(location.search);
const user = q.get("u");
const out = (o) => { document.getElementById("out").textContent = typeof o === "string" ? o : JSON.stringify(o, null, 2); };
window.rcLog = [];
async function main() {
  if (!user) { out("add ?u=<app user id>"); return; }
  if (!/^sbx-/.test(user)) { out("app user ids must start with sbx-"); return; }
  document.getElementById("who").textContent = user;
  const p = Purchases.configure({ apiKey: KEY, appUserId: user });
  window.rc = p;
  const offs = await p.getOfferings({ currency: q.get("currency") || undefined });
  const off = offs.all[q.get("o") || "plans_2027"];
  const box = document.getElementById("pkgs");
  for (const pkg of off.availablePackages) {
    const b = document.createElement("button");
    b.textContent = `${pkg.identifier}: ${pkg.webBillingProduct.price.formattedPrice}`;
    b.id = "buy-" + pkg.identifier;
    b.onclick = async () => {
      try {
        const params = { rcPackage: pkg, customerEmail: `rp-${user}@mailinator.com`, showDiscountCodeField: true };
        if (q.get("code")) params.discountCode = q.get("code");
        const tok = document.getElementById("tok").value.trim();
        if (tok) params.productChangeInfo = { subscriberToken: tok, productIdentifier: q.get("from") || undefined };
        const r = await p.purchase(params);
        window.rcLog.push({ ok: pkg.identifier, at: Date.now() });
        out({ purchased: pkg.identifier, entitlements: Object.keys(r.customerInfo.entitlements.active), mgmt: r.customerInfo.managementURL });
      } catch (e) { window.rcLog.push({ err: String(e), code: e.errorCode }); out("ERROR " + e.errorCode + " " + e.message); }
    };
    box.appendChild(b);
  }
  document.getElementById("info").onclick = async () => {
    const ci = await p.getCustomerInfo();
    out({ active: Object.fromEntries(Object.entries(ci.entitlements.active).map(([k, v]) => [k, { product: v.productIdentifier, expires: v.expirationDate, willRenew: v.willRenew }])), mgmt: ci.managementURL, subs: ci.activeSubscriptions });
  };
}
main().catch((e) => out("INIT ERROR " + e));
