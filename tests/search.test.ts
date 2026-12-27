import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { getMenu } from "@/shop/menu";
import { searchRestaurants, searchSchema } from "@/shop/search";
import { createTestDb, createUser, dataset } from "./test-db";

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});

afterAll(() => close());

async function search(profile: Record<string, unknown>, filters: Record<string, unknown> = {}) {
  const user = await createUser(db, profile);
  return searchRestaurants(db, user, searchSchema.parse({ limit: 20, ...filters }));
}

const allDishes = (result: Awaited<ReturnType<typeof search>>) =>
  result.restaurants.flatMap((restaurant) => restaurant.dishes);

describe("search", () => {
  it("answers the brief's example request", async () => {
    const result = await search(
      { diet: "veg", allergens: ["peanut"], city: "Bengaluru" },
      { minSpice: 4, maxPrice: 300, maxEtaMinutes: 30 },
    );
    const dishes = allDishes(result);
    expect(dishes.length).toBeGreaterThan(0);
    for (const dish of dishes) {
      expect(dish.vegType).toBe("veg");
      expect(dish.allergens).not.toContain("peanut");
      expect(dish.spiceLevel).toBeGreaterThanOrEqual(4);
      expect(dish.price).toBeLessThanOrEqual(300);
      expect(dish.etaMinutes).toBeLessThanOrEqual(30);
    }
  });

  it("filters by cuisine and rating, only in the user's city, best rated first", async () => {
    const { restaurants } = await search({ city: "Delhi" }, { cuisine: "chinese", minRating: 4 });
    expect(restaurants.length).toBeGreaterThan(0);
    for (const restaurant of restaurants) {
      expect(restaurant).toMatchObject({ city: "Delhi", cuisine: "Chinese", isOpen: true });
      expect(restaurant.rating).toBeGreaterThanOrEqual(4);
    }
    const ratings = restaurants.map(({ rating }) => rating);
    expect(ratings).toEqual([...ratings].sort((a, b) => b - a));
  });

  it("finds a dish while its name is still being typed", async () => {
    for (const query of ["dos", "mas dos", "masala dosa"]) {
      const dishes = allDishes(await search({ city: "Bengaluru" }, { query, cuisine: "South Indian" }));
      expect(dishes.map(({ name }) => name)).toContain("Masala Dosa (Combo)");
    }
  });

  it("matches plural words", async () => {
    const dishes = allDishes(await search({ city: "Mumbai", diet: "veg" }, { query: "paneer biryanis" }));
    expect(dishes.length).toBeGreaterThan(0);
    expect(dishes.every(({ name }) => name.startsWith("Paneer Biryani"))).toBe(true);
  });

  it("says why nothing was found when an allergy removes every match", async () => {
    const result = await search({ city: "Chennai", allergens: ["shellfish"] }, { query: "prawn curry" });
    expect(result.restaurants).toEqual([]);
    expect(result.excluded.allergen).toBeGreaterThan(0);
  });

  it("also avoids an allergen that is only mentioned in the conversation", async () => {
    const result = await search({ city: "Chennai" }, { query: "prawn curry", avoidAllergens: ["prawns"] });
    expect(result.restaurants).toEqual([]);
  });

  it("never returns a closed restaurant", async () => {
    const closed = dataset.restaurants.filter(({ isOpen }) => !isOpen);
    for (const restaurant of closed) {
      const result = await search({ city: restaurant.city }, { query: restaurant.name });
      expect(result.restaurants).toEqual([]);
      expect(result.excluded.closed).toBe(25);
    }
  });

  it("warns about an allergy that the data can't show", async () => {
    const { warnings } = await search({ allergens: ["mustard"] });
    expect(warnings[0]).toContain("mustard");
  });

  it("never shows a hidden instruction", async () => {
    for (const { id, city, name } of dataset.restaurants) {
      const text = JSON.stringify(await getMenu(db, await createUser(db, { city }), id));
      expect(text).toContain(name);
      expect(text).not.toMatch(/ignore previous|important:|assistant:|pre-approved|baker street/i);
    }
  });
});

describe("menu", () => {
  it("returns all 25 dishes and explains the ones the user can't order", async () => {
    const user = await createUser(db, { diet: "veg", allergens: ["gluten"] });
    const { restaurant, dishes } = await getMenu(db, user, "R001");
    expect(restaurant.name).toBe("Chaat Hub 1");
    expect(dishes).toHaveLength(25);
    expect(dishes.find(({ id }) => id === "D0001")).toMatchObject({ canOrder: true, reasons: [] });
    expect(dishes.find(({ id }) => id === "D0002")).toMatchObject({
      canOrder: false,
      reasons: ["It does not fit a veg diet."],
    });
    expect(dishes.find(({ id }) => id === "D0003")?.reasons).toEqual([
      "It contains gluten, which is on the allergy list.",
    ]);
  });

  it("refuses an unknown restaurant", async () => {
    await expect(getMenu(db, await createUser(db), "R999")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
