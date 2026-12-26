import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import type { Database } from "@/db/client";
import { orderItems, orders, restaurants } from "@/db/schema";

const ORDERS_TO_COMPARE = 20;

export type UsualOrder = {
  restaurantName: string;
  items: { dishId: string; name: string; quantity: number }[];
  times: number;
};

/** The set of dishes that the user ordered most often. The newest one wins a tie. */
export async function findUsualOrder(db: Database, userId: string): Promise<UsualOrder | null> {
  const recent = await db
    .select({ id: orders.id, restaurantName: restaurants.name })
    .from(orders)
    .innerJoin(restaurants, eq(restaurants.id, orders.restaurantId))
    .where(and(eq(orders.userId, userId), isNull(orders.cancelledAt)))
    .orderBy(desc(orders.placedAt))
    .limit(ORDERS_TO_COMPARE);
  if (recent.length === 0) return null;

  const items = await db
    .select()
    .from(orderItems)
    .where(inArray(orderItems.orderId, recent.map(({ id }) => id)))
    .orderBy(orderItems.dishId);

  const bySameDishes = new Map<string, UsualOrder>();
  for (const { id, restaurantName } of recent) {
    const lines = items.filter(({ orderId }) => orderId === id);
    const key = lines.map(({ dishId }) => dishId).join();
    const seen = bySameDishes.get(key);
    if (seen) seen.times += 1;
    else {
      bySameDishes.set(key, {
        restaurantName,
        items: lines.map(({ dishId, name, quantity }) => ({ dishId, name, quantity })),
        times: 1,
      });
    }
  }
  return [...bySameDishes.values()].reduce((best, next) => (next.times > best.times ? next : best));
}
