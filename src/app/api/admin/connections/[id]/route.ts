import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, json, requireAdmin, route } from "@/server/http";
import { revokeConnection } from "@/server/mcp/connections";

/** Revokes a connection: the app loses access at once and has to be authorized again. */
export const DELETE = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  const { id } = await ctx.params;
  if (!(await revokeConnection(getDb(env), admin.id, id))) throw new HttpError(404, "No encontré esa conexión");
  return json({ ok: true });
});
