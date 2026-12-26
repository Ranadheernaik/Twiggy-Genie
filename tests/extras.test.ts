import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { User } from "@/auth/tokens";
import type { Database } from "@/db/client";
import { cartChangeSchema, changeCart } from "@/shop/cart";
import { watchOrder } from "@/shop/live";
import { cancelOrder, placeOrder, previewOrder } from "@/shop/orders";
import { searchRestaurants, searchSchema } from "@/shop/search";
import { findUsualOrder } from "@/shop/usual";
import { createTestDb, createUser, dataset } from "./test-db";

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});

afterAll(() => close());

const open = new Set(dataset.restaurants.filter(({ isOpen }) => isOpen).map(({ id }) => id));
const [dosa, thali] = dataset.dishes.filter(({ restaurantId }) => open.has(restaurantId));

async function order(user: User, dishId: string, at: Date) {
  await changeCart(db, user, cartChangeSchema.parse({ dishId, replaceCart: true }));
  const { confirmationId } = await previewOrder(db, user, {}, at);
  const placed = await placeOrder(db, user, confirmationId, at);
  if (placed.result !== "placed") throw new Error("not placed");
  return placed.order.orderId;
}

describe("the usual order", () => {
  it("is the set of dishes ordered most often, without cancelled orders", async () => {
    const user = await createUser(db);
    expect(await findUsualOrder(db, user.id)).toBeNull();
    const now = Date.now();
    await order(user, dosa!.id, new Date(now - 3000));
    await order(user, dosa!.id, new Date(now - 2000));
    await order(user, thali!.id, new Date(now - 1000));
    expect(await findUsualOrder(db, user.id)).toMatchObject({ items: [{ dishId: dosa!.id }], times: 2 });

    await cancelOrder(db, user, await order(user, thali!.id, new Date(now)));
    expect(await findUsualOrder(db, user.id)).toMatchObject({ times: 2 });
  });
});

describe("live tracking", () => {
  it("sends the order at once, then each change, and stops at the end", async () => {
    const user = await createUser(db);
    const orderId = await order(user, dosa!.id, new Date());
    const seen: string[] = [];
    for await (const { status } of watchOrder(db, user, orderId, new AbortController().signal, 5)) {
      seen.push(status);
      if (status === "PLACED") await cancelOrder(db, user, orderId);
    }
    expect(seen).toEqual(["PLACED", "CANCELLED"]);
  });

  it("stops when nobody listens any more", async () => {
    const user = await createUser(db);
    const orderId = await order(user, dosa!.id, new Date());
    const listener = new AbortController();
    const seen: string[] = [];
    for await (const { status } of watchOrder(db, user, orderId, listener.signal)) {
      seen.push(status);
      listener.abort();
    }
    expect(seen).toEqual(["PLACED"]);
  });
});

describe("an empty search", () => {
  it("says which cuisines are open, so the assistant can stop looking", async () => {
    const user = await createUser(db, { city: "Hyderabad" });
    const none = await searchRestaurants(db, user, searchSchema.parse({ cuisine: "Desserts" }));
    expect(none.restaurants).toEqual([]);
    expect(none.openCuisines).toContain("Biryani");
    expect(none.openCuisines).not.toContain("Desserts");
    const some = await searchRestaurants(db, user, searchSchema.parse({ cuisine: "Biryani" }));
    expect(some.openCuisines).toBeUndefined();
  });
});
