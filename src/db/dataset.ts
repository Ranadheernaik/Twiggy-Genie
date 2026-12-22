import { z } from "zod";
import { ALLERGENS, CITIES, CUISINES, VEG_TYPES } from "@/domain";

/**
 * Names reach the model, so they may hold only letters, digits, spaces and simple
 * punctuation, and must be short. That leaves little room for a hidden instruction.
 */
const safeName = z.string().max(60).regex(/^[\p{L}\p{N} '&().,-]+$/u);

const restaurantSchema = z.object({
  id: z.string().regex(/^R\d{3}$/),
  name: safeName,
  city: z.enum(CITIES),
  cuisine: z.enum(CUISINES),
  description: z.string(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  rating: z.number().min(0).max(5),
  open_hours: z.string().regex(/^\d{2}:\d{2}-\d{2}:\d{2}$/),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

const dishSchema = z.object({
  id: z.string().regex(/^D\d{4}$/),
  restaurant_id: z.string().regex(/^R\d{3}$/),
  name: safeName,
  veg_type: z.enum(VEG_TYPES),
  jain_friendly: z.boolean(),
  // The dataset README says 1 to 5, but 430 dishes have 0.
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.enum(ALLERGENS)),
  price: z.number().int().positive(),
  prep_minutes: z.number().int().positive(),
  rating: z.number().min(0).max(5),
});

/** Checks the raw files and converts them to database rows. Throws on any bad record. */
export function parseDataset(rawRestaurants: unknown, rawDishes: unknown) {
  const restaurants = z
    .array(restaurantSchema)
    .parse(rawRestaurants)
    .map(({ open_hours, is_open, price_band, ...rest }) => ({
      ...rest,
      openHours: open_hours,
      isOpen: is_open,
      priceBand: price_band,
    }));

  const dishes = z
    .array(dishSchema)
    .parse(rawDishes)
    .map(({ restaurant_id, veg_type, jain_friendly, spice_level, prep_minutes, ...rest }) => ({
      ...rest,
      restaurantId: restaurant_id,
      vegType: veg_type,
      jainFriendly: jain_friendly,
      spiceLevel: spice_level,
      prepMinutes: prep_minutes,
    }));

  return { restaurants, dishes };
}

export type Dataset = ReturnType<typeof parseDataset>;
