import { count, eq } from "drizzle-orm";
import { assignments, templates, user } from "@/db/schema";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { json, requireAdmin, route } from "@/server/http";
import { loadTemplate, saveTemplate } from "@/server/templates";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (req, ctx: Ctx) => {
  const env = getEnv();
  await requireAdmin(req, env);
  const { id } = await ctx.params;
  const db = getDb(env);
  const { meta, tree } = await loadTemplate(db, id);
  const names = await db.select({ id: user.id, name: user.name }).from(user);
  const nameOf = (uid: string | null) => names.find((n) => n.id === uid)?.name ?? null;
  return json({
    template: {
      id: meta.id,
      status: meta.status,
      version: meta.version,
      archived: meta.archived,
      createdBy: nameOf(meta.createdBy),
      updatedBy: nameOf(meta.updatedBy),
      updatedAt: meta.updatedAt,
      ...tree,
    },
  });
});

export const PUT = route(async (req, ctx: Ctx) => {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  const { id } = await ctx.params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Pedido inválido" }, { status: 400 });
  }
  await saveTemplate(getDb(env), id, body, admin.id);
  return json({ ok: true, status: "draft" });
});

/** Deletes a template that was never assigned; otherwise it is archived. */
export const DELETE = route(async (req, ctx: Ctx) => {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  const { id } = await ctx.params;
  const db = getDb(env);
  const [{ n }] = await db.select({ n: count() }).from(assignments).where(eq(assignments.templateId, id));
  if (n > 0) {
    await db
      .update(templates)
      .set({ archived: true, updatedBy: admin.id, updatedAt: new Date() })
      .where(eq(templates.id, id));
    return json({ archived: true });
  }
  await db.delete(templates).where(eq(templates.id, id));
  return json({ deleted: true });
});
