import { CalendarIcon, HeartIcon, HouseIcon, SparkleIcon, UsersIcon } from "@/components/icons";
import type { OverviewItem } from "@/components/seo/OverviewGrid";

/**
 * Ideas for what to make, three per homepage tab, as icon cards in the shared
 * OverviewGrid (Amelia, 2026-12-11). Real-life reasons to print, not import
 * methods, features or guide topics: two specific scenes people will
 * recognise, then one that says it's theirs to use however they like. Short
 * and plain, never a slogan (docs/voice.md). Icons, not photos: no photo we
 * had showed these uses as well as the words do.
 */
export const HOME_USE_CASES: Record<"cards" | "cookbook", { heading: string; items: OverviewItem[] }> = {
  cards: {
    heading: "Ideas for your recipe cards",
    items: [
      {
        title: "Plan the week's dinners",
        body: "Print the week's recipes on Sunday and keep them on the counter while you cook.",
        icon: CalendarIcon,
      },
      {
        title: "Bring the recipe along",
        body: "Set a card beside your dish at a potluck, or hand them out at a cookie exchange.",
        icon: UsersIcon,
      },
      {
        title: "Use them your way",
        body: "Fill a recipe box, tuck a few into a gift, or find a use that's all your own.",
        icon: SparkleIcon,
      },
    ],
  },
  cookbook: {
    heading: "Ideas for your cookbook",
    items: [
      {
        title: "A family cookbook",
        body: "Gather Grandma's cards and everyone's favorites into one book the whole family can keep.",
        icon: HeartIcon,
      },
      {
        title: "A first apartment cookbook",
        body: "The recipes they grew up on, for someone cooking on their own for the first time.",
        icon: HouseIcon,
      },
      {
        title: "Whatever you want to make",
        body: "Your go-to recipes, a baking book, a cookbook with friends. It's your book.",
        icon: SparkleIcon,
      },
    ],
  },
};
