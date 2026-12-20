import { z } from "zod";
import { discardCodeEmail, sendCodeEmail } from "@/server/code-email";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { json, readJson, requireAdmin, route } from "@/server/http";

const body = z.object({ action: z.enum(["send", "discard"]) });

/** The admin confirms (sends) or discards an email that a model prepared. */
export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  const { id } = await ctx.params;
  const { action } = await readJson(req, body);
  const db = getDb(env);
  if (action === "send") await sendCodeEmail(db, env, id, admin.id);
  else await discardCodeEmail(db, id);
  return json({ ok: true });
});
