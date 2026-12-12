import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { giftCardQrDataUrl, giftCardRecipe, normalizeGiftCardDesign } from "@/lib/giftCard";
import { giftUrl, normalizeGiftCode, type GiftKind } from "@/lib/giftProduct";
import { callerKey, rateLimit } from "@/lib/server/rateLimit";
import { jsonError, renderExport, rendererConfig } from "@/lib/server/renderExport";
import type { ExportPayload } from "@/types/export";

export const runtime = "nodejs";
export const maxDuration = 120;

/**
 * A gift's card as a file: a PDF to print at home, or a PNG or JPG to text.
 *
 * The same renderer as `/api/card-export`, but nothing of the card comes from
 * the browser except the gift's own fields: the design is RecipePrinter's
 * (components/gift/GiftCardDesign) and the words are `giftCardRecipe`'s.
 * That's why it needs no Pro check although the 4x6 size is Pro: it can only
 * ever draw a gift card, never someone's recipe.
 */

const LIMIT = 12;
const WINDOW_MS = 10 * 60 * 1000;
const OUTPUTS = ["pdf", "png", "jpg"] as const;
const KINDS: readonly GiftKind[] = ["cookbook", "pro_year", "studio_2mo"];

function origin(request: Request): string {
  const host = new URL(request.url).host;
  // Production cards always point at the real site; a local or preview build
  // points at itself so a test card's link opens where it was made.
  return /(^|\.)recipeprinter\.com$/.test(host) ? "https://recipeprinter.com" : new URL(request.url).origin;
}

export async function POST(request: Request) {
  const requestId = randomUUID();
  const limit = rateLimit(`gift-card:${callerKey(request)}`, LIMIT, WINDOW_MS);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "That's a lot of downloads at once. Wait a moment and try again." },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
    );
  }
  const config = rendererConfig();
  if (!config) return jsonError("Downloads aren't configured on this deployment.", 503);

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const output = OUTPUTS.find((candidate) => candidate === body?.output);
  const kind = KINDS.find((candidate) => candidate === body?.kind);
  if (!body || !output || !kind) return jsonError("Malformed request.", 400);
  const code = typeof body.code === "string" ? normalizeGiftCode(body.code) : null;

  const site = origin(request);
  const qr = code ? await giftCardQrDataUrl(giftUrl(code, site)) : undefined;
  const recipe = giftCardRecipe(
    {
      kind,
      code,
      toName: typeof body.toName === "string" ? body.toName : null,
      fromName: typeof body.fromName === "string" ? body.fromName : null,
      // One of RecipePrinter's own designs; anything else prints Classic.
      design: normalizeGiftCardDesign(body.design),
    },
    site,
    qr,
  );

  const payload: ExportPayload & { fileName: string } = {
    preset: "us-letter",
    output,
    fileName: `RecipePrinter-gift.${output}`,
    brandHidden: false,
    project: {
      id: "gift-card",
      kind: "printProject",
      createdAt: 0,
      updatedAt: 0,
      sections: [
        {
          id: "gift",
          title: "",
          items: [
            {
              id: "gift-card",
              method: "manual",
              addedAt: 0,
              source: "RecipePrinter",
              status: "ready",
              title: recipe.title,
              recipe,
            },
          ],
        },
      ],
      settings: {
        // The 6x4 page, but the gift card prints at 4.5x2.8in on it
        // (print.css, `.recipe-card--gift`). Not a size recipes can use.
        cardSize: "card-6x4",
        // Any theme: the gift face draws its own design over none of it.
        template: "classic",
        doubleSided: false,
        showPhoto: false,
        showSourceUrl: false,
        showDescription: true,
        showCutLines: true,
        cookbookMode: false,
      },
    },
  };
  return renderExport({ payload, requestId, logPrefix: "gift-card", config });
}
