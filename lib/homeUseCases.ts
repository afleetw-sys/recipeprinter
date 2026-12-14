import { CalendarIcon, HeartIcon, SparkleIcon, UsersIcon } from "@/components/icons";
import type { OverviewItem } from "@/components/seo/OverviewGrid";

/**
 * Ideas for what to make, three per homepage tab, as icon cards in the shared
 * OverviewGrid (Amelia, 2026-12-11). Real-life reasons to print, not import
 * methods, features or guide topics: two specific scenes people will
 * recognise, then one that says it's theirs to use however they like. Short
 * and plain, never a slogan (docs/voice.md). Icons, not photos: no photo we
 * had showed these uses as well as the words do.
 */
/** One heading on both tabs (Amelia, 2026-12-11). */
const HEADING = "How people use RecipePrinter";

export const HOME_USE_CASES: Record<"cards" | "cookbook", { heading: string; items: OverviewItem[] }> = {
  cards: {
    heading: HEADING,
    items: [
      {
        title: "Plan your weekly meals",
        body: "Print the week's recipes and keep them handy while you cook.",
        icon: CalendarIcon,
      },
      {
        title: "Share your favorite recipes",
        body: "Print recipe cards to share at potlucks, cookie exchanges or family gatherings.",
        icon: UsersIcon,
      },
      {
        title: "Make something of your own",
        body: "Fill a recipe box, start a recipe binder, put together a gift or get creative with your favorite recipes.",
        icon: SparkleIcon,
      },
    ],
  },
  cookbook: {
    heading: HEADING,
    items: [
      {
        title: "Family cookbooks",
        body: "Bring generations of family recipes together in one book.",
        icon: HeartIcon,
      },
      {
        title: "Cookbooks for friends",
        body: "Collect the recipes you've made together with friends or roommates.",
        icon: UsersIcon,
      },
      {
        title: "Whatever you want to make",
        body: "Your go-to dinners, a baking collection, a housewarming gift or something entirely your own.",
        icon: SparkleIcon,
      },
    ],
  },
};
