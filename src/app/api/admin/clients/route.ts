import { desc, sql } from "drizzle-orm";
import { assignments, clients } from "@/db/schema";
import { randomId } from "@/lib/codes";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { json, readJson, requireAdmin, route } from "@/server/http";
import { clientSchema } from "@/lib/schemas";


export const GET = route(async (req) => {
  const env = getEnv();
  await requireAdmin(req, env);
  const rows = await getDb(env)
    .select({
      id: clients.id,
      name: clients.name,
      company: clients.company,
      email: clients.email,
      phone: clients.phone,
      updatedAt: clients.updatedAt,
      assignments: sql<number>`(select count(*) from ${assignments} where ${assignments.clientId} = ${clients.id})`,
    })
    .from(clients)
    .orderBy(desc(clients.updatedAt));
  return json({ clients: rows });
});

export const POST = route(async (req) => {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  const input = await readJson(req, clientSchema);
  const id = randomId();
  await getDb(env)
    .insert(clients)
    .values({ id, ...input, createdBy: admin.id, updatedBy: admin.id });
  return json({ id }, { status: 201 });
});
