import { HeartIcon, SparkleIcon, UsersIcon } from "@/components/icons";
import type { OverviewItem } from "@/components/seo/OverviewGrid";

/**
 * Ideas for what to make, three on the homepage's Cookbook tab, as icon cards in the shared
 * OverviewGrid (Amelia, 2026-12-11). Real-life reasons to print, not import
 * methods, features or guide topics: two specific scenes people will
 * recognise, then one that says it's theirs to use however they like. Short
 * and plain, never a slogan (docs/voice.md). Icons, not photos: no photo we
 * had showed these uses as well as the words do.
 */
/** The Cookbook tab's heading (Amelia, 2026-12-11). */
const HEADING = "How people use RecipePrinter";

export const HOME_USE_CASES: Record<"cookbook", { heading: string; items: OverviewItem[] }> = {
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

/**
 * The Print recipes tab's three photo cards (Amelia, 2026-12-14), in place of
 * its icon cards and the "Fresh off the printer" strip: what printing gets
 * you, each shown in a real photo of something we printed (never a mockup). Square-ish crops, so a photo's
 * subject sits in its middle.
 */
export type HomeHighlight = { title: string; body: string; src: string; alt: string };

export const HOME_PRINT_HIGHLIGHTS: HomeHighlight[] = [
  {
    title: "Less scrolling, more cooking",
    body: "Print tonight's dinner or a whole week's worth of recipes in seconds.",
    src: "/images/crowded-counter.jpeg",
    alt: "A printed recipe card on a kitchen counter beside a cutting board of shredded chicken.",
  },
  {
    title: "Recipes that feel like yours",
    body: "Choose from different designs, sizes and layouts to suit your kitchen.",
    src: "/images/handwritten/oatmeal-card-and-page-hero.jpg",
    alt: "A printed 4x6 oatmeal cookie recipe card lying on a full-page print of the same recipe in a different design.",
  },
  {
    title: "All your favorites in one book",
    body: "Create your own cookbook without having to retype a single recipe.",
    src: "/images/printed-cards/cookbook-hero.jpg",
    alt: "A printed spiral-bound cookbook open to a Greek Chicken Souvlaki recipe, with a photo of the dish on the facing page.",
  },
];
