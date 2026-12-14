/**
 * Three photo cards under the homepage's front door, one set per tab (Amelia,
 * 2026-12-14), in place of the "How people use RecipePrinter" icon cards and
 * the "Fresh off the printer" / "Printed cookbooks" photo strips. What each
 * tab gets you, each shown in a real photo of something we printed or in our
 * own product picture (the themes grid). Cropped to fill, so a photo's subject should
 * sit near its middle.
 */
export type HomeHighlight = { title: string; body: string; src: string; alt: string };

export const HOME_HIGHLIGHTS: Record<"cards" | "cookbook", HomeHighlight[]> = {
  cards: [
    {
      title: "Less scrolling, more cooking",
      body: "Print tonight's dinner or a whole week's worth of recipes in seconds.",
      src: "/images/printed-cards/buffalo-chicken.jpeg",
      alt: "A printed Buffalo Chicken Bake recipe card on a yellow table between a garlic powder tin and a jar of onion powder.",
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
      src: "/images/printed-cards/cookbook-hero-wide.jpg",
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
      src: "/images/printed-cards/cookbook-hero.jpg",
      alt: "A printed spiral-bound cookbook open to a Greek Chicken Souvlaki recipe, with a photo of the dish on the facing page.",
    },
    {
      title: "Your book, printed your way",
      body: "Download your finished cookbook to print at home or with a printing service of your choice.",
      src: "/images/binder/spiral-and-binder.jpg",
      alt: "The same family cookbook printed two ways: spiral-bound, and in a ring binder.",
    },
  ],
};
