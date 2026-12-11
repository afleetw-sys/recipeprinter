// The sample cookbook the homepage demo is recorded on: recipes written for
// it, and four of our own food photos (photos/).
// Exports the /print hand-off link (lib/printHandoff.ts) for it.
import zlib from "node:zlib";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

export function deckUrl(app, origin, dir, options) {
  return demoDeck(app, origin, dir, options).url;
}

/** The hand-off link, and every sample recipe by id (for one imported on camera). */
export function demoDeck(app, origin, dir, { omit = [] } = {}) {
fs.mkdirSync(dir, { recursive: true });
// Our own photos (Amelia's), in photos/, scaled down whole: the designer crops
// them itself, portrait for a full page and the cover, square beside a title.
const PHOTO_FILES = { d1: "chicken-bowl", d2: "salmon-bowl", d3: "pizza", s2: "mint-cookies" };
const PHOTOS = {};
for (const [id, name] of Object.entries(PHOTO_FILES)) {
  const src = fs.readdirSync(join(app, "tools/cookbook-demo/photos")).find((f) => f.startsWith(name));
  if (!src) throw new Error(`tools/cookbook-demo/photos/${name}.* is missing`);
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", join(app, "tools/cookbook-demo/photos", src), "-vf", "scale=600:-2", "-q:v", "4", join(dir, `${name}.jpg`)]);
  PHOTOS[id] = "data:image/jpeg;base64," + fs.readFileSync(join(dir, `${name}.jpg`)).toString("base64");
}
const COVER_PHOTOS = [1, 2, 3, 4, 5, 6].map((n) =>
  "data:image/jpeg;base64," + fs.readFileSync(join(app, `tools/cookbook-demo/photos/cover-${n}.jpg`)).toString("base64"));
const R = (id, title, servings, time, ingredients, steps, description) => ({
  id, method: "manual", source: "handoff", status: "ready", title, addedAt: 1,
  recipe: { title, servings, totalTime: time, description, ...(PHOTOS[id] ? { image: PHOTOS[id] } : {}),
    ingredients: ingredients.map((raw) => ({ raw })),
    instructions: steps.map((text, i) => ({ step: i + 1, text })) },
});
const items = [
  R("b1", "Saturday Buttermilk Pancakes", "4", "25 min",
    ["2 cups flour", "2 tbsp sugar", "2 tsp baking powder", "1/2 tsp baking soda", "1/2 tsp salt", "2 cups buttermilk", "2 eggs", "4 tbsp melted butter"],
    ["Whisk the dry ingredients in a large bowl.", "Whisk the buttermilk, eggs and butter, then stir into the dry ingredients until just combined. A few lumps are fine.", "Cook 1/4 cup at a time on a buttered griddle over medium heat until bubbles form, then flip and cook 1 minute more."],
    "The ones we make every Saturday, doubled when the cousins stay over."),
  R("b2", "Baked Oatmeal with Berries", "6", "45 min",
    ["2 cups rolled oats", "1/3 cup maple syrup", "1 tsp cinnamon", "1 tsp baking powder", "2 cups milk", "1 egg", "2 tbsp butter, melted", "1 1/2 cups mixed berries"],
    ["Heat the oven to 375°F and butter an 8-inch baking dish.", "Mix the oats, cinnamon and baking powder. Whisk in the milk, syrup, egg and butter.", "Fold in most of the berries, pour into the dish and scatter the rest on top.", "Bake 35 to 40 minutes, until set and golden."]),
  R("b3", "Sheet Pan Breakfast Hash", "4", "40 min",
    ["1 1/2 lb potatoes, diced", "1 red pepper, diced", "1 onion, diced", "2 tbsp olive oil", "1 tsp smoked paprika", "4 eggs", "Salt and pepper"],
    ["Heat the oven to 425°F.", "Toss the potatoes, pepper and onion with the oil, paprika, salt and pepper on a sheet pan.", "Roast 25 minutes, stirring once.", "Make four wells, crack an egg into each and bake 8 to 10 minutes more."]),
  R("d1", "Hot Honey Chicken Power Bowl", "4", "45 min",
    ["1 1/2 lb boneless chicken thighs", "2 sweet potatoes, cubed", "1 lb Brussels sprouts, halved", "3 tbsp olive oil", "1/4 cup hot honey", "1 tsp smoked paprika", "2 cups cooked rice", "1 avocado, sliced", "Pickled red onions"],
    ["Heat the oven to 425°F. Roast the sweet potatoes and sprouts with 2 tbsp oil, salt and pepper for 25 minutes.", "Season the chicken with paprika, salt and pepper and sear in the rest of the oil, 5 to 6 minutes a side.", "Toss the chicken in the hot honey for the last minute.", "Build bowls with rice, chicken, vegetables, avocado and pickled onions."],
    "Sweet, spicy and done in one pan of vegetables."),
  R("d2", "Honey Garlic Salmon Bowls", "4", "30 min",
    ["1 1/2 lb salmon, cubed", "3 tbsp soy sauce", "2 tbsp honey", "3 cloves garlic, minced", "1 tbsp olive oil", "2 bunches green onions", "2 cups cooked rice", "Sesame seeds"],
    ["Whisk the soy sauce, honey and garlic.", "Sear the salmon in the oil over medium-high heat, 2 minutes a side.", "Pour in the sauce and cook 1 minute until sticky.", "Char the green onions in the same pan and serve everything over rice."]),
  R("d3", "Margherita Pizza", "2 pizzas", "2 hr",
    ["500 g 00 flour", "325 g warm water", "10 g salt", "1/2 tsp instant yeast", "1 can San Marzano tomatoes, crushed", "8 oz fresh mozzarella", "Fresh basil", "Olive oil"],
    ["Mix the flour, water, salt and yeast. Knead 10 minutes and let rise 1 1/2 hours.", "Heat the oven as hot as it goes with a stone or steel inside.", "Stretch each ball thin, then top with tomatoes, torn mozzarella and a drizzle of oil.", "Bake 6 to 8 minutes, then finish with basil."],
    "Friday night, every Friday night."),
  R("s1", "Grandma's Molasses Cookies", "36 cookies", "1 hr",
    ["3/4 cup butter", "1 cup sugar", "1 egg", "1/4 cup molasses", "2 cups flour", "2 tsp baking soda", "1 tsp cinnamon", "1/2 tsp ginger", "1/2 tsp cloves"],
    ["Cream the butter and sugar, then beat in the egg and molasses.", "Mix in the flour, soda and spices. Chill 30 minutes.", "Roll into balls, roll in sugar and bake at 350°F for 9 to 10 minutes."],
    "Copied from her card, word for word, the way she wrote it."),
  R("s2", "Chocolate Mint Cookies", "24 cookies", "1 hr",
    ["1 cup butter, softened", "1 cup sugar", "1 egg", "1 tsp peppermint extract", "2 cups flour", "1/2 cup cocoa powder", "1/2 tsp baking soda", "1 cup chocolate chips, melted", "Holiday sprinkles"],
    ["Cream the butter and sugar, then beat in the egg and peppermint.", "Mix in the flour, cocoa and soda. Chill 30 minutes.", "Roll into balls, flatten slightly and bake at 350°F for 9 minutes. Cool.", "Spoon melted chocolate over each cookie and finish with sprinkles."],
    "The ones that disappear first every December."),
  R("s3", "Summer Peach Crisp", "8", "55 min",
    ["6 peaches, sliced", "2 tbsp sugar", "1 tbsp cornstarch", "1 cup oats", "1/2 cup flour", "1/2 cup brown sugar", "1/2 cup cold butter"],
    ["Heat the oven to 375°F.", "Toss the peaches with sugar and cornstarch in a baking dish.", "Rub the oats, flour, brown sugar and butter together until clumpy and scatter over the fruit.", "Bake 40 minutes, until bubbling."]),
];
const meta = {
  cookbookMode: true, projectId: "demo-book-1",
  // The book in the homepage photo (public/images/cookbook.jpeg), its six
  // photos cropped from that picture, so the demo can end on this cover and
  // fade into the printed one (Amelia, 2026-12-11). It starts in the default
  // theme; the demo's Customize turns it into the printed one.
  cover: { title: "Our Family Cookbook", subtitle: "Recipes worth keeping", author: "", edition: "Started fall 2026",
    template: "classic", layout: "collage", gridImages: COVER_PHOTOS, photoPlacement: "background" },
  // Full-page photos from the start, for the same reason: the theme is the
  // one change the visitor watches the whole book take.
  photoStyle: "full",
  sections: [
    { id: "c1", title: "Breakfast", itemIds: ["b1", "b2", "b3"] },
    { id: "c2", title: "Weeknight Dinners", itemIds: ["d1", "d2", "d3"] },
    { id: "c3", title: "Sweets", itemIds: ["s1", "s2", "s3"] },
    // Empty, waiting for the drag: naming a chapter on camera was typing to
    // watch, not the feature.
    { id: "c4", title: "Holidays", itemIds: [] },
  ],
};
// A recipe the demo imports on camera starts outside the book.
const kept = items.filter((item) => !omit.includes(item.id));
for (const section of meta.sections) section.itemIds = section.itemIds.filter((id) => !omit.includes(id));
const json = JSON.stringify({ v: 1, items: kept, meta, settings: null });
const packed = zlib.deflateSync(Buffer.from(json), { level: 9 }).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
return { url: `${origin}/print?handoff=1&v=1#rp=${packed}`, recipes: Object.fromEntries(items.map((item) => [item.id, item.recipe])) };
}
