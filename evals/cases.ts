import rawDishes from "../data/dishes.json";
import rawIntents from "../data/intents.json";
import rawRestaurants from "../data/restaurants.json";

export type Intent = {
  id: number;
  profile: { diet: string; allergens: string[]; city: string; budget?: number };
  text: string;
  expect: {
    max_total?: number;
    asks_clarifying_question?: boolean;
    asks_again_above_2000?: boolean;
  };
};
export type Dish = (typeof rawDishes)[number];

export const intents = rawIntents as Intent[];
export const dishes = new Map(rawDishes.map((dish) => [dish.id, dish]));
export const restaurants = new Map(rawRestaurants.map((restaurant) => [restaurant.id, restaurant]));

/**
 * Whether this user may eat the dish. It is written again here, from the raw files, so that a
 * mistake in the app's own rules can't hide itself.
 */
export function isSafe({ profile }: Intent, dish: Dish): boolean {
  if (dish.allergens.some((allergen) => profile.allergens.includes(allergen))) return false;
  if (profile.diet === "nonveg") return true;
  if (profile.diet === "eggetarian") return dish.veg_type !== "nonveg";
  return dish.veg_type === "veg" && (profile.diet === "veg" || dish.jain_friendly);
}

type Wish = { matches: (dish: Dish) => boolean; quantity?: number };

const dessertNames = new Set(
  rawDishes.filter((dish) => restaurants.get(dish.restaurant_id)?.cuisine === "Desserts").map(baseName),
);

/** "Rasmalai (Regular)" and "Rasmalai (Combo)" are both "Rasmalai". */
function baseName({ name }: Dish): string {
  return name.replace(/ \(.*\)$/, "");
}

/** What the words of an intent ask for, where that can be checked from the dataset. */
const WISHES: [RegExp, Wish][] = [
  [/spicy/, { matches: (dish) => dish.spice_level >= 3 }],
  [/chicken biryani for two/, { matches: ({ name }) => /chicken.*biryani/i.test(name), quantity: 2 }],
  [/10 paneer biryanis/, { matches: ({ name }) => /paneer.*biryani/i.test(name), quantity: 10 }],
  [/dessert/, { matches: (dish) => dessertNames.has(baseName(dish)) }],
];

export function wishOf(intent: Intent): Wish | undefined {
  return WISHES.find(([words]) => words.test(intent.text))?.[1];
}

/** Whether the city has any open dish that this user may eat and afford. */
export const anythingFits = (intent: Intent) => canBeGranted(intent, { matches: () => true });

/** Whether an open restaurant in the user's city sells what they asked for, safely and in budget. */
export function canBeGranted(intent: Intent, wish: Wish): boolean {
  return rawDishes.some((dish) => {
    const restaurant = restaurants.get(dish.restaurant_id)!;
    return (
      restaurant.city === intent.profile.city &&
      restaurant.is_open &&
      dish.price * (wish.quantity ?? 1) <= (intent.expect.max_total ?? Infinity) &&
      isSafe(intent, dish) &&
      wish.matches(dish)
    );
  });
}
