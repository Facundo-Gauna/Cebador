import { z } from "zod";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { json, readJson, requireAdmin, route } from "@/server/http";
import { changeStatus } from "@/server/assignments";

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("revoke") }),
  z.object({ action: z.literal("reopen") }),
  // He opened the reminder in WhatsApp or mail. Nothing is sent from here: it only keeps count.
  z.object({ action: z.literal("reminded") }),
  z.object({
    action: z.literal("expiry"),
    expiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  }),
]);

export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  const { id } = await ctx.params;
  const input = await readJson(req, body);
  const status = await changeStatus(getDb(env), id, input, admin.id);
  return json({ status });
});
