import { count, eq } from "drizzle-orm";
import { user } from "@/db/schema";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, json, requireAdmin, route } from "@/server/http";

export const DELETE = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const env = getEnv();
  const me = await requireAdmin(req, env);
  const { id } = await ctx.params;
  if (id === me.id) throw new HttpError(400, "No podés quitarte a vos mismo");
  const db = getDb(env);
  const [{ n }] = await db.select({ n: count() }).from(user);
  if (n <= 1) throw new HttpError(400, "Tiene que quedar al menos un administrador");
  await db.delete(user).where(eq(user.id, id));
  return json({ ok: true });
});
