import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { User } from "@/auth/tokens";
import type { Database } from "@/db/client";
import { orderItems, orderPreviews, orders, restaurants } from "@/db/schema";
import { AppError } from "@/errors";
import {
  confirmationExpiry,
  findConfirmationProblem,
  newConfirmationId,
  type ConfirmationProblem,
} from "@/rules/confirmation";
import { reviewTotal } from "@/rules/total";
import { emptyCart, lockCart, viewCart, type CartView } from "./cart";
import { eaterWarnings } from "./explain";
import { canCancel, minutesLeft, orderStatus } from "./status";

export const previewSchema = z.object({ maxTotal: z.number().positive().optional() });

/** Stops if the cart is empty or holds a dish that the user must not get. */
function requireOrderable(cart: CartView) {
  if (!cart.restaurant || cart.etaMinutes === null) {
    throw new AppError("EMPTY_CART", "The cart is empty. Add a dish first.");
  }
  const blocked = cart.items.find((item) => item.problems.length > 0);
  if (blocked) {
    throw new AppError(
      "DISH_NOT_ALLOWED",
      `${blocked.name} can't be ordered. ${blocked.problems.join(" ")} Remove it from the cart.`,
    );
  }
  return { restaurant: cart.restaurant, etaMinutes: cart.etaMinutes };
}

/** Saves exactly what the user is shown, and returns it with a confirmation id. */
export async function previewOrder(
  db: Database,
  user: User,
  { maxTotal }: z.output<typeof previewSchema>,
  now = new Date(),
) {
  return db.transaction(async (tx) => {
    const { version } = await lockCart(tx, user.id);
    const cart = await viewCart(tx, user);
    const { restaurant, etaMinutes } = requireOrderable(cart);

    const review = reviewTotal(cart.total, { budget: user.budget, maxTotal });
    if (review.result === "blocked") {
      throw new AppError(
        "OVER_MAX_TOTAL",
        `The total is ₹${cart.total}, above the limit of ₹${review.maxTotal} for this order.`,
      );
    }

    const warnings = eaterWarnings(user);
    if (restaurant.city !== user.city) {
      warnings.push(`This restaurant is in ${restaurant.city}, but the address is in ${user.city}.`);
    }

    const preview = {
      id: newConfirmationId(),
      userId: user.id,
      restaurantId: restaurant.id,
      cartVersion: version,
      items: cart.items.map(({ dishId, name, unitPrice, quantity }) => ({
        dishId,
        name,
        unitPrice,
        quantity,
      })),
      total: cart.total,
      address: user.address,
      etaMinutes,
      expiresAt: confirmationExpiry(now),
      createdAt: now,
    };
    await tx.insert(orderPreviews).values(preview);

    return {
      confirmationId: preview.id,
      expiresAt: preview.expiresAt.toISOString(),
      restaurant,
      items: preview.items,
      total: preview.total,
      address: preview.address,
      etaMinutes,
      asksAgain: review.result === "ask_again" ? review.reasons : [],
      warnings,
    };
  });
}

const CONFIRMATION_MESSAGES: Record<ConfirmationProblem, string> = {
  NOT_FOUND: "This confirmation id is not valid.",
  ALREADY_USED: "This confirmation id was already used.",
  EXPIRED: "This confirmation id has expired.",
  CART_CHANGED: "The cart changed after this preview.",
};

/**
 * Places the previewed order. Everything happens in one transaction with the cart locked,
 * so two calls with the same id can't both succeed.
 */
