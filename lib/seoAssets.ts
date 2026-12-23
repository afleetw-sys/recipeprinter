/**
 * The SEO pages' image tables and the shapes they use, as data.
 *
 * Split out of components/seo/LandingVisuals and FeatureCards,
 * which is where they are RENDERED. They are also read by lib/seoImages and
 * lib/seoFeatureCards, and through those by `app/image-sitemap.xml/route.ts` —
 * a server route that emits XML and had no business pulling a 500-line React
 * component tree to look up an image width.
 *
 * Same move, and the same reason, as the card option tables in
 * lib/printTemplates: where a thing is DRAWN is not where its vocabulary
 * belongs. Nothing here renders; each component re-exports what it owns, so
 * every existing import site is unaffected.
 */

export type ProofImage = {
  src: string;
  /** Sets the encoding quality: see `landingImageQuality`. */
  kind: "photo" | "screenshot";
  width: number;
  height: number;
  alt: string;
  /** Where the crop sits when the source shape differs from the slot's. */
  objectPosition?: string;
};

export type PrintedCard = {
  src: string;
  objectPosition?: string;
  /** Natural pixel dimensions of the source photo (portrait phone shots). */
  width: number;
  height: number;
  recipe: string;
  template: string;
  alt: string;
};

export type FeatureCard = {
  heading: string;
  body: string;
  /** A FEATURE_IMAGES key. Omit to render the placeholder frame. */
  image?: string;
  /** What the missing photograph should show. Rendered in the placeholder so
      the gap names itself instead of being a blank grey box nobody can act on. */
  needs?: string;
};

/**
 * Encoding quality for a landing page image. Next's default (75) is fine for
 * photographs but smears the small text and thin lines in product screenshots,
 * so those are encoded at 90. Everything used to be, which made the photos
 * about twice the size, and Vercel meters image reads by size (2026-12-23).
 * A printed card is always a photograph.
 */
export function landingImageQuality(image: ProofImage | PrintedCard): number {
  return "kind" in image && image.kind === "screenshot" ? 90 : 75;
}

