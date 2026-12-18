import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { json, requireAdmin, route } from "@/server/http";
import { getAssignment, revealCode } from "@/server/assignments";

export const GET = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const env = getEnv();
  await requireAdmin(req, env);
  const { id } = await ctx.params;
  const a = await getAssignment(getDb(env), id);
  return json(await revealCode(env, a));
});
