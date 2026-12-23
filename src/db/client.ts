import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import * as schema from "./schema";

/** Any Postgres connection: the real server in the app, an in-memory one in tests. */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

export function connect() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local.");
  const pool = new Pool({ connectionString: url, max: 5 });
  // An idle connection can drop when the database sleeps. The pool opens a new one.
  pool.on("error", (error) => console.error("Idle database connection dropped:", error.message));
  return { db: drizzle(pool, { schema }), close: () => pool.end() };
}

// Kept on globalThis so that a hot reload in development doesn't open a new pool each time.
const shared = globalThis as { twiggyDb?: Database };

export function getDb(): Database {
  return (shared.twiggyDb ??= connect().db);
}
