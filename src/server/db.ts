import { drizzle } from "drizzle-orm/d1";
import * as schema from "@/db/schema";
import type { Env } from "./env";

export type DB = ReturnType<typeof makeDb>;

function makeDb(d1: D1Database) {
  return drizzle(d1, { schema });
}

const cache = new WeakMap<D1Database, DB>();

export function getDb(env: Env): DB {
  let db = cache.get(env.DB);
  if (!db) {
    db = makeDb(env.DB);
    cache.set(env.DB, db);
  }
  return db;
}

export { schema };
