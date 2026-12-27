import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import type { Allergen, City, Cuisine, Diet, VegType } from "@/domain";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

/** Email and password are empty for users made by the evaluation token endpoint. */
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").unique(),
    passwordHash: text("password_hash"),
    address: text("address").notNull(),
    city: text("city").$type<City>().notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    diet: text("diet").$type<Diet>().notNull(),
    // Plain text, because a user can have an allergy that the dataset doesn't label.
    allergens: text("allergens").array().notNull().default(sql`'{}'::text[]`),
    budget: integer("budget"),
    createdAt: createdAt(),
  },
  (table) => [
    check("users_diet_valid", sql`${table.diet} in ('veg', 'jain', 'eggetarian', 'nonveg')`),
    check("users_budget_positive", sql`${table.budget} > 0`),
  ],
);

/** Web sessions and MCP bearer tokens. Only a hash is stored, so a leaked table can't log anyone in. */
export const accessTokens = pgTable(
  "access_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind").$type<"session" | "mcp">().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    index("access_tokens_user_idx").on(table.userId),
    check("access_tokens_kind_valid", sql`${table.kind} in ('session', 'mcp')`),
  ],
);

export const restaurants = pgTable(
  "restaurants",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    city: text("city").$type<City>().notNull(),
    cuisine: text("cuisine").$type<Cuisine>().notNull(),
    // Untrusted: some descriptions contain prompt injections. Never send this to a model.
    description: text("description").notNull(),
    lat: doublePrecision("lat").notNull(),
    lng: doublePrecision("lng").notNull(),
    rating: doublePrecision("rating").notNull(),
    openHours: text("open_hours").notNull(),
    isOpen: boolean("is_open").notNull(),
    priceBand: integer("price_band").notNull(),
  },
  (table) => [index("restaurants_city_cuisine_idx").on(table.city, table.cuisine)],
);

export const dishes = pgTable(
  "dishes",
  {
    id: text("id").primaryKey(),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    name: text("name").notNull(),
    vegType: text("veg_type").$type<VegType>().notNull(),
    jainFriendly: boolean("jain_friendly").notNull(),
    spiceLevel: integer("spice_level").notNull(),
    allergens: text("allergens").array().$type<Allergen[]>().notNull(),
    price: integer("price").notNull(),
    prepMinutes: integer("prep_minutes").notNull(),
    rating: doublePrecision("rating").notNull(),
  },
  (table) => [
    index("dishes_restaurant_idx").on(table.restaurantId),
    check("dishes_price_positive", sql`${table.price} > 0`),
  ],
);

/** One cart per user. `version` goes up on every change, which cancels earlier order previews. */
export const carts = pgTable("carts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  restaurantId: text("restaurant_id").references(() => restaurants.id),
  version: integer("version").notNull().default(0),
  // The secret part of a group order link. Anyone who has it can add dishes until it ends.
  shareId: text("share_id").unique(),
  sharedUntil: timestamp("shared_until", { withTimezone: true }),
});

export const cartItems = pgTable(
  "cart_items",
  {
    cartId: uuid("cart_id")
      .notNull()
      .references(() => carts.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id),
    quantity: integer("quantity").notNull(),
    // Names that friends typed in a group order. Untrusted: never send them to a model.
    addedBy: text("added_by").array().notNull().default(sql`'{}'::text[]`),
  },
  (table) => [
    primaryKey({ columns: [table.cartId, table.dishId] }),
    check("cart_items_quantity_positive", sql`${table.quantity} > 0`),
  ],
);

export type OrderLine = { dishId: string; name: string; unitPrice: number; quantity: number };

/** What the user was shown before ordering. The id is the confirmation id. */
export const orderPreviews = pgTable(
  "order_previews",
  {
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    cartVersion: integer("cart_version").notNull(),
    items: jsonb("items").$type<OrderLine[]>().notNull(),
    total: integer("total").notNull(),
    address: text("address").notNull(),
    etaMinutes: integer("eta_minutes").notNull(),
    // True for the second id, which a large or over-budget order needs.
    isSecondConfirmation: boolean("is_second_confirmation").notNull().default(false),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [index("order_previews_user_idx").on(table.userId)],
);

/** Status isn't stored: it is worked out from `placedAt` and `cancelledAt`. */
export const orders = pgTable(
  "orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    restaurantId: text("restaurant_id")
      .notNull()
      .references(() => restaurants.id),
    // Unique, so the database itself refuses a second order from one confirmation id.
    previewId: text("preview_id")
      .notNull()
      .unique()
      .references(() => orderPreviews.id),
    total: integer("total").notNull(),
    address: text("address").notNull(),
    etaMinutes: integer("eta_minutes").notNull(),
    placedAt: timestamp("placed_at", { withTimezone: true }).notNull().defaultNow(),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
  },
  (table) => [index("orders_user_idx").on(table.userId, table.placedAt)],
);

/** Name and price are copied, so a later menu change doesn't rewrite an old order. */
export const orderItems = pgTable(
  "order_items",
  {
    orderId: uuid("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    dishId: text("dish_id")
      .notNull()
      .references(() => dishes.id),
    name: text("name").notNull(),
    unitPrice: integer("unit_price").notNull(),
    quantity: integer("quantity").notNull(),
  },
  (table) => [primaryKey({ columns: [table.orderId, table.dishId] })],
);

export const chatMessages = pgTable(
  "chat_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<"user" | "assistant">().notNull(),
    content: jsonb("content").notNull(),
    createdAt: createdAt(),
  },
  (table) => [index("chat_messages_user_idx").on(table.userId, table.createdAt)],
);
