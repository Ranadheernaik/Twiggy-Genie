import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { User } from "@/auth/tokens";
import type { Database } from "@/db/client";
import { cartItems, carts, dishes, restaurants } from "@/db/schema";
import { AppError } from "@/errors";
import { normaliseAllergens } from "@/rules/allergens";
import { etaMinutes } from "@/rules/delivery";
import { findDishProblems } from "@/rules/dish";
import { explainProblem, explainProblems } from "./explain";

const MAX_QUANTITY = 50;

export const cartChangeSchema = z.object({
  dishId: z.string().max(20),
  quantity: z.number().int().min(0).max(MAX_QUANTITY).default(1),
  mode: z.enum(["add", "set"]).default("add"),
  replaceCart: z.boolean().default(false),
  avoidAllergens: z.array(z.string().max(40)).max(20).default([]).transform(normaliseAllergens),
});

export type CartChange = z.output<typeof cartChangeSchema>;

/**
 * Locks the user's cart until the transaction ends, creating it on first use.
 * Every change and every order takes this lock first, so they can't overlap.
 */
export async function lockCart(tx: Database, userId: string) {
  await tx.insert(carts).values({ userId }).onConflictDoNothing({ target: carts.userId });
  const [cart] = await tx.select().from(carts).where(eq(carts.userId, userId)).for("update");
  return cart!;
}

/** Empties the cart and ends its group link. The new version cancels every preview of the old contents. */
export async function emptyCart(tx: Database, cartId: string) {
  await tx.delete(cartItems).where(eq(cartItems.cartId, cartId));
  await tx
    .update(carts)
    .set({ restaurantId: null, shareId: null, sharedUntil: null, version: sql`${carts.version} + 1` })
    .where(eq(carts.id, cartId));
}

/** The cart as the user sees it. Each item is checked again, because a profile can change. */
export async function viewCart(db: Database, user: User) {
  const rows = await db
    .select({ quantity: cartItems.quantity, dish: dishes, restaurant: restaurants })
    .from(cartItems)
    .innerJoin(carts, eq(carts.id, cartItems.cartId))
    .innerJoin(dishes, eq(dishes.id, cartItems.dishId))
    .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
    .where(eq(carts.userId, user.id))
    .orderBy(asc(dishes.id));

  const restaurant = rows[0]?.restaurant;
  const slowestDish = Math.max(0, ...rows.map(({ dish }) => dish.prepMinutes));

  return {
    restaurant: restaurant
      ? { id: restaurant.id, name: restaurant.name, city: restaurant.city }
      : null,
    items: rows.map(({ dish, quantity }) => ({
      dishId: dish.id,
      name: dish.name,
      unitPrice: dish.price,
      quantity,
      lineTotal: dish.price * quantity,
      problems: findDishProblems(user, dish, restaurant!).map(explainProblem),
    })),
    total: rows.reduce((sum, { dish, quantity }) => sum + dish.price * quantity, 0),
    etaMinutes: restaurant ? etaMinutes(slowestDish, restaurant, user) : null,
  };
}

export type CartView = Awaited<ReturnType<typeof viewCart>>;

/** Adds a dish, or sets its quantity. A quantity of 0 in "set" mode removes it. */
export async function changeCart(db: Database, user: User, change: CartChange): Promise<CartView> {
  return db.transaction(async (tx) => {
    const cart = await lockCart(tx, user.id);

    const [row] = await tx
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(restaurants.id, dishes.restaurantId))
      .where(eq(dishes.id, change.dishId));
    if (!row) throw new AppError("NOT_FOUND", `There is no dish ${change.dishId}.`);
    const { dish, restaurant } = row;

    const isThisDish = and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dish.id));
    const [existing] = await tx.select().from(cartItems).where(isThisDish);
    const quantity =
      change.mode === "set" ? change.quantity : (existing?.quantity ?? 0) + change.quantity;

    // Removing is always allowed, even for a dish that has become unsafe.
    if (change.mode === "set" && quantity === 0) {
      await tx.delete(cartItems).where(isThisDish);
      const [left] = await tx.select().from(cartItems).where(eq(cartItems.cartId, cart.id)).limit(1);
      await tx
        .update(carts)
        .set({ version: cart.version + 1, restaurantId: left ? cart.restaurantId : null })
        .where(eq(carts.id, cart.id));
      return viewCart(tx, user);
    }

    if (quantity < 1 || quantity > MAX_QUANTITY) {
      throw new AppError("INVALID_INPUT", `The quantity must be between 1 and ${MAX_QUANTITY}.`);
    }

    const eater = { diet: user.diet, allergens: [...user.allergens, ...change.avoidAllergens] };
    const problems = findDishProblems(eater, dish, restaurant);
    if (problems.length > 0) {
      throw new AppError(
        "DISH_NOT_ALLOWED",
        `${dish.name} was not added. ${explainProblems(problems)}`,
      );
    }

    if (cart.restaurantId && cart.restaurantId !== restaurant.id) {
      if (!change.replaceCart) {
        throw new AppError(
          "DIFFERENT_RESTAURANT",
          "The cart holds dishes from another restaurant, and one order can have only one. Ask the user before replacing the cart.",
        );
      }
      await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    }

    await tx
      .insert(cartItems)
      .values({ cartId: cart.id, dishId: dish.id, quantity })
      .onConflictDoUpdate({ target: [cartItems.cartId, cartItems.dishId], set: { quantity } });
    await tx
      .update(carts)
      .set({ version: cart.version + 1, restaurantId: restaurant.id })
      .where(eq(carts.id, cart.id));

    return viewCart(tx, user);
  });
}

export async function clearCart(db: Database, user: User): Promise<CartView> {
  return db.transaction(async (tx) => {
    const cart = await lockCart(tx, user.id);
    await emptyCart(tx, cart.id);
    return viewCart(tx, user);
  });
}
