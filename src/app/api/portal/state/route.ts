import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { json, route } from "@/server/http";
import { portalContext, portalState } from "@/server/portal";

export const GET = route(async (req) => {
  const env = getEnv();
  const db = getDb(env);
  const ctx = await portalContext(db, env, req);
  return json(await portalState(db, ctx));
});
