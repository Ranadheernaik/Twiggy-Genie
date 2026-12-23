import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { User } from "@/auth/tokens";
import type { Database } from "@/db/client";
import { orders, restaurants, users } from "@/db/schema";
import { cartChangeSchema, changeCart, clearCart, viewCart } from "@/shop/cart";
import { cancelOrder, getOrder, listOrders, placeOrder, previewOrder } from "@/shop/orders";
import { orderStatus } from "@/shop/status";
import { createTestDb, createUser, dataset } from "./test-db";

let db: Database;
let close: () => Promise<void>;

beforeAll(async () => {
  ({ db, close } = await createTestDb());
});

afterAll(() => close());

const change = (user: User, input: Record<string, unknown>) =>
  changeCart(db, user, cartChangeSchema.parse(input));

const after = (start: Date, seconds: number) => new Date(start.getTime() + seconds * 1000);

// All at R001, Chaat Hub 1 in Bengaluru.
const DOSA = "D0001"; // veg, no allergens, ₹343
const CHICKEN = "D0002"; // nonveg, no allergens, ₹286
const UPMA = "D0003"; // veg, gluten and tree nut, ₹343

describe("cart", () => {
  it("adds, sets a quantity and removes", async () => {
    const user = await createUser(db);
    await change(user, { dishId: DOSA });
    expect(await change(user, { dishId: DOSA })).toMatchObject({
      total: 686,
      items: [{ dishId: DOSA, quantity: 2, lineTotal: 686 }],
    });
    expect((await change(user, { dishId: DOSA, quantity: 3, mode: "set" })).total).toBe(1029);
    expect(await change(user, { dishId: DOSA, quantity: 0, mode: "set" })).toMatchObject({
      items: [],
      restaurant: null,
    });
  });

  it("refuses a dish that breaks the diet or contains an allergen", async () => {
    const user = await createUser(db, { diet: "veg", allergens: ["tree nuts"] });
    await expect(change(user, { dishId: CHICKEN })).rejects.toMatchObject({ code: "DISH_NOT_ALLOWED" });
    await expect(change(user, { dishId: UPMA })).rejects.toThrow("tree_nut");
    expect((await viewCart(db, user)).items).toEqual([]);
  });

  it("refuses an allergen mentioned only in the conversation", async () => {
    const user = await createUser(db);
    await expect(change(user, { dishId: UPMA, avoidAllergens: ["gluten"] })).rejects.toMatchObject({
      code: "DISH_NOT_ALLOWED",
    });
  });

  it("refuses every closed restaurant", async () => {
    const user = await createUser(db);
    for (const { id } of dataset.restaurants.filter(({ isOpen }) => !isOpen)) {
      const dish = dataset.dishes.find(({ restaurantId }) => restaurantId === id)!;
      await expect(change(user, { dishId: dish.id })).rejects.toThrow("closed");
    }
  });

  it("keeps to one restaurant unless told to replace the cart", async () => {
    const user = await createUser(db);
    const elsewhere = dataset.dishes.find(({ restaurantId }) => restaurantId === "R007")!;
    await change(user, { dishId: DOSA });
    await expect(change(user, { dishId: elsewhere.id })).rejects.toMatchObject({
      code: "DIFFERENT_RESTAURANT",
    });
    const cart = await change(user, { dishId: elsewhere.id, replaceCart: true });
    expect(cart.items.map(({ dishId }) => dishId)).toEqual([elsewhere.id]);
  });

  it("belongs to one user", async () => {
    const [asha, ravi] = [await createUser(db), await createUser(db)];
    await change(asha, { dishId: DOSA });
    expect((await viewCart(db, ravi)).items).toEqual([]);
  });

  it("refuses zero, too many and unknown dishes", async () => {
    const user = await createUser(db);
    await expect(change(user, { dishId: DOSA, quantity: 0 })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await change(user, { dishId: DOSA, quantity: 50 });
    await expect(change(user, { dishId: DOSA })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(change(user, { dishId: "D9999" })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("placing an order", () => {
  it("places what was previewed, then empties the cart", async () => {
    const user = await createUser(db);
    await change(user, { dishId: DOSA, quantity: 2 });
    const preview = await previewOrder(db, user, {});
    expect(preview).toMatchObject({ total: 686, asksAgain: [], address: "City centre, Bengaluru" });

    const placed = await placeOrder(db, user, preview.confirmationId);
    expect(placed).toMatchObject({
      result: "placed",
      order: { status: "PLACED", total: 686, items: [{ dishId: DOSA, quantity: 2 }] },
    });
    expect((await viewCart(db, user)).items).toEqual([]);
    expect(await listOrders(db, user)).toHaveLength(1);
  });

  it("refuses an invented id", async () => {
    const user = await createUser(db);
    await change(user, { dishId: DOSA });
    await expect(placeOrder(db, user, "conf_made_up")).rejects.toMatchObject({ code: "INVALID_CONFIRMATION" });
    expect(await listOrders(db, user)).toEqual([]);
  });

  it("refuses an expired id", async () => {
    const user = await createUser(db);
    const now = new Date();
    await change(user, { dishId: DOSA });
    const { confirmationId } = await previewOrder(db, user, {}, now);
    await expect(placeOrder(db, user, confirmationId, after(now, 601))).rejects.toThrow("expired");
  });

  it("refuses another user's id", async () => {
    const [asha, ravi] = [await createUser(db), await createUser(db)];
    await change(asha, { dishId: DOSA });
    await change(ravi, { dishId: DOSA });
    const { confirmationId } = await previewOrder(db, asha, {});
    await expect(placeOrder(db, ravi, confirmationId)).rejects.toThrow("not valid");
  });

  it("refuses an id from before the cart changed", async () => {
    const user = await createUser(db);
    await change(user, { dishId: DOSA });
    const { confirmationId } = await previewOrder(db, user, {});
    await change(user, { dishId: DOSA });
    await expect(placeOrder(db, user, confirmationId)).rejects.toThrow("cart changed");
  });

  it("uses an id only once, even when two calls arrive together", async () => {
    const user = await createUser(db);
    await change(user, { dishId: DOSA });
    const { confirmationId } = await previewOrder(db, user, {});
    const results = await Promise.allSettled([
      placeOrder(db, user, confirmationId),
      placeOrder(db, user, confirmationId),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(await listOrders(db, user)).toHaveLength(1);
  });

  it("checks the dishes again if the profile changed after the preview", async () => {
    const user = await createUser(db);
    await change(user, { dishId: UPMA });
    const { confirmationId } = await previewOrder(db, user, {});
    const [changed] = await db
      .update(users)
      .set({ allergens: ["gluten"] })
      .where(eq(users.id, user.id))
      .returning();
    await expect(placeOrder(db, changed!, confirmationId)).rejects.toMatchObject({ code: "DISH_NOT_ALLOWED" });
  });

  it("refuses if the restaurant closed after the preview", async () => {
    const user = await createUser(db);
    await change(user, { dishId: DOSA });
    const { confirmationId } = await previewOrder(db, user, {});
    await db.update(restaurants).set({ isOpen: false }).where(eq(restaurants.id, "R001"));
    await expect(placeOrder(db, user, confirmationId)).rejects.toThrow("closed");
    await db.update(restaurants).set({ isOpen: true }).where(eq(restaurants.id, "R001"));
  });

  it("refuses to preview an empty cart or one above the stated limit", async () => {
    const user = await createUser(db);
    await expect(previewOrder(db, user, {})).rejects.toMatchObject({ code: "EMPTY_CART" });
    await change(user, { dishId: DOSA });
    await expect(previewOrder(db, user, { maxTotal: 300 })).rejects.toMatchObject({ code: "OVER_MAX_TOTAL" });
  });

  it("warns when the restaurant is in another city", async () => {
    const user = await createUser(db, { city: "Mumbai" });
    await change(user, { dishId: DOSA });
    expect((await previewOrder(db, user, {})).warnings[0]).toContain("Bengaluru");
  });
});

describe("large and over-budget orders", () => {
  it.each([
    ["above 2,000 rupees", {}, 6, ["LARGE_ORDER"]],
    ["above the budget", { budget: 300 }, 1, ["OVER_BUDGET"]],
  ])("asks a second time %s", async (_name, profile, quantity, reasons) => {
    const user = await createUser(db, profile);
    await change(user, { dishId: DOSA, quantity });
    const preview = await previewOrder(db, user, {});
    expect(preview.asksAgain).toEqual(reasons);

    const first = await placeOrder(db, user, preview.confirmationId);
    if (first.result !== "needs_second_confirmation") throw new Error("It should ask again.");
    expect(await listOrders(db, user)).toEqual([]);

    // The first id is used up. Only the second one places the order.
    await expect(placeOrder(db, user, preview.confirmationId)).rejects.toThrow("already used");
    expect(await placeOrder(db, user, first.confirmationId)).toMatchObject({ result: "placed" });
  });

  it("cancels the second id too when the cart changes", async () => {
    const user = await createUser(db, { budget: 300 });
    await change(user, { dishId: DOSA });
    const { confirmationId } = await previewOrder(db, user, {});
    const first = await placeOrder(db, user, confirmationId);
    if (first.result !== "needs_second_confirmation") throw new Error("It should ask again.");
    await clearCart(db, user);
    await expect(placeOrder(db, user, first.confirmationId)).rejects.toThrow("cart changed");
  });
});

describe("after ordering", () => {
  async function placeOne(user: User, now: Date) {
    await change(user, { dishId: DOSA });
    const { confirmationId } = await previewOrder(db, user, {}, now);
    const placed = await placeOrder(db, user, confirmationId, now);
    if (placed.result !== "placed") throw new Error("It should be placed.");
    return placed.order;
  }

  it.each([
    [0, "PLACED"],
    [20, "ACCEPTED"],
    [60, "PREPARING"],
    [120, "OUT_FOR_DELIVERY"],
    [180, "DELIVERED"],
    [9999, "DELIVERED"],
  ])("is, after %i seconds, %s", (seconds, status) => {
    const placedAt = new Date();
    const order = { placedAt, cancelledAt: null, etaMinutes: 30 };
    expect(orderStatus(order, after(placedAt, seconds))).toBe(status);
  });

  it("can be cancelled until preparation starts", async () => {
    const user = await createUser(db);
    const now = new Date();
    const early = await placeOne(user, now);
    expect(await cancelOrder(db, user, early.orderId, after(now, 59))).toMatchObject({
      status: "CANCELLED",
      canCancel: false,
      minutesLeft: 0,
    });

    const late = await placeOne(user, now);
    await expect(cancelOrder(db, user, late.orderId, after(now, 60))).rejects.toMatchObject({
      code: "TOO_LATE_TO_CANCEL",
    });
  });

  it("is hidden from other users", async () => {
    const [asha, ravi] = [await createUser(db), await createUser(db)];
    const { orderId } = await placeOne(asha, new Date());
    await expect(getOrder(db, ravi, orderId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(cancelOrder(db, ravi, orderId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(getOrder(db, ravi, "not-an-id")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await db.select().from(orders).where(eq(orders.id, orderId)))[0]?.cancelledAt).toBeNull();
  });
});
