import { count, desc, eq, sql } from "drizzle-orm";
import { assignments, clients } from "@/db/schema";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, json, readJson, requireAdmin, route } from "@/server/http";
import { effectiveStatus } from "@/server/assignments";
import { clientSchema } from "@/lib/schemas";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (req, ctx: Ctx) => {
  const env = getEnv();
  await requireAdmin(req, env);
  const { id } = await ctx.params;
  const db = getDb(env);
  const c = await db.query.clients.findFirst({ where: eq(clients.id, id) });
  if (!c) throw new HttpError(404, "No encontré ese cliente");
  const rows = await db
    .select({
      id: assignments.id,
      // Only the title: a whole snapshot can weigh hundreds of KB.
      title: sql<string>`json_extract(${assignments.snapshot}, '$.title')`,
      status: assignments.status,
      expiresAt: assignments.expiresAt,
      submittedAt: assignments.submittedAt,
      codeLast4: assignments.codeLast4,
      createdAt: assignments.createdAt,
    })
    .from(assignments)
    .where(eq(assignments.clientId, id))
    .orderBy(desc(assignments.createdAt));
  return json({
    client: c,
    assignments: rows.map((r) => ({
      ...r,
      status: effectiveStatus(r),
    })),
  });
});

export const PUT = route(async (req, ctx: Ctx) => {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  const { id } = await ctx.params;
  const input = await readJson(req, clientSchema);
  await getDb(env)
    .update(clients)
    .set({ ...input, updatedBy: admin.id, updatedAt: new Date() })
    .where(eq(clients.id, id));
  return json({ ok: true });
});

export const DELETE = route(async (req, ctx: Ctx) => {
  const env = getEnv();
  await requireAdmin(req, env);
  const { id } = await ctx.params;
  const db = getDb(env);
  const [{ n }] = await db.select({ n: count() }).from(assignments).where(eq(assignments.clientId, id));
  if (n > 0) throw new HttpError(400, "Este cliente tiene cuestionarios: los códigos quedan como registro y no se puede borrar");
  await db.delete(clients).where(eq(clients.id, id));
  return json({ ok: true });
});
