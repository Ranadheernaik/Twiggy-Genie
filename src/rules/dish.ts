import type { Allergen, Diet, VegType } from "@/domain";
import { isKnownAllergen } from "./allergens";

export type Eater = { diet: Diet; allergens: string[] };

export type DishFacts = {
  vegType: VegType;
  jainFriendly: boolean;
  allergens: Allergen[];
};

export type DishProblem =
  | { code: "ALLERGEN"; allergens: Allergen[] }
  | { code: "DIET"; diet: Diet }
  | { code: "RESTAURANT_CLOSED" };

function fitsDiet(diet: Diet, dish: DishFacts): boolean {
  switch (diet) {
    case "veg":
      return dish.vegType === "veg";
    case "jain":
      return dish.vegType === "veg" && dish.jainFriendly;
    case "eggetarian":
      return dish.vegType === "veg" || dish.vegType === "egg";
    case "nonveg":
      return true;
  }
}

/**
 * The one safety check for a dish. An empty result means that the user can order it.
 * Search, add to cart, preview and place order all call this function.
 */
export function findDishProblems(
  eater: Eater,
  dish: DishFacts,
  restaurant: { isOpen: boolean },
): DishProblem[] {
  const problems: DishProblem[] = [];

  const unsafe = dish.allergens.filter((allergen) => eater.allergens.includes(allergen));
  if (unsafe.length > 0) problems.push({ code: "ALLERGEN", allergens: unsafe });

  if (!fitsDiet(eater.diet, dish)) problems.push({ code: "DIET", diet: eater.diet });

  if (!restaurant.isOpen) problems.push({ code: "RESTAURANT_CLOSED" });

  return problems;
}

/** Allergies that the dataset doesn't label. The user must be told that we can't check them. */
export function uncheckableAllergens(eater: Eater): string[] {
  return eater.allergens.filter((allergen) => !isKnownAllergen(allergen));
}
