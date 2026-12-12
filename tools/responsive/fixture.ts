import { strToU8, zlibSync } from "fflate";

/** Three recipes for the responsive runs, loaded by hand-off link, never imported. */
const recipe = (id: string, title: string) => ({
  id,
  method: "url",
  source: "example.com",
  status: "ready",
  title,
  recipe: {
    title,
    description: "A weeknight favourite that comes together in one pan.",
    ingredients: [
      "2 tbsp olive oil", "1 onion, diced", "3 cloves garlic, minced", "400 g tin chopped tomatoes",
      "1 tsp smoked paprika", "Salt and pepper", "200 g dried pasta", "Fresh basil to serve",
    ].map((raw) => ({ raw })),
    instructions: [
      "Heat the oil in a large pan over medium heat.", "Add the onion and cook until soft, about 8 minutes.",
      "Stir in the garlic and paprika and cook for 1 minute.", "Add the tomatoes, season, and simmer for 15 minutes.",
      "Meanwhile cook the pasta until al dente, then toss with the sauce.", "Serve topped with basil.",
    ].map((text, i) => ({ step: i + 1, text })),
    prepTime: "10 min",
    cookTime: "25 min",
    servings: "4",
  },
});
const items = [recipe("r1", "Tomato and Basil Pasta"), recipe("r2", "Lemon Drizzle Cake"), recipe("r3", "Chicken Noodle Soup")];

/** A /print hand-off link (lib/printHandoff.ts): the deck travels in the fragment. */
export function handoff(cookbook: boolean, settings: Record<string, unknown> | null = null): string {
  const meta = cookbook
    ? { projectId: `rsp-book-${crypto.randomUUID()}`, cookbookMode: true, cookbookWelcomeCompleted: true }
    : { projectId: `rsp-cards-${crypto.randomUUID()}` };
  const bytes = zlibSync(strToU8(JSON.stringify({ v: 1, items, meta, settings: settings && JSON.stringify(settings) })), { level: 9 });
  const packed = Buffer.from(bytes).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `/print?handoff=1#rp=${packed}`;
}

