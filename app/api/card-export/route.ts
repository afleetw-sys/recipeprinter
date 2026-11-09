import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { planCardExport } from "@/lib/server/cardExport";
import { bearerToken, checkIdToken } from "@/lib/server/cookbookAccess";
import { activeEntitlements, anonymousEntitlements, isAnonymousCustomerId } from "@/lib/server/printPass";
import { callerKey, rateLimit } from "@/lib/server/rateLimit";
import { jsonError, renderExport, rendererConfig } from "@/lib/server/renderExport";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * Recipe cards as a file: PDF, PNG or JPG.
 *
 * The same renderer and the same `/export` page as a cookbook's PDF
 * (docs/cookbook-pdf-export.md), so the file matches the preview. What differs
 * is who may ask. A cookbook export proves a purchase; this is open to
 * everyone, signed in or not, because printing a card is free. What it checks
 * instead is the three Pro locks a print sits behind (`planCardExport`), from
 * the caller's own entitlements: an account's ID token, or signed out, the
 * anonymous RevenueCat id a purchase belongs to. With neither, the caller is
 * on the free plan.
 *
 * Every render starts a Chromium on our bill, so the limit is per caller and
 * tighter than a page load would need.
 */

const LIMIT = 12;
const WINDOW_MS = 10 * 60 * 1000;
/** Cards are text and photo URLs. Past this it is not a deck of cards. */
const MAX_BODY_BYTES = 4_000_000;

/**
 * What the caller owns. `null` when it could not be read, which is not the
 * same as owning nothing: a subscriber must not be shown a paywall because a
 * lookup failed.
 */
async function callerEntitlements(request: Request, customerId: unknown): Promise<string[] | null> {
  const idToken = bearerToken(request);
  try {
    if (idToken) {
      const check = await checkIdToken(idToken);
      if (!check.ok) return check.kind === "unavailable" ? null : [];
      return (await activeEntitlements(check.uid, idToken)).ent;
    }
    if (isAnonymousCustomerId(customerId)) return (await anonymousEntitlements(customerId)).ent;
    return [];
  } catch (error) {
    console.warn("card-export: could not read entitlements", error);
    return null;
  }
}

export async function POST(request: Request) {
  const requestId = randomUUID();
  const limit = rateLimit(`card-export:${callerKey(request)}`, LIMIT, WINDOW_MS);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "That's a lot of downloads at once. Wait a moment and try again." },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
    );
  }

  const config = rendererConfig();
  if (!config) return jsonError("Downloads aren't configured on this deployment.", 503);

  let body: unknown;
  try {
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) return jsonError("That's too much for one download.", 413);
    body = JSON.parse(raw);
  } catch {
    return jsonError("Malformed request.", 400);
  }

  const customerId = (body as { customerId?: unknown } | null)?.customerId;
  const entitlements = await callerEntitlements(request, customerId);
  // Planned as a free caller when the lookup failed: a free deck still
  // downloads, and only a deck that needs Pro has to be told to try again.
  const plan = planCardExport(body, entitlements ?? []);
  if (!plan.ok && plan.kind === "invalid") return jsonError(plan.error, 400);
  if (!plan.ok) {
    if (entitlements === null) {
      return jsonError("We couldn't confirm your plan just now. Try again in a moment.", 503);
    }
    return jsonError("This download needs RecipePrinter Pro.", 403, { needsPro: true, reasons: plan.reasons });
  }

  return renderExport({ payload: plan.payload, requestId, logPrefix: "card-export", config });
}
