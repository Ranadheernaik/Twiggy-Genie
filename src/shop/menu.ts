import { asc, eq } from "drizzle-orm";
import type { User } from "@/auth/tokens";
import type { Database } from "@/db/client";
import { dishes, restaurants } from "@/db/schema";
import { AppError } from "@/errors";
import { etaMinutes } from "@/rules/delivery";
import { describeRestaurant } from "@/rules/describe";
import { findDishProblems } from "@/rules/dish";
import { explainProblem } from "./explain";

type RestaurantRow = typeof restaurants.$inferSelect;
type DishRow = typeof dishes.$inferSelect;

/** Restaurant facts that may be shown to a model. The raw description is left out. */
export function toRestaurantView(restaurant: RestaurantRow) {
  const { id, name, city, cuisine, rating, openHours, isOpen, priceBand } = restaurant;
  return {
    id,
    name,
    description: describeRestaurant(restaurant),
    city,
    cuisine,
    rating,
    openHours,
    isOpen,
    priceBand,
  };
}

export function toDishView(dish: DishRow, restaurant: RestaurantRow, user: User) {
  const { id, name, vegType, jainFriendly, spiceLevel, allergens, price, rating } = dish;
  return {
    id,
    name,
    vegType,
    jainFriendly,
    spiceLevel,
    allergens,
    price,
    rating,
    etaMinutes: etaMinutes(dish.prepMinutes, restaurant, user),
  };
}

/** The full menu. Dishes that the user can't order are included and say why. */
export async function getMenu(db: Database, user: User, restaurantId: string) {
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, restaurantId));
  if (!restaurant) throw new AppError("NOT_FOUND", `There is no restaurant ${restaurantId}.`);

  const rows = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurantId))
    .orderBy(asc(dishes.id));

  return {
    restaurant: toRestaurantView(restaurant),
    dishes: rows.map((dish) => {
      const problems = findDishProblems(user, dish, restaurant);
      return {
        ...toDishView(dish, restaurant, user),
        canOrder: problems.length === 0,
        reasons: problems.map(explainProblem),
      };
    }),
  };
}