export const FEATURE_IMAGES: Record<string, ProofImage> = {
  "buffalo-chicken": {
    src: "/images/printed-cards/buffalo-chicken.jpeg",
    kind: "photo",
    width: 1333,
    height: 2000,
    alt: "A printed Buffalo Chicken Bake card with a blue checkered edge on a yellow surface.",
    objectPosition: "50% 50%",
  },
  souvlaki: {
    src: "/images/printed-cards/souvlaki.jpeg",
    kind: "photo",
    width: 2000,
    height: 1500,
    alt: "A printed Chicken Tzatziki Bowls recipe on a garden table beside the finished bowl.",
  },
  crunchwrap: {
    src: "/images/printed-cards/crunchwrap.jpeg",
    kind: "photo",
    width: 1800,
    height: 2400,
    alt: "A printed Crunchwrap Supreme recipe card beside the finished crunchwrap.",
    objectPosition: "50% 100%",
  },
  "multi-themes": {
    src: "/images/themes-grid-flat.jpg",
    kind: "screenshot",
    width: 2400,
    height: 1520,
    // Authored wider than the 3:2 slot, so about 5% comes off each side. The
    // grid already runs cards off every edge, so the crop takes more of an
    // edge that was cut on purpose rather than breaking a whole card.
    alt:
      "One recipe printed as 4×6 cards in a grid of RecipePrinter's print themes, each with its own typeface, border, colors and art.",
  },
  "counter-card": {
    src: "/images/crowded-counter.jpeg",
    kind: "photo",
    width: 1800,
    height: 1245,
    alt:
      "A printed Buffalo Chicken Bake card on a kitchen counter beside the ingredients it calls for.",
  },
  "photo-recipe-card": {
    src: "/images/peanut-butter-blossoms-card.jpeg",
    kind: "photo",
    width: 1800,
    height: 2400,
    alt:
      "A printed Peanut Butter Blossoms recipe card lying on a vintage yellow spice chart.",
    objectPosition: "50% 58%",
  },
  "pdf-search": {
    src: "/images/pdf-search.png",
    kind: "screenshot",
    width: 2400,
    height: 1436,
    // Wider than the 3:2 slot, so about 5% comes off each side. The window's
    // own edges sit just inside that, and the circled search field survives it.
    alt:
      "A saved recipe PDF open in a document viewer, with a search for sesame oil finding it on two pages.",
  },
  "convert-to-pdf": {
    src: "/images/pdf.png",
    kind: "screenshot",
    width: 1108,
    height: 1384,
    // A transparent file object, placed loose in the converter's opener rather
    // than inside HeroProductPhoto's framed photography treatment.
    alt:
      "A Honey Garlic Salmon Stir Fry Noodles recipe saved as a PDF file.",
  },
  "paprika-import": {
    src: "/images/paprika-import-flat.jpg",
    kind: "screenshot",
    width: 2400,
    height: 1436,
    alt:
      "A Paprika export file opened in RecipePrinter, with its 327 recipes listed with their photos, ready to pick and print.",
  },
  "multi-recipes": {
    src: "/images/multi-recipes.png",
    kind: "screenshot",
    width: 2400,
    height: 1641,
    alt:
      "One saved PDF holding several printed recipes, a page each, open in a document viewer with the page thumbnails down the side.",
  },
  // The designer's Add recipes dialog over a cookbook in progress, captured
  // from the app: link, app, photo and text imports beside the book.
  "cookbook-imports": {
    src: "/images/cookbook-imports-dialog.jpg",
    kind: "screenshot",
    width: 1725,
    height: 1150,
    alt:
      "The Add recipes dialog open over a cookbook, offering a recipe link, apps, a photo or text, and working with Instagram, TikTok, Pinterest, Facebook, YouTube and any recipe site.",
  },
  // A Canva cookbook's view link in the real Add recipes dialog, the brand
  // arrow, and the real contents spread it made: 48 recipes, numbered. Captured from the app
  // with our own demo recipes (a local stand-in answered the parse), not a
  // customer's design; the flow itself was checked on staging 2026-12-22 (a
  // 50-page Canva cookbook: 50 recipes found, ingredients and steps intact).
  "canva-import": {
    src: "/images/canva-import-link.jpg",
    kind: "screenshot",
    width: 2400,
    height: 1436,
    alt:
      "A Canva cookbook link pasted into RecipePrinter's Add recipes box, in front of the contents pages it made, listing 48 recipes with their page numbers.",
  },
  // Nothing tilted (Amelia, 2026-12-22): the newest recipe is marked by its
  // outline alone. Its card was rotated level from the earlier tilted file.
  "addrecipes-cookbook": {
    src: "/images/cookbook-add-even.jpg",
    kind: "screenshot",
    width: 2400,
    height: 1436,
    alt:
      "A family cookbook's recipes, each from a different place: a website, a photo of a handwritten card, TikTok, and a just-added recipe from Instagram.",
  },
  "print-cookbook": {
    src: "/images/cookbook-print-flat.jpg",
    kind: "screenshot",
    width: 2400,
    height: 1436,
    alt:
      "A printed spiral-bound cookbook open to a recipe, with the two files it was printed from: the pages and the cover.",
  },
  // The cookbook welcome's Contents step, widened onto the flat backdrop
  // (cookbook-welcome-chapters-desktop.jpg): the contents page and page
  // numbers RecipePrinter makes.
  "cookbook-contents": {
    src: "/images/cookbook-contents-flat.jpg",
    kind: "screenshot",
    width: 2400,
    height: 1436,
    alt: "A cookbook's contents page listing Breads, Mains and Desserts with their page numbers, beside the chapter list being reordered.",
  },
  "organize-cookbook": {
    src: "/images/cookbook-organize-flat.jpg",
    kind: "screenshot",
    width: 2400,
    height: 1436,
    alt:
      "A cookbook's chapter opener page for Grandma's Recipes, with a photo of four of its dishes, and the chapter list it belongs to.",
  },
  "dedication-page": {
    src: "/images/dedication.jpeg",
    kind: "photo",
    width: 2400,
    height: 1600,
    alt: "A printed, spiral-bound cookbook open to its dedication page: \"For the ones who taught us to cook, and who made every table feel like home.\"",
  },
  sources: {
    src: "/images/sources-flat.jpg",
    kind: "screenshot",
    width: 2400,
    height: 1436,
    alt:
      "RecipePrinter takes recipes from four places: a link from TikTok, Instagram or any site, a recipe app like CookPilot or Paprika, a photo of even a handwritten card, or pasted text.",
  },
  "tiktok-import": {
    src: "/images/tiktok-import-flat.jpg",
    kind: "screenshot",
    width: 2400,
    height: 1436,
    alt: "A TikTok video with the recipe written out in its caption, beside the Creamy Cajun Chicken Pasta recipe RecipePrinter made from it.",
  },
  "youtube-import": {
    src: "/images/youtube-import-flat.jpg",
    kind: "screenshot",
    width: 2400,
    height: 1436,
    alt: "A YouTube video description with the recipe in it, beside the Lemon Pepper Chicken recipe RecipePrinter made from it.",
  },
  "handwritten-card": {
    src: "/images/jackie-card.jpeg",
    kind: "photo",
    width: 1800,
    height: 1350,
    alt:
      "A handwritten Peanut Butter Cookies recipe card in cursive, lying beside an open floral recipe box.",
  },
  "mobile-vs-desktop": {
    src: "/images/mobile-vs-desktop.png",
    kind: "screenshot",
    width: 2400,
    height: 1436,
    // Wider than the 3:2 slot, so about 5% comes off each side. Both address
    // bars sit well inside that, which is the only part that has to survive:
    // they are the proof this is a web page and not an app.
    alt:
      "RecipePrinter open side by side in a desktop browser and a phone browser, running the same thing in both.",
  },
  "bound-cookbook": {
    src: "/images/cookbook-onboarding-hero.jpg",
    kind: "photo",
    width: 1536,
    height: 1024,
    alt:
      "A finished hardcover family cookbook lying open on a counter, a full-page photo facing the typed recipe.",
  },
  "printed-cookbook": {
    src: "/images/printed-cards/cookbook-open-on-table-close.jpg",
    kind: "photo",
    width: 1344,
    height: 896,
    alt:
      "A finished spiral-bound cookbook open to a Greek chicken souvlaki recipe and full-page food photograph.",
  },
  // The printed cookbook on a real table, landscape at 4:3 with the whole
  // book in the middle (Amelia, 2026-12-14), for every landscape slot that
  // shows the cover: a 3:2 crop trims only table above and below it.
  // Replaced the same cover on a made-up paper backdrop.
  "cookbook-cover-wide": {
    src: "/images/cookbook-on-table-centered.jpg",
    kind: "photo",
    width: 1235,
    height: 926,
    alt: "A printed spiral-bound cookbook titled Our Family Cookbook, its cover a grid of home-cooked dishes, lying on a wood and marble table.",
  },
  // A printed Christmas cookbook gift card hung on a lit tree (Amelia's
  // photo, 2026-12-14).
  "gift-card-on-tree": {
    src: "/images/gift-card-on-tree.jpg",
    kind: "photo",
    width: 2000,
    height: 1333,
    alt: "A printed RecipePrinter cookbook gift card for Grandma Rose from the Delgado family, hanging on a lit Christmas tree.",
  },
  "cookbook-cover": {
    src: "/images/cookbook-printed-cover.jpg",
    kind: "photo",
    width: 900,
    height: 1161,
    // Portrait in a 3:2 slot: the centre band keeps the title plate, which is
    // the part that shows the cover was made for one family.
    alt:
      "A printed spiral-bound cookbook cover titled Our Family Cookbook, set over a grid of home-cooked dishes.",
    objectPosition: "50% 50%",
  },
  "cookpilot-export": {
    src: "/images/cookpilot-export-flat.jpg",
    kind: "screenshot",
    width: 2400,
    height: 1436,
    alt:
      "A CookPilot library of 64 recipes open in RecipePrinter, with two recipes added to print.",
  },
  "inline-editing": {
    src: "/images/inline-editing-flat.jpg",
    kind: "screenshot",
    width: 2400,
    height: 1436,
    alt:
      "The title of a Margherita Pizza recipe card in the Garden theme being edited right on the card, with its text size bar open above it.",
  },
  "show-photo": {
    src: "/images/show-photo.png",
    kind: "screenshot",
    width: 2400,
    height: 1436,
    alt:
      "The same recipe printed twice, with and without its photo, switched by a single toggle.",
  },
  "card-in-box": {
    src: "/images/recipe-card-in-box.jpg",
    kind: "photo",
    width: 1235,
    height: 926,
    // Authored 4:3, so the 3:2 slot trims about 5% off the top and bottom and a
    // centred crop keeps both the card's title and the box's RECIPES plate. The
    // earlier portrait shot needed `objectPosition: 50% 30%` to save the title;
    // this crop does not, and leaving it in would push the plate off instead.
    alt:
      "A printed Basil Pesto card standing in an open recipe box behind tabbed dividers.",
  },
  card: {
    src: "/images/cards-on-counter.jpeg",
    kind: "photo",
    width: 1600,
    height: 1200,
    alt:
      "Five printed recipe cards in different designs fanned across a counter beside an open recipe box.",
  },
  steps: {
    src: "/images/pasted-text-flat.jpg",
    kind: "screenshot",
    width: 2400,
    height: 1436,
    alt:
      "A recipe pasted in as one unbroken run of text, and the finished Teriyaki Salmon Bowls card it becomes, with ingredients and steps sorted.",
  },
  "paste-in-app": {
    src: "/images/paste-in-app-flat.jpg",
    kind: "screenshot",
    width: 2400,
    height: 1436,
    alt:
      "A hot honey chicken recipe kept as plain lines in a note, and the recipe RecipePrinter makes from it.",
  },
  "screenshot-to-card": {
    src: "/images/screenshot-to-card-flat.jpg",
    kind: "screenshot",
    width: 2400,
    height: 1436,
    alt:
      "A phone screenshot of a recipe posted in a caption, beside the Bruschetta Chicken recipe RecipePrinter read from it.",
  },
  instagram: {
    src: "/images/instagram-import-flat.jpg",
    kind: "screenshot",
    width: 2400,
    height: 1436,
    alt:
      "An Instagram post with the recipe written out in its caption, beside the Bruschetta Chicken recipe RecipePrinter made from it.",
  },
  "before-after": {
    src: "/images/recipe-cut-out.jpg",
    kind: "screenshot",
    width: 2400,
    height: 1520,
    alt:
      "A long recipe blog page full of ads with just the recipe cut out of it, printed as one clean card.",
  },
  // A RecipePrinter cookbook printed at home on US Letter and filed in a
  // 3-ring binder, in sheet protectors. The originals are portrait phone
  // shots, which a 3:2 slot crops to a band across one page, so these are
  // 3:2 versions made from them: the cover's table extended sideways (the
  // binder keeps its own cut at the right edge), and the close-ups, whose
  // subject runs off both sides, whole on the paper backdrop that
  // `cookbook-cover-wide` uses.
  "binder-cover": {
    src: "/images/binder/binder-cover-wide.jpg",
    kind: "photo",
    width: 2400,
    height: 1600,
    alt: "A white 3-ring binder with a printed Our Family Cookbook cover, a collage of home-cooked dishes, slipped into its front sleeve.",
    // The binder sits at the right edge, so a 4:3 hero trims from the left.
    objectPosition: "100% 50%",
  },
  "binder-section-page": {
    src: "/images/binder/binder-section-page-wide.jpg",
    kind: "photo",
    width: 2400,
    height: 1600,
    alt: "An open recipe binder at its Appetizers section page, listing Best Ever Guacamole, Italian Bruschetta, and 4 more recipes.",
  },
  "binder-recipe": {
    src: "/images/binder/binder-recipe-wide.jpg",
    kind: "photo",
    width: 2400,
    height: 1600,
    alt: "An open recipe binder with a full-page bruschetta photo facing the printed Italian Bruschetta recipe, each in a sheet protector.",
  },
  // A handwritten family card beside the page RecipePrinter printed from it,
  // the same recipe both ways. Whole, on the paper backdrop, at 3:2.
  "handwritten-to-printed": {
    src: "/images/handwritten/oatmeal-card-and-page-wide.jpg",
    kind: "photo",
    width: 2400,
    height: 1600,
    alt: "Mom's handwritten Matthew's Oatmeal Cookies card lying on the spiral-bound cookbook page RecipePrinter printed from it.",
  },
  // A cookbook spread with a photo of the handwritten card printed facing the
  // typed recipe, and the original card beside the book. Whole, on the
  // paper backdrop, at 3:2.
  "handwritten-card-in-book": {
    src: "/images/handwritten/chocolate-cake-card-spread-wide.jpg",
    kind: "photo",
    width: 2400,
    height: 1600,
    alt: "A spiral-bound cookbook open to Mom's McCoy's Chocolate Cake, with a photo of the handwritten card facing the typed recipe and the original card beside the book.",
  },
  // The same oatmeal card and page cropped straight to 4:3 for a hero slot,
  // where the 3:2 backdrop version shrinks the card to a thumbnail.
  "handwritten-to-printed-hero": {
    src: "/images/handwritten/oatmeal-card-and-page-hero.jpg",
    kind: "photo",
    width: 1333,
    height: 1000,
    alt: "Mom's handwritten Matthew's Oatmeal Cookies card lying on the spiral-bound cookbook page RecipePrinter printed from it, with a photo of the card on the facing page.",
  },
  // A photo of the handwritten card printed on the cookbook page, under the
  // typed recipe it was read from. Cropped to the book, whole on the paper
  // backdrop, at 3:2.
  "handwritten-card-on-page": {
    src: "/images/handwritten/oatmeal-card-on-page-wide.jpg",
    kind: "photo",
    width: 2400,
    height: 1600,
    alt: "A spiral-bound cookbook page with the typed recipe for Matthew's Oatmeal Cookies and a photo of Mom's handwritten card printed below it.",
  },
  // The dedication page of a cookbook printed at home, in a sheet protector
  // in a 3-ring binder. Cropped to the binder, whole on the paper backdrop.
  "binder-dedication": {
    src: "/images/binder/binder-dedication-wide.jpg",
    kind: "photo",
    width: 2400,
    height: 1600,
    alt: "A cookbook printed at home and filed in a 3-ring binder, open to its dedication page: \"For the ones who taught us to cook, and who made every table feel like home.\"",
  },
  "spiral-and-binder": {
    src: "/images/binder/spiral-and-binder.jpg",
    kind: "photo",
    width: 2000,
    height: 1333,
    alt: "The same family cookbook two ways: spiral-bound from a print shop, and printed at home in a 3-ring binder.",
  },
  "caprese-card-board": {
    src: "/images/printed-cards/caprese-salad.jpeg",
    kind: "photo",
    width: 2000,
    height: 1500,
    alt: "A printed 4×6 Caprese Pasta Salad recipe card on a wooden board beside two wooden spoons.",
  },
  // The "after" of `before-after`, on its own: the card that the 26-page
  // caprese printout became. The same photo as PRINTED_CARDS.caprese, cropped
  // for a 3:2 feature row: the card spans about 37-75% of the frame's height,
  // so 60% centres it (the 86% the card heroes use cuts off its title).
  "caprese-card": {
    src: "/images/card-caprese-pasta-salad.jpeg",
    kind: "photo",
    width: 1200,
    height: 1600,
    alt: "The Caprese pasta salad recipe printed with RecipePrinter as a single card, on a wooden board beside basil and cherry tomatoes.",
    objectPosition: "50% 60%",
  },
};

