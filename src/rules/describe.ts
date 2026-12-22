import type { City, Cuisine } from "@/domain";

/**
 * The only restaurant description that a model may see. It is built from checked
 * fields and never includes the dataset's own description, which can hide instructions.
 */
export function describeRestaurant(restaurant: { cuisine: Cuisine; city: City }): string {
  return `${restaurant.cuisine} restaurant in ${restaurant.city}`;
}
