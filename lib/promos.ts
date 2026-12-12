/**
 * Time-limited promo banners on SEO landing pages.
 *
 * The server decides whether a banner is in the HTML (`activePromoFor`), so it
 * drops out of the page on its own once `endsAt` passes; app/[slug]/page.tsx
 * revalidates hourly for that reason. The banner also hides itself in the
 * browser past `endsAt`, for a copy cached just before the end.
 *
 * Never put a promo in a title, description, answer block, FAQ or schema:
 * those are cached by search engines long after the offer ends.
 *
 * `enabled` stays false until checkout accepts the code, so a page never
 * promises a code that doesn't work.
 */
export type Promo = {
  id: string;
  enabled: boolean;
  /** Landing page slugs that show it. No other page does. */
  slugs: string[];
  /** The whole banner sentence. `linkPhrase` must appear in it exactly. */
  text: string;
  /** Words in `text` that copy the code when clicked (bold, no underline). */
  linkPhrase: string;
  /** The discount code, added to the link as `?code=` for checkout. */
  code: string;
  /** When it stops showing, as an absolute instant (ISO 8601 with offset). */
  endsAt: string;
};

export const PROMOS: Promo[] = [
  {
    id: "from-paprika-2026",
    // Dropped with Studio (Amelia, 2026-12-11): the code is deactivated in
    // RevenueCat when Studio goes live, so the banner goes with this release.
    enabled: false,
    slugs: ["paprika-to-cookbook", "print-paprika-recipes"],
    text: "Coming from Paprika? Use code FROMPAPRIKA for 25% off your cookbook through Dec 13.",
    linkPhrase: "FROMPAPRIKA",
    code: "FROMPAPRIKA",
    // 2026-12-14T00:00 America/Indianapolis. Indiana is on EST (UTC-5) in
    // December, so the banner is gone from the start of Dec 14 there.
    endsAt: "2026-12-14T00:00:00-05:00",
  },
];

/** The promo `slug` shows at `now`, if any. */
export function activePromoFor(slug: string, now: Date = new Date()): Promo | null {
  return (
    PROMOS.find(
      (promo) => promo.enabled && promo.slugs.includes(slug) && now.getTime() < Date.parse(promo.endsAt),
    ) ?? null
  );
}
