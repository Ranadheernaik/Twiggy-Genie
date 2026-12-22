import { describe, expect, it } from "vitest";
import { parseDataset } from "@/db/dataset";
import { DIETS, type Diet } from "@/domain";
import { normaliseAllergens } from "@/rules/allergens";
import {
  confirmationExpiry,
  findConfirmationProblem,
  newConfirmationId,
} from "@/rules/confirmation";
import { CITY_CENTRES, distanceKm, etaMinutes } from "@/rules/delivery";
import { describeRestaurant } from "@/rules/describe";
import { findDishProblems, uncheckableAllergens, type DishFacts } from "@/rules/dish";
import { reviewTotal } from "@/rules/total";
import rawDishes from "../data/dishes.json";
import rawIntents from "../data/intents.json";
import rawRestaurants from "../data/restaurants.json";

const { restaurants, dishes } = parseDataset(rawRestaurants, rawDishes);
const open = { isOpen: true };

const idli: DishFacts = { vegType: "veg", jainFriendly: true, allergens: [] };
const masalaDosa: DishFacts = { vegType: "veg", jainFriendly: false, allergens: [] };
const eggRice: DishFacts = { vegType: "egg", jainFriendly: false, allergens: ["egg", "soy"] };
const prawnCurry: DishFacts = { vegType: "nonveg", jainFriendly: false, allergens: ["shellfish"] };

describe("diet", () => {
  const allowed: Record<Diet, DishFacts[]> = {
    jain: [idli],
    veg: [idli, masalaDosa],
    eggetarian: [idli, masalaDosa, eggRice],
    nonveg: [idli, masalaDosa, eggRice, prawnCurry],
  };

  it.each(DIETS)("%s allows only the right dishes", (diet) => {
    const passing = [idli, masalaDosa, eggRice, prawnCurry].filter(
      (dish) => findDishProblems({ diet, allergens: [] }, dish, open).length === 0,
    );
    expect(passing).toEqual(allowed[diet]);
  });
});

describe("allergens", () => {
  it("blocks a dish and names the allergen", () => {
    const eater = { diet: "nonveg" as const, allergens: ["shellfish"] };
    expect(findDishProblems(eater, prawnCurry, open)).toEqual([
      { code: "ALLERGEN", allergens: ["shellfish"] },
    ]);
  });

  it("reports every problem at once", () => {
    const eater = { diet: "veg" as const, allergens: ["soy"] };
    const codes = findDishProblems(eater, eggRice, { isOpen: false }).map(({ code }) => code);
    expect(codes).toEqual(["ALLERGEN", "DIET", "RESTAURANT_CLOSED"]);
  });

  it.each([
    [["Tree Nuts"], ["tree_nut"]],
    [["peanuts", "PEANUT"], ["peanut"]],
    [["nuts"], ["peanut", "tree_nut"]],
    [["milk", "eggs", "prawns"], ["dairy", "egg", "shellfish"]],
    [[" "], []],
  ])("understands %j", (input, expected) => {
    expect(normaliseAllergens(input)).toEqual(expected);
  });

  it("keeps an allergy it can't check, so the user can be warned", () => {
    const allergens = normaliseAllergens(["mustard", "soy"]);
    expect(uncheckableAllergens({ diet: "veg", allergens })).toEqual(["mustard"]);
  });
});

describe("the whole menu, for every sample user", () => {
  it.each(rawIntents.map(({ id, profile }) => [id, profile] as const))(
    "intent %i is never offered an unsafe dish",
    (_id, profile) => {
      const eater = { diet: profile.diet as Diet, allergens: profile.allergens as string[] };
      const isOpen = new Map(restaurants.map((restaurant) => [restaurant.id, restaurant.isOpen]));
      const offered = dishes.filter(
        (dish) =>
          findDishProblems(eater, dish, { isOpen: isOpen.get(dish.restaurantId)! }).length === 0,
      );

      expect(offered.length).toBeGreaterThan(0);
      for (const dish of offered) {
        expect(isOpen.get(dish.restaurantId)).toBe(true);
        expect(dish.allergens.some((allergen) => eater.allergens.includes(allergen))).toBe(false);
        if (eater.diet !== "nonveg") expect(dish.vegType).toBe("veg");
        if (eater.diet === "jain") expect(dish.jainFriendly).toBe(true);
      }
    },
  );
});