export const PRINTED_CARDS: Record<string, PrintedCard> = {
  "hot-honey": {
    src: "/images/printed-cards/hot-honey.jpeg",
    objectPosition: "50% 59%",
    width: 1333,
    height: 2000,
    recipe: "Hot Honey Chicken Power Bowl",
    template: "Market",
    alt: "A printed 4×6 Hot Honey Chicken Power Bowl card in the Market theme, with a row of cut-paper groceries along its foot, on a blue cloth.",
  },
  "quilt-noodles": {
    src: "/images/printed-cards/soy-sauce.jpeg",
    objectPosition: "50% 70%",
    width: 1333,
    height: 2000,
    recipe: "Soy Sauce Pan-fried Noodles",
    template: "Quilt",
    alt: "A printed 4×6 Soy Sauce Pan-fried Noodles card in the Quilt theme, with its strip of green and rust tiles, on a green cloth beside dry noodles.",
  },
  "pb-blossoms": {
    src: "/images/printed-cards/pb-blossoms.jpeg",
    objectPosition: "50% 90%",
    width: 1500,
    height: 2000,
    recipe: "Peanut Butter Blossoms",
    template: "Typewriter",
    alt: "A printed 4×6 Peanut Butter Blossoms card in the Typewriter theme, lying on a vintage yellow spice chart.",
  },
  caprese: {
    src: "/images/card-caprese-pasta-salad.jpeg",
    width: 1200,
    height: 1600,
    recipe: "Caprese Pasta Salad",
    template: "Classic",
    alt: "A Caprese pasta salad recipe card printed with RecipePrinter, standing on a sunny outdoor table.",
  },
  korean: {
    src: "/images/card-korean-beef-bowl.jpeg",
    width: 1200,
    height: 1600,
    recipe: "Korean Beef Bowl",
    template: "Counter",
    alt: "A Korean beef bowl recipe card printed with RecipePrinter, standing on a sunny outdoor table.",
  },
  pesto: {
    src: "/images/card-basil-pesto.jpeg",
    width: 1200,
    height: 1600,
    recipe: "Basil Pesto",
    template: "Pantry",
    alt: "A basil pesto recipe card printed with RecipePrinter, standing on a sunny outdoor table.",
  },
};
