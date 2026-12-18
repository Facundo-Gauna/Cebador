import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { user } from "@/db/schema";
import { randomId } from "@/lib/codes";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, json, readJson, requireAdmin, route } from "@/server/http";

export const GET = route(async (req) => {
  const env = getEnv();
  const me = await requireAdmin(req, env);
  const rows = await getDb(env)
    .select({ id: user.id, name: user.name, email: user.email, createdAt: user.createdAt })
    .from(user)
    .orderBy(asc(user.createdAt));
  return json({ admins: rows, me: me.id });
});

const body = z.object({
  name: z.string().trim().min(1, "Poné un nombre").max(100),
  email: z.string().trim().toLowerCase().email("Email inválido"),
});

export const POST = route(async (req) => {
  const env = getEnv();
  await requireAdmin(req, env);
  const { name, email } = await readJson(req, body);
  const db = getDb(env);
  const exists = await db.query.user.findFirst({ where: eq(user.email, email) });
  if (exists) throw new HttpError(409, "Ese email ya es administrador");
  const id = randomId();
  await db.insert(user).values({ id, name, email, emailVerified: true });
  return json({ id }, { status: 201 });
});
