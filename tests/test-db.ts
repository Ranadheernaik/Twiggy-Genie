import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { createEvalUser, evalProfileSchema } from "@/auth/accounts";
import type { Database } from "@/db/client";
import { parseDataset } from "@/db/dataset";
import * as schema from "@/db/schema";
import { seed } from "@/db/seed";
import rawDishes from "../data/dishes.json";
import rawRestaurants from "../data/restaurants.json";

export const dataset = parseDataset(rawRestaurants, rawDishes);

/** An in-memory Postgres with our tables and the real dataset. */
export async function createTestDb(): Promise<{ db: Database; close: () => Promise<void> }> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  await seed(db, dataset);
  return { db, close: () => client.close() };
}

/** A new user, made in the same way as POST /api/eval/token makes one. */
export function createUser(db: Database, profile: Record<string, unknown> = {}) {
  return createEvalUser(
    db,
    evalProfileSchema.parse({ diet: "nonveg", city: "Bengaluru", ...profile }),
  );
}
