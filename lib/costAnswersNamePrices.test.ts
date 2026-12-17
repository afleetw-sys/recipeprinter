import { describe, expect, it } from "vitest";
import * as seo from "@/lib/seo";
import { SEO_LANDING_PAGES } from "@/lib/seoLandingPages";

/**
 * A question about cost gets a price. "Downloading it is RecipePrinter Studio"
 * answered "How much does it cost to make the cookbook?" on the live site
 * (2026-12-13): it named the plan and never said what the plan costs.
 */

type Faq = { where: string; question: string; answer: string };

function collectFaqs(where: string, value: unknown, out: Faq[], depth = 0): void {
  if (!value || typeof value !== "object" || depth > 6) return;
  const v = value as Record<string, unknown>;
  if (typeof v.question === "string" && typeof v.answer === "string") {
    out.push({ where, question: v.question, answer: v.answer });
  }
  for (const child of Object.values(v)) collectFaqs(where, child, out, depth + 1);
}

const ASKS_COST =
  /how much (does|is|will)|\bcosts?\b|\bprice\b|^is [\w ]+ free\?$|^can i [\w ]+ for free\?$/i;
const NAMES_PAID_PLAN = /\b(Pro|Studio)\b|cookbook|binder|recipe book/i;
const HAS_PRICE = /\$⁠?\d/;

describe("cost questions", () => {
  it("name a price whenever the answer names a paid plan", () => {
    const faqs: Faq[] = [];
    for (const [name, value] of Object.entries(seo)) collectFaqs(`lib/seo ${name}`, value, faqs);
    for (const page of SEO_LANDING_PAGES) collectFaqs(`/${page.slug}`, page, faqs);

    const costFaqs = faqs.filter((f) => ASKS_COST.test(f.question) && NAMES_PAID_PLAN.test(f.answer));
    expect(costFaqs.length).toBeGreaterThan(10);

    const priceless = costFaqs.filter((f) => !HAS_PRICE.test(f.answer)).map((f) => `${f.where}: ${f.question}`);
    expect(priceless).toEqual([]);
  });
});