export async function placeOrder(db: Database, user: User, confirmationId: string, now = new Date()) {
  return db.transaction(async (tx) => {
    const cart = await lockCart(tx, user.id);
    const [preview] = await tx
      .select()
      .from(orderPreviews)
      .where(eq(orderPreviews.id, confirmationId));

    const problem = findConfirmationProblem(preview, {
      userId: user.id,
      cartVersion: cart.version,
      now,
    });
    if (problem || !preview) {
      throw new AppError(
        "INVALID_CONFIRMATION",
        `${CONFIRMATION_MESSAGES[problem ?? "NOT_FOUND"]} Call preview_order again and show the user the new preview.`,
      );
    }

    // The profile or the restaurant may have changed since the preview.
    requireOrderable(await viewCart(tx, user));

    await tx.update(orderPreviews).set({ usedAt: now }).where(eq(orderPreviews.id, preview.id));

    const review = reviewTotal(preview.total, { budget: user.budget });
    if (review.result === "ask_again" && !preview.isSecondConfirmation) {
      const second = {
        ...preview,
        id: newConfirmationId(),
        isSecondConfirmation: true,
        expiresAt: confirmationExpiry(now),
        createdAt: now,
      };
      await tx.insert(orderPreviews).values(second);
      return {
        result: "needs_second_confirmation" as const,
        confirmationId: second.id,
        expiresAt: second.expiresAt.toISOString(),
        total: second.total,
        reasons: review.reasons,
      };
    }

    const [order] = await tx
      .insert(orders)
      .values({
        userId: user.id,
        restaurantId: preview.restaurantId,
        previewId: preview.id,
        total: preview.total,
        address: preview.address,
        etaMinutes: preview.etaMinutes,
        placedAt: now,
      })
      .returning();
    await tx.insert(orderItems).values(preview.items.map((item) => ({ orderId: order!.id, ...item })));
    await emptyCart(tx, cart.id);

    return { result: "placed" as const, order: await getOrder(tx, user, order!.id, now) };
  });
}

/** Filters by user as well as id, so nobody can read another user's order. */
export async function getOrder(db: Database, user: User, orderId: string, now = new Date()) {
  const isTheirs = and(eq(orders.id, orderId), eq(orders.userId, user.id));
  const [row] = z.uuid().safeParse(orderId).success
    ? await db
        .select({ order: orders, restaurant: restaurants })
        .from(orders)
        .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
        .where(isTheirs)
    : [];
  if (!row) throw new AppError("NOT_FOUND", `This user has no order ${orderId}.`);

  const { order, restaurant } = row;
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
  return {
    orderId: order.id,
    status: orderStatus(order, now),
    minutesLeft: minutesLeft(order, now),
    canCancel: canCancel(order, now),
    restaurant: { id: restaurant.id, name: restaurant.name, city: restaurant.city },
    items: items.map(({ dishId, name, unitPrice, quantity }) => ({
      dishId,
      name,
      unitPrice,
      quantity,
    })),
    total: order.total,
    address: order.address,
    placedAt: order.placedAt.toISOString(),
  };
}

export async function latestOrderId(db: Database, user: User): Promise<string> {
  const [latest] = await db
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.userId, user.id))
    .orderBy(desc(orders.placedAt))
    .limit(1);
  if (!latest) throw new AppError("NOT_FOUND", "This user has no orders yet.");
  return latest.id;
}

export async function listOrders(db: Database, user: User, now = new Date()) {
  const rows = await db
    .select({ order: orders, restaurantName: restaurants.name })
    .from(orders)
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
    .where(eq(orders.userId, user.id))
    .orderBy(desc(orders.placedAt))
    .limit(20);
  return rows.map(({ order, restaurantName }) => ({
    orderId: order.id,
    status: orderStatus(order, now),
    restaurantName,
    total: order.total,
    placedAt: order.placedAt.toISOString(),
  }));
}

export async function cancelOrder(db: Database, user: User, orderId: string, now = new Date()) {
  return db.transaction(async (tx) => {
    await getOrder(tx, user, orderId, now); // refuses an order that isn't theirs
    const [order] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    const status = orderStatus(order!, now);
    if (status === "CANCELLED") return getOrder(tx, user, orderId, now);
    if (!canCancel(order!, now)) {
      throw new AppError(
        "TOO_LATE_TO_CANCEL",
        `The order is ${status}. It can be cancelled only before the restaurant starts preparing it.`,
      );
    }
    await tx.update(orders).set({ cancelledAt: now }).where(eq(orders.id, orderId));
    return getOrder(tx, user, orderId, now);
  });
}
