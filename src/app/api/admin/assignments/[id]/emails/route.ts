import { listCodeEmails } from "@/server/code-email";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { json, requireAdmin, route } from "@/server/http";

/** Emails with the code that a model prepared for this questionnaire, with their full text. */
export const GET = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const env = getEnv();
  await requireAdmin(req, env);
  const { id } = await ctx.params;
  return json({ emails: await listCodeEmails(getDb(env), env, id) });
});
