import { randomBytes } from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import type { User } from "@/auth/tokens";
import type { Database } from "@/db/client";
import { cartItems, carts, users } from "@/db/schema";
import { AppError } from "@/errors";
import { normaliseAllergens } from "@/rules/allergens";
import { changeCart, lockCart, viewCart } from "./cart";
import { getMenu } from "./menu";

/**
 * Group orders. The host shares a link to their cart, and friends add dishes from it.
 * A friend has no account and can only add: the host alone removes, previews and orders.
 */

const LINK_LASTS_MS = 2 * 60 * 60 * 1000;
const MOST_ITEMS = 30;

export const friendDishSchema = z.object({
  name: z
    .string()
    .trim()
    .regex(/^[\p{L}\p{M}\p{N} ]{1,20}$/u, "Your name can have up to 20 letters and numbers."),
  dishId: z.string().max(20),
  avoidAllergens: z.array(z.string().max(40)).max(20).default([]).transform(normaliseAllergens),
});

/** Starts a group order, or extends the one that is running. Its link stays the same. */
export async function startGroup(db: Database, user: User, now = new Date()) {
  await db.transaction(async (tx) => {
    const cart = await lockCart(tx, user.id);
    if (!cart.restaurantId) {
      throw new AppError("EMPTY_CART", "Add a dish first, so that your friends see that restaurant.");
    }
    const isRunning = cart.sharedUntil !== null && cart.sharedUntil > now;
    await tx
      .update(carts)
      .set({
        shareId: isRunning ? cart.shareId : randomBytes(16).toString("base64url"),
        sharedUntil: new Date(now.getTime() + LINK_LASTS_MS),
      })
      .where(eq(carts.id, cart.id));
  });
  return viewSharedCart(db, user, now);
}

export async function stopGroup(db: Database, user: User) {
  await db.update(carts).set({ shareId: null, sharedUntil: null }).where(eq(carts.userId, user.id));
  return viewSharedCart(db, user);
}

/**
 * The host's cart with the link and who added what. This is only for the web page:
 * friends type their own names, so Genie and the MCP tools use viewCart, which has none.
 */
export async function viewSharedCart(db: Database, user: User, now = new Date()) {
  const [cart, [shared], items] = await Promise.all([
    viewCart(db, user),
    db
      .select({ shareId: carts.shareId })
      .from(carts)
      .where(and(eq(carts.userId, user.id), gt(carts.sharedUntil, now))),
    db
      .select({ dishId: cartItems.dishId, addedBy: cartItems.addedBy })
      .from(cartItems)
      .innerJoin(carts, eq(carts.id, cartItems.cartId))
      .where(eq(carts.userId, user.id)),
  ]);
  const addedBy: Record<string, string[]> = Object.fromEntries(
    items.map((item) => [item.dishId, item.addedBy]),
  );
  return { ...cart, shareId: shared?.shareId ?? null, addedBy };
}

export type SharedCart = Awaited<ReturnType<typeof viewSharedCart>>;

async function findHost(db: Database, shareId: string, now: Date): Promise<User> {
  const [row] = await db
    .select({ host: users })
    .from(carts)
    .innerJoin(users, eq(users.id, carts.userId))
    .where(and(eq(carts.shareId, shareId), gt(carts.sharedUntil, now)));
  if (!row) throw new AppError("NOT_FOUND", "This group order has ended. Ask your friend for a new link.");
  return row.host;
}

/** What a friend sees. Nothing about the host: no address, diet or allergies. */
export async function viewGroup(db: Database, shareId: string, now = new Date()) {
  const host = await findHost(db, shareId, now);
  const cart = await viewSharedCart(db, host, now);
  const menu = cart.restaurant && (await getMenu(db, host, cart.restaurant.id));
  return {
    restaurantName: cart.restaurant?.name ?? null,
    // The host's own rules still apply, so a dish that the host can't order is left out.
    dishes: (menu?.dishes ?? [])
      .filter(({ canOrder }) => canOrder)
      .map(({ id, name, price, vegType, spiceLevel, allergens }) => ({
        id,
        name,
        price,
        vegType,
        spiceLevel,
        allergens,
      })),
    items: cart.items.map(({ dishId, name, quantity, lineTotal }) => ({
      dishId,
      name,
      quantity,
      lineTotal,
      addedBy: cart.addedBy[dishId] ?? [],
    })),
    total: cart.total,
  };
}

export type GroupView = Awaited<ReturnType<typeof viewGroup>>;

/** Adds one dish for a friend. The cart's version goes up, so an earlier preview can't be ordered. */
export async function addForFriend(
  db: Database,
  shareId: string,
  { name, dishId, avoidAllergens }: z.output<typeof friendDishSchema>,
  now = new Date(),
): Promise<GroupView> {
  await db.transaction(async (tx) => {
    const host = await findHost(tx, shareId, now);
    const cart = await lockCart(tx, host.id);
    // Checked again under the lock: the host may have ordered or stopped a moment ago.
    if (cart.shareId !== shareId || !cart.restaurantId) {
      throw new AppError("NOT_FOUND", "The cart is empty now. Ask your friend to add a dish first.");
    }
    const [{ count } = { count: 0 }] = await tx
      .select({ count: sql<number>`coalesce(sum(${cartItems.quantity}), 0)::int` })
      .from(cartItems)
      .where(eq(cartItems.cartId, cart.id));
    if (count >= MOST_ITEMS) {
      throw new AppError("INVALID_INPUT", `A group order can have up to ${MOST_ITEMS} items.`);
    }

    try {
      await changeCart(tx, host, { dishId, quantity: 1, mode: "add", replaceCart: false, avoidAllergens });
    } catch (error) {
      // The usual reason would tell a friend about the host's diet or allergies.
      if (error instanceof AppError && error.code === "DISH_NOT_ALLOWED") {
        throw new AppError("DISH_NOT_ALLOWED", "That dish doesn’t fit everyone in this group order.");
      }
      throw error;
    }
    await tx
      .update(cartItems)
      .set({ addedBy: sql`array_append(array_remove(${cartItems.addedBy}, ${name}), ${name})` })
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dishId)));
  });
  return viewGroup(db, shareId, now);
}
