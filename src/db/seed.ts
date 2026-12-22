import { getTableColumns, sql, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { Database } from "./client";
import type { Dataset } from "./dataset";
import { dishes, restaurants } from "./schema";

const BATCH_SIZE = 500;

/** For an upsert: set every column except the id to the incoming row's value. */
function incomingValues(table: PgTable): Record<string, SQL> {
  return Object.fromEntries(
    Object.entries(getTableColumns(table))
      .filter(([key]) => key !== "id")
      .map(([key, column]) => [key, sql`excluded.${sql.identifier(column.name)}`]),
  );
}

/** Loads the dataset. Safe to run again: rows that exist are updated, not duplicated. */
export async function seed(db: Database, dataset: Dataset) {
  await db.transaction(async (tx) => {
    await tx
      .insert(restaurants)
      .values(dataset.restaurants)
      .onConflictDoUpdate({ target: restaurants.id, set: incomingValues(restaurants) });

    for (let start = 0; start < dataset.dishes.length; start += BATCH_SIZE) {
      await tx
        .insert(dishes)
        .values(dataset.dishes.slice(start, start + BATCH_SIZE))
        .onConflictDoUpdate({ target: dishes.id, set: incomingValues(dishes) });
    }
  });
}
