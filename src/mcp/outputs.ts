import { z } from "zod";
import { ALLERGENS, CITIES, CUISINES, VEG_TYPES } from "@/domain";
import { ORDER_STATUSES } from "@/shop/status";

/** The typed results of the MCP tools. The SDK checks every result against these. */

const restaurantRef = z.object({ id: z.string(), name: z.string(), city: z.enum(CITIES) });

const restaurant = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  city: z.enum(CITIES),
  cuisine: z.enum(CUISINES),
  rating: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number(),
});

const dish = z.object({
  id: z.string(),
  name: z.string(),
  veg_type: z.enum(VEG_TYPES),
  jain_friendly: z.boolean(),
  spice_level: z.number().describe("0 (none) to 5 (very hot)"),
  allergens: z.array(z.enum(ALLERGENS)),
  price: z.number().describe("Rupees"),
  rating: z.number(),
  eta_minutes: z.number().describe("Preparation plus travel to the user's address"),
});

const orderLine = z.object({
  dish_id: z.string(),
  name: z.string(),
  unit_price: z.number(),
  quantity: z.number(),
});

export const searchOutput = z.object({
  restaurants: z.array(
    restaurant.extend({ matching_dish_count: z.number(), dishes: z.array(dish) }),
  ),
  total_restaurants: z.number(),
  excluded: z
    .object({ allergen: z.number(), diet: z.number(), closed: z.number() })
    .describe("Matching dishes left out because this user can't order them"),
  warnings: z.array(z.string()),
  open_cuisines: z
    .array(z.enum(CUISINES))
    .optional()
    .describe("Only after an empty search: the cuisines of open restaurants in the user's city"),
});

export const menuOutput = z.object({
  restaurant,
  dishes: z.array(dish.extend({ can_order: z.boolean(), reasons: z.array(z.string()) })),
});

export const cartOutput = z.object({
  restaurant: restaurantRef.nullable(),
  items: z.array(orderLine.extend({ line_total: z.number(), problems: z.array(z.string()) })),
  total: z.number().describe("Rupees"),
  eta_minutes: z.number().nullable(),
});

const askAgainReasons = z.array(z.enum(["LARGE_ORDER", "OVER_BUDGET"]));

export const previewOutput = z.object({
  confirmation_id: z.string(),
  expires_at: z.string(),
  restaurant: restaurantRef,
  items: z.array(orderLine),
  total: z.number().describe("Rupees"),
  address: z.string(),
  eta_minutes: z.number(),
  asks_again: askAgainReasons.describe("Why place_order will ask for a second confirmation"),
  warnings: z.array(z.string()),
});

export const orderOutput = z.object({
  order_id: z.string(),
  status: z.enum(ORDER_STATUSES),
  minutes_left: z.number(),
  can_cancel: z.boolean(),
  restaurant: restaurantRef,
  items: z.array(orderLine),
  total: z.number().describe("Rupees"),
  address: z.string(),
  placed_at: z.string(),
});

/** One flat object, because some MCP clients can't read a schema with alternatives. */
export const placeOutput = z.object({
  result: z.enum(["placed", "needs_second_confirmation"]),
  order: orderOutput.optional().describe("Present when the order was placed"),
  confirmation_id: z
    .string()
    .optional()
    .describe("Present when the user must confirm again. No order exists yet"),
  expires_at: z.string().optional(),
  total: z.number().optional(),
  reasons: askAgainReasons.optional(),
});
