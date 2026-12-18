import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, json, requireAdmin, route } from "@/server/http";
import { effectiveStatus, getAssignment, revealCode, rotateCode } from "@/server/assignments";

export const GET = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const env = getEnv();
  await requireAdmin(req, env);
  const { id } = await ctx.params;
  const a = await getAssignment(getDb(env), id);
  return json(await revealCode(env, a));
});

/** Gives the questionnaire a new code. The old code, its link and its open sessions stop working. */
export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  const { id } = await ctx.params;
  const db = getDb(env);
  const a = await getAssignment(db, id);
  if (a.dataDeletedAt) throw new HttpError(400, "Las respuestas de este cuestionario se borraron; asigná uno nuevo");
  const fresh = await rotateCode(db, env, id, admin.id);
  return json({ ...fresh, codeLast4: fresh.code.slice(-4), status: effectiveStatus(a) });
});
