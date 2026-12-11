// The sample cookbook the homepage demo is recorded on: recipes written for
// it, and three photos cropped from our own photos of printed cards.
// Exports the /print hand-off link (lib/printHandoff.ts) for it.
import zlib from "node:zlib";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";

export function deckUrl(app, origin, dir) {
fs.mkdirSync(dir, { recursive: true });
for (const [name, src, vf] of [
  ["tzatziki", "printed-cards/souvlaki.jpeg", "crop=850:850:900:290,scale=520:520"],
  ["bruschetta", "bruschetta.jpg", "crop=1000:1000:100:420,scale=520:520"],
  ["pumpkin", "pumpkin-bread.jpg", "crop=450:450:100:0"],
]) execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", `${app}/public/images/${src}`, "-vf", vf, "-q:v", "5", join(dir, `${name}.jpg`)]);
const photo = (n) => "data:image/jpeg;base64," + fs.readFileSync(join(dir, `${n}.jpg`)).toString("base64");
const PHOTOS = { d1: photo("tzatziki"), d3: photo("bruschetta"), s2: photo("pumpkin") };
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
  R("d1", "Chicken Tzatziki Bowls", "4", "40 min",
    ["1 1/2 lb chicken thighs", "2 tbsp olive oil", "1 lemon", "2 cloves garlic", "1 tsp oregano", "1 cup Greek yogurt", "1 cucumber", "Pita, tomatoes and pickled onions to serve"],
    ["Marinate the chicken in oil, lemon juice, garlic and oregano for 20 minutes.", "Grate half the cucumber into the yogurt with a pinch of salt for the tzatziki.", "Grill or pan-sear the chicken 5 to 6 minutes a side, then slice.", "Build bowls with the chicken, tzatziki, pita and vegetables."],
    "Dad's Tuesday dinner. Everyone builds their own."),
  R("d2", "Weeknight Turkey Chili", "6", "50 min",
    ["1 lb ground turkey", "1 onion, diced", "2 cloves garlic", "2 tbsp chili powder", "1 tsp cumin", "1 can crushed tomatoes", "2 cans beans, drained", "1 cup broth"],
    ["Brown the turkey with the onion in a large pot.", "Stir in the garlic and spices for 1 minute.", "Add the tomatoes, beans and broth. Simmer 30 minutes, stirring now and then.", "Season to taste and serve with whatever toppings you have."]),
  R("d3", "Tomato Bruschetta", "6", "20 min",
    ["1 baguette, sliced", "4 ripe tomatoes, diced", "1 clove garlic", "Fresh basil", "3 tbsp olive oil", "Balsamic glaze", "Salt"],
    ["Toast the bread slices until golden and rub each with the cut garlic.", "Toss the tomatoes with basil, olive oil and salt.", "Spoon onto the toast and finish with a drizzle of balsamic."]),
  R("s1", "Grandma's Molasses Cookies", "36 cookies", "1 hr",
    ["3/4 cup butter", "1 cup sugar", "1 egg", "1/4 cup molasses", "2 cups flour", "2 tsp baking soda", "1 tsp cinnamon", "1/2 tsp ginger", "1/2 tsp cloves"],
    ["Cream the butter and sugar, then beat in the egg and molasses.", "Mix in the flour, soda and spices. Chill 30 minutes.", "Roll into balls, roll in sugar and bake at 350°F for 9 to 10 minutes."],
    "Copied from her card, word for word, the way she wrote it."),
  R("s2", "Pumpkin Bread", "1 loaf", "1 hr 15 min",
    ["1 can pumpkin puree", "1/2 cup oil", "1 cup sugar", "2 eggs", "1 3/4 cups flour", "1 tsp baking soda", "2 tsp pumpkin pie spice", "1/2 tsp salt"],
    ["Heat the oven to 350°F and grease a loaf pan.", "Whisk the pumpkin, oil, sugar and eggs.", "Stir in the flour, soda, spice and salt until just combined.", "Bake 55 to 60 minutes, until a skewer comes out clean."],
    "Grandma made two every Thanksgiving: one for the table, one for the drive home."),
  R("s3", "Summer Peach Crisp", "8", "55 min",
    ["6 peaches, sliced", "2 tbsp sugar", "1 tbsp cornstarch", "1 cup oats", "1/2 cup flour", "1/2 cup brown sugar", "1/2 cup cold butter"],
    ["Heat the oven to 375°F.", "Toss the peaches with sugar and cornstarch in a baking dish.", "Rub the oats, flour, brown sugar and butter together until clumpy and scatter over the fruit.", "Bake 40 minutes, until bubbling."]),
];
const meta = {
  cookbookMode: true, projectId: "demo-book-1",
  cover: { title: "The Family Table", subtitle: "Recipes we keep coming back to", author: "The Parker Family", template: "heirloom" },
  sections: [
    { id: "c1", title: "Breakfast", itemIds: ["b1", "b2", "b3"] },
    { id: "c2", title: "Weeknight Dinners", itemIds: ["d1", "d2", "d3"] },
    { id: "c3", title: "Sweets", itemIds: ["s1", "s2", "s3"] },
  ],
};
const json = JSON.stringify({ v: 1, items, meta, settings: null });
const packed = zlib.deflateSync(Buffer.from(json), { level: 9 }).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
return `${origin}/print?handoff=1&v=1#rp=${packed}`;
}
