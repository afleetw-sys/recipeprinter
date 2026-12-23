/**
 * Three photo cards under the homepage's front door, one set per tab (Amelia,
 * 2026-12-14), in place of the "How people use RecipePrinter" icon cards and
 * the "Fresh off the printer" / "Printed cookbooks" photo strips. What each
 * tab gets you, each shown in a real photo of something we printed or in our
 * own product picture (the themes grid). Cropped to fill, so a photo's subject should
 * sit near its middle.
 */
export type HomeHighlight = {
  title: string;
  body: string;
  /** A phrase in `body` that links to the page about it. Only on the recipe
      cards tab: the Cookbook tab's one way on is starting a cookbook. */
  link?: { phrase: string; href: string };
  src: string;
  alt: string;
};

export const HOME_HIGHLIGHTS: Record<"cards" | "cookbook", HomeHighlight[]> = {
  cards: [
    {
      title: "Less scrolling, more cooking",
      body: "Print tonight's dinner or a whole week's worth of recipes in seconds.",
      src: "/images/printed-cards/caprese-salad.jpeg",
      alt: "A printed Caprese Pasta Salad recipe card on a wooden counter beside a mixing bowl and wooden salad servers.",
    },
    {
      title: "Recipes that feel like yours",
      body: "Choose from different designs, sizes and layouts to suit your kitchen.",
      src: "/images/themes-grid-flat.jpg",
      alt: "The same Teriyaki Salmon Bowls recipe card in a grid of RecipePrinter's different designs.",
    },
    {
      title: "All your favorites in one book",
      body: "Create your own cookbook without having to retype a single recipe.",
      link: { phrase: "Create your own cookbook", href: "/cookbook-maker" },
      src: "/images/printed-cards/cookbook-hero.jpg",
      alt: "A printed spiral-bound cookbook open to a Greek Chicken Souvlaki recipe, with a photo of the dish on the facing page.",
    },
  ],
  cookbook: [
    {
      title: "Skip the retyping",
      body: "Import handwritten recipes, online favorites, screenshots and recipes from other apps.",
      src: "/images/handwritten/oatmeal-card-and-page-hero.jpg",
      alt: "A handwritten oatmeal cookie recipe card lying on the printed cookbook page it became.",
    },
    {
      title: "Make every page your own",
      body: "Personalize your cookbook with your own cover, chapters, designs and layouts.",
      src: "/images/printed-cards/binder-dedication.jpg",
      alt: "A printed cookbook in a ring binder, open to its dedication page: For the ones who taught us to cook, and who made every table feel like home.",
    },
    {
      title: "Your book, printed your way",
      body: "Download your cookbook as a PDF and print it wherever you like.",
      src: "/images/binder/spiral-and-binder.jpg",
      alt: "The same family cookbook printed two ways: spiral-bound, and in a ring binder.",
    },
  ],
};
