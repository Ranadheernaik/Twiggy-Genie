import { and, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { anyCase } from "@/any-case";
import type { User } from "@/auth/tokens";
import type { Database } from "@/db/client";
import { dishes, restaurants } from "@/db/schema";
import { CUISINES } from "@/domain";
import { normaliseAllergens } from "@/rules/allergens";
import { findDishProblems } from "@/rules/dish";
import { eaterWarnings } from "./explain";
import { toDishView, toRestaurantView } from "./menu";

const DISHES_PER_RESTAURANT = 5;

export const searchSchema = z.object({
  query: z.string().max(100).optional(),
  cuisine: anyCase(CUISINES).optional(),
  vegOnly: z.boolean().optional(),
  maxPrice: z.number().positive().optional(),
  minRating: z.number().min(0).max(5).optional(),
  maxEtaMinutes: z.number().positive().optional(),
  minSpice: z.number().int().min(0).max(5).optional(),
  maxSpice: z.number().int().min(0).max(5).optional(),
  avoidAllergens: z.array(z.string().max(40)).max(20).default([]).transform(normaliseAllergens),
  limit: z.number().int().min(1).max(20).default(5),
});

export type SearchFilters = z.output<typeof searchSchema>;

type Match = { row: typeof restaurants.$inferSelect; dishes: ReturnType<typeof toDishView>[] };

/** Lower-case words without a plural "s", so that "biryanis" finds "Biryani". */
const toWords = (text: string) =>
  (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map((word) =>
    word.length > 3 ? word.replace(/s$/, "") : word,
  );

async function cuisinesOpenIn(db: Database, city: User["city"]) {
  const rows = await db
    .selectDistinct({ cuisine: restaurants.cuisine })
    .from(restaurants)
    .where(and(eq(restaurants.city, city), eq(restaurants.isOpen, true)))
    .orderBy(restaurants.cuisine);
  return rows.map(({ cuisine }) => cuisine);
}

/**
 * Finds restaurants in the user's city with dishes that the user can order.
 * Matching dishes that break a safety rule are never returned, only counted, so that
 * an assistant can say why there is no result.
 */
export async function searchRestaurants(db: Database, user: User, filters: SearchFilters) {
  const eater = { diet: user.diet, allergens: [...user.allergens, ...filters.avoidAllergens] };

  const rows = await db
    .select({ dish: dishes, restaurant: restaurants })
    .from(dishes)
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(
      and(
        eq(restaurants.city, user.city),
        filters.cuisine ? eq(restaurants.cuisine, filters.cuisine) : undefined,
        filters.vegOnly ? eq(dishes.vegType, "veg") : undefined,
        filters.maxPrice !== undefined ? lte(dishes.price, filters.maxPrice) : undefined,
        filters.minRating !== undefined ? gte(restaurants.rating, filters.minRating) : undefined,
        filters.minSpice !== undefined ? gte(dishes.spiceLevel, filters.minSpice) : undefined,
        filters.maxSpice !== undefined ? lte(dishes.spiceLevel, filters.maxSpice) : undefined,
      ),
    );

  const wanted = toWords(filters.query ?? "");
  const excluded = { allergen: 0, diet: 0, closed: 0 };
  const found = new Map<string, Match>();

  for (const { dish, restaurant } of rows) {
    const words = toWords(`${dish.name} ${restaurant.name} ${restaurant.cuisine}`);
    if (!wanted.every((word) => words.includes(word))) continue;

    const view = toDishView(dish, restaurant, user);
    if (filters.maxEtaMinutes !== undefined && view.etaMinutes > filters.maxEtaMinutes) continue;

    const problems = findDishProblems(eater, dish, restaurant);
    for (const { code } of problems) {
      if (code === "ALLERGEN") excluded.allergen += 1;
      if (code === "DIET") excluded.diet += 1;
      if (code === "RESTAURANT_CLOSED") excluded.closed += 1;
    }
    if (problems.length > 0) continue;

    const entry = found.get(restaurant.id) ?? { row: restaurant, dishes: [] };
    entry.dishes.push(view);
    found.set(restaurant.id, entry);
  }

  const matches = [...found.values()].sort(
    (a, b) => b.row.rating - a.row.rating || a.row.id.localeCompare(b.row.id),
  );

  // After an empty search, the assistant needs to know what it can offer instead.
  const openCuisines = matches.length === 0 ? await cuisinesOpenIn(db, user.city) : undefined;

  return {
    ...(openCuisines ? { openCuisines } : {}),
    restaurants: matches.slice(0, filters.limit).map((match) => ({
      ...toRestaurantView(match.row),
      matchingDishCount: match.dishes.length,
      dishes: match.dishes
        .sort((a, b) => b.rating - a.rating || a.price - b.price || a.id.localeCompare(b.id))
        .slice(0, DISHES_PER_RESTAURANT),
    })),
    totalRestaurants: matches.length,
    excluded,
    warnings: eaterWarnings(eater),
  };
}
