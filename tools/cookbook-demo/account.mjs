// A Studio member to record as, made in the local emulators only (never a real
// account, never RevenueCat): an Auth emulator user plus the entitlement
// mirror CookPilot's webhook would write, as e2e/account.ts does for Pro. The
// demo shows the designer a Studio member uses, with nothing locked.
// Ports are the ones the dev server was started with (DEMO_AUTH / DEMO_FIRESTORE).
const AUTH = `http://127.0.0.1:${process.env.DEMO_AUTH || 9197}/identitytoolkit.googleapis.com/v1`;
const FIRESTORE = `http://127.0.0.1:${process.env.DEMO_FIRESTORE || 8181}/v1/projects/demo-recipeprinter/databases/(default)/documents`;
const AS_OWNER = { Authorization: "Bearer owner", "Content-Type": "application/json" };

export async function studioMember() {
  const email = `cookbook-demo-${Date.now()}@example.test`;
  const password = `demo-${crypto.randomUUID()}`;
  const signUp = await fetch(`${AUTH}/accounts:signUp?key=demo-key`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  if (!signUp.ok) throw new Error(`emulator sign-up failed: ${signUp.status}`);
  const { localId: uid } = await signUp.json();
  const now = Date.now();
  const entitlement = (product) => ({ mapValue: { fields: {
    active: { booleanValue: true },
    expiresAt: { timestampValue: new Date(now + 30 * 86_400_000).toISOString() },
    productIdentifier: { stringValue: product },
    willRenew: { booleanValue: true },
  } } });
  const write = await fetch(`${FIRESTORE}/products/recipePrinter/users/${uid}`, {
    method: "PATCH", headers: AS_OWNER,
    body: JSON.stringify({ fields: {
      recipePrinterRevenueCatSyncedAt: { timestampValue: new Date(now).toISOString() },
      anotherRecipePromptSeenAt: { timestampValue: new Date(now).toISOString() },
      recipePrinterEntitlements: { mapValue: { fields: {
        studio: entitlement("studio_monthly"),
      } } },
    } }),
  });
  if (!write.ok) throw new Error(`emulator entitlement write failed: ${write.status}`);
  return { email, password, uid };
}
