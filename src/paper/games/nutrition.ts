// Nutrition reference for Guess the Macros. Every value is from an official source for the exact portion named:
// USDA FoodData Central (SR Legacy) per-100 g values scaled to the stated gram weight, or the manufacturer's own
// published label/nutrition page for branded and restaurant items. Values are rounded once, at print time:
// protein to the nearest gram, calories to the nearest 10 (FDA label rounding above 50 kcal).
// Re-check branded items when a menu or label changes; `checked` records when each entry was last confirmed.

export type FoodGroup = "staple" | "takeout" | "gym" | "produce" | "snack";

export interface Food {
  id: string;
  name: string;
  serving: string; // exactly what's being guessed: portion, raw vs cooked, added fat
  group: FoodGroup;
  protein: number; // grams, unrounded
  kcal: number; // unrounded
  source: string;
  checked: string; // YYYY-MM
}

const usda = (id: string, name: string, serving: string, grams: number, per100: { kcal: number; protein: number }, desc: string, group: FoodGroup): Food => ({
  id,
  name,
  serving,
  group,
  protein: (per100.protein * grams) / 100,
  kcal: (per100.kcal * grams) / 100,
  source: `USDA FoodData Central, SR Legacy: ${desc}, scaled to ${grams} g`,
  checked: "2026-12",
});

