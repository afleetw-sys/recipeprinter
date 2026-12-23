import type { LinkedOffer } from "@/lib/linkedRecipeStore";
import type { QueueItem } from "@/types/recipe";

/** What the updates toast says: how much changed, and in which project. Null
    when there is nothing to offer. Cards nobody named go by their first
    recipe's name (`projectDisplayTitle`), which would read "Pie was updated in
    Pie", so those are "your recipe cards". */
export function linkedOfferMessage(
  offers: readonly LinkedOffer[],
  items: readonly QueueItem[],
  projectNames: Record<string, string>,
): string | null {
  if (offers.length === 0) return null;
  const titles = items.flatMap((item) => (item.recipe?.title ? [item.recipe.title] : []));
  const nameOf = (id: string | null) => {
    const name = id ? projectNames[id] : undefined;
    if (!name) return null;
    return titles.some((title) => name === title || name.startsWith(`${title} + `)) ? "your recipe cards" : name;
  };
  const sources = Array.from(new Set(offers.map((offer) => nameOf(offer.from))));
  const where = sources.length > 1 ? "other projects" : (sources[0] ?? "another project");
  if (offers.length > 1) return `${offers.length} recipes were updated in ${where}.`;
  const title = items.find((item) => item.id === offers[0]!.itemId)?.recipe?.title || "This recipe";
  return `${title} was updated in ${where}.`;
}