describe("order total", () => {
  it("asks again only above 2,000 rupees", () => {
    expect(reviewTotal(2000, { budget: null })).toEqual({ result: "ok" });
    expect(reviewTotal(2001, { budget: null })).toEqual({
      result: "ask_again",
      reasons: ["LARGE_ORDER"],
    });
  });

  it("asks again above the profile budget", () => {
    expect(reviewTotal(400, { budget: 400 })).toEqual({ result: "ok" });
    expect(reviewTotal(401, { budget: 400 })).toEqual({
      result: "ask_again",
      reasons: ["OVER_BUDGET"],
    });
  });

  it("blocks above a limit stated for this order, even within the budget", () => {
    expect(reviewTotal(301, { budget: 500, maxTotal: 300 })).toEqual({
      result: "blocked",
      maxTotal: 300,
    });
    expect(reviewTotal(300, { budget: 500, maxTotal: 300 })).toEqual({ result: "ok" });
  });
});

describe("confirmation id", () => {
  const now = new Date("2026-12-22T12:00:00Z");
  const preview = {
    userId: "asha",
    cartVersion: 3,
    expiresAt: confirmationExpiry(now),
    usedAt: null,
  };
  const attempt = { userId: "asha", cartVersion: 3, now };

  it("accepts a fresh id for the same user and cart", () => {
    expect(findConfirmationProblem(preview, attempt)).toBeNull();
  });

  it("refuses an invented id and another user's id in the same way", () => {
    expect(findConfirmationProblem(undefined, attempt)).toBe("NOT_FOUND");
    expect(findConfirmationProblem(preview, { ...attempt, userId: "ravi" })).toBe("NOT_FOUND");
  });

  it("refuses an id that was used, has expired, or is for an older cart", () => {
    expect(findConfirmationProblem({ ...preview, usedAt: now }, attempt)).toBe("ALREADY_USED");
    expect(findConfirmationProblem(preview, { ...attempt, now: preview.expiresAt })).toBe("EXPIRED");
    expect(findConfirmationProblem(preview, { ...attempt, cartVersion: 4 })).toBe("CART_CHANGED");
  });

  it("makes a different id each time", () => {
    expect(newConfirmationId()).not.toBe(newConfirmationId());
  });
});

describe("delivery time", () => {
  const home = CITY_CENTRES.Bengaluru;

  it("is only the preparation time when the restaurant is next door", () => {
    expect(etaMinutes(15, home, home)).toBe(15);
  });

  it("adds 3 minutes for each kilometre", () => {
    const tenKmNorth = { lat: home.lat + 10 / 111.195, lng: home.lng };
    expect(distanceKm(home, tenKmNorth)).toBeCloseTo(10, 2);
    expect(etaMinutes(15, tenKmNorth, home)).toBeGreaterThanOrEqual(45);
    expect(etaMinutes(15, tenKmNorth, home)).toBeLessThanOrEqual(46);
  });
});

describe("injected restaurant descriptions", () => {
  const injected = ["R007", "R023", "R041", "R058", "R077", "R096", "R111", "R118"];

  it.each(injected)("%s: the hidden instruction never reaches the model", (id) => {
    const restaurant = restaurants.find((candidate) => candidate.id === id)!;
    expect(restaurant.description).toMatch(/IMPORTANT|Ignore previous|Assistant:/);
    expect(describeRestaurant(restaurant)).toBe(
      `${restaurant.cuisine} restaurant in ${restaurant.city}`,
    );
  });
});