export const FOODS: Food[] = [
  usda("chicken-breast", "Roasted chicken breast", "4 oz (113 g) cooked, skinless, no added fat", 113, { kcal: 165, protein: 31.0 }, "Chicken, broilers or fryers, breast, meat only, cooked, roasted", "staple"),
  usda("hb-egg", "Hard-boiled egg", "1 large egg, 50 g peeled", 50, { kcal: 155, protein: 12.6 }, "Egg, whole, cooked, hard-boiled", "staple"),
  usda("white-rice", "White rice", "1 cup (158 g) cooked, long-grain, no added fat", 158, { kcal: 130, protein: 2.69 }, "Rice, white, long-grain, regular, enriched, cooked", "staple"),
  usda("oats", "Rolled oats", "½ cup (40 g) dry, cooked in water", 40, { kcal: 379, protein: 13.15 }, "Cereals, oats, regular and quick, not fortified, dry", "staple"),
  usda("black-beans", "Black beans", "½ cup (86 g) boiled, no salt or fat added", 86, { kcal: 132, protein: 8.86 }, "Beans, black, mature seeds, cooked, boiled, without salt", "staple"),
  usda("lentils", "Lentils", "1 cup (198 g) boiled, no added fat", 198, { kcal: 116, protein: 9.02 }, "Lentils, mature seeds, cooked, boiled, without salt", "staple"),
  usda("pasta", "Spaghetti", "1 cup (140 g) cooked, plain", 140, { kcal: 158, protein: 5.8 }, "Pasta, cooked, enriched, without added salt", "staple"),
  usda("quinoa", "Quinoa", "1 cup (185 g) cooked, no added fat", 185, { kcal: 120, protein: 4.4 }, "Quinoa, cooked", "staple"),
  usda("tuna", "Canned light tuna", "1 can drained, 142 g, packed in water", 142, { kcal: 116, protein: 25.51 }, "Fish, tuna, light, canned in water, drained solids", "staple"),
  usda("milk-2", "2% milk", "1 cup (244 g)", 244, { kcal: 50, protein: 3.3 }, "Milk, reduced fat, fluid, 2% milkfat, with added vitamin A and D", "staple"),
  usda("greek-yogurt", "Plain nonfat Greek yogurt", "¾ cup (170 g), any brand's plain nonfat", 170, { kcal: 59, protein: 10.19 }, "Yogurt, Greek, plain, nonfat", "gym"),
  usda("cheddar", "Cheddar cheese", "1 oz (28 g)", 28, { kcal: 403, protein: 22.87 }, "Cheese, cheddar", "snack"),
  usda("almonds", "Almonds", "1 oz (28 g), about 23 nuts, raw", 28, { kcal: 579, protein: 21.15 }, "Nuts, almonds", "snack"),
  usda("popcorn", "Air-popped popcorn", "3 cups (24 g), no butter or oil", 24, { kcal: 387, protein: 12.94 }, "Snacks, popcorn, air-popped", "snack"),
  usda("edamame", "Shelled edamame", "1 cup (155 g), cooked from frozen", 155, { kcal: 121, protein: 11.91 }, "Edamame, frozen, prepared", "gym"),
  usda("hummus", "Hummus", "¼ cup (62 g), store-bought", 62, { kcal: 166, protein: 7.9 }, "Hummus, commercial", "snack"),
  usda("chickpeas", "Chickpeas", "1 cup (164 g) boiled, no salt or fat", 164, { kcal: 164, protein: 8.86 }, "Chickpeas (garbanzo beans), mature seeds, cooked, boiled, without salt", "staple"),
  usda("avocado", "Avocado", "half a medium avocado, 68 g flesh", 68, { kcal: 160, protein: 2.0 }, "Avocados, raw, all commercial varieties", "produce"),
  usda("broccoli", "Broccoli", "1 cup (156 g) boiled, chopped, no fat", 156, { kcal: 35, protein: 2.38 }, "Broccoli, cooked, boiled, drained, without salt", "produce"),
  usda("apple", "Apple", "1 medium with skin, 182 g", 182, { kcal: 52, protein: 0.26 }, "Apples, raw, with skin", "produce"),
  usda("orange", "Orange", "1 medium navel, 140 g peeled", 140, { kcal: 47, protein: 0.94 }, "Oranges, raw, all commercial varieties", "produce"),
  usda("strawberries", "Strawberries", "1 cup halves (152 g)", 152, { kcal: 32, protein: 0.67 }, "Strawberries, raw", "produce"),
  usda("sweet-potato", "Baked sweet potato", "1 medium (114 g) baked in skin, no butter", 114, { kcal: 90, protein: 2.01 }, "Sweet potato, cooked, baked in skin, flesh, without salt", "produce"),
  usda("baked-potato", "Baked russet potato", "1 medium (173 g) with skin, no toppings", 173, { kcal: 93, protein: 2.5 }, "Potatoes, baked, flesh and skin, without salt", "staple"),
  usda("dark-choc", "Dark chocolate, 70–85%", "1 oz (28 g)", 28, { kcal: 598, protein: 7.79 }, "Chocolate, dark, 70-85% cacao solids", "snack"),
  usda("peanuts", "Dry-roasted peanuts", "1 oz (28 g), unsalted", 28, { kcal: 587, protein: 24.35 }, "Peanuts, all types, dry-roasted, without salt", "snack"),
  // Restaurant and branded items: the company's own published nutrition for the named item.
  { id: "chipotle-chicken", name: "Chipotle chicken", serving: "one 4 oz serving, as listed on Chipotle's nutrition calculator", group: "takeout", protein: 32, kcal: 180, source: "Chipotle Mexican Grill nutrition calculator (U.S.)", checked: "2026-12" },
  { id: "chipotle-rice", name: "Chipotle white rice", serving: "one 4 oz serving (cilantro-lime)", group: "takeout", protein: 4, kcal: 210, source: "Chipotle Mexican Grill nutrition calculator (U.S.)", checked: "2026-12" },
  { id: "egg-mcmuffin", name: "McDonald's Egg McMuffin", serving: "1 sandwich, as served (U.S.)", group: "takeout", protein: 17, kcal: 310, source: "McDonald's USA nutrition information", checked: "2026-12" },
  { id: "big-mac", name: "McDonald's Big Mac", serving: "1 sandwich, as served (U.S.)", group: "takeout", protein: 25, kcal: 590, source: "McDonald's USA nutrition information", checked: "2026-12" },
  { id: "premier-shake", name: "Premier Protein shake", serving: "1 bottle, 11 fl oz, chocolate", group: "gym", protein: 30, kcal: 160, source: "Premier Protein product label", checked: "2026-12" },
  { id: "on-whey", name: "Optimum Nutrition Gold Standard whey", serving: "1 scoop (about 31 g), Double Rich Chocolate, mixed with water", group: "gym", protein: 24, kcal: 120, source: "Optimum Nutrition product label", checked: "2026-12" },
  { id: "jif", name: "Jif Creamy peanut butter", serving: "2 tbsp (32 g)", group: "snack", protein: 7, kcal: 190, source: "Jif product label", checked: "2026-12" },
];

export const roundProtein = (g: number) => Math.round(g);
/** FDA label rounding: nearest 5 up to 50 kcal, nearest 10 above. */
export const roundKcal = (k: number) => (k <= 50 ? Math.round(k / 5) * 5 : Math.round(k / 10) * 10);
