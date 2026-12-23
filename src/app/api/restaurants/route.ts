import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireUser } from "@/auth/session";
import { getDb } from "@/db/client";
import { searchRestaurants, searchSchema } from "@/shop/search";
import { respond } from "../respond";

const number = z.coerce.number().optional();

/** Query strings are text, so numbers, booleans and lists are converted first. */
const querySchema = z
  .object({
    query: z.string().optional(),
    cuisine: z.string().optional(),
    vegOnly: z.stringbool().optional(),
    maxPrice: number,
    minRating: number,
    maxEtaMinutes: number,
    minSpice: number,
    maxSpice: number,
    avoidAllergens: z.string().transform((list) => list.split(",")).optional(),
    limit: number,
  })
  .pipe(searchSchema);

export function GET(request: NextRequest) {
  return respond(async () => {
    const user = await requireUser();
    const filters = querySchema.parse(Object.fromEntries(request.nextUrl.searchParams));
    return searchRestaurants(getDb(), user, filters);
  });
}
