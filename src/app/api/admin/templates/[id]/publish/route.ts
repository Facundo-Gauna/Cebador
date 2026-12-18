import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { json, requireAdmin, route } from "@/server/http";
import { publishTemplate } from "@/server/templates";

export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  const { id } = await ctx.params;
  const version = await publishTemplate(getDb(env), id, admin.id);
  return json({ ok: true, version });
});
