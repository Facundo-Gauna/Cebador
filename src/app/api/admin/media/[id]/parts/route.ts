import { eq } from "drizzle-orm";
import { media } from "@/db/schema";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, json, readJson, requireAdmin, route } from "@/server/http";
import { partsRequestSchema, signParts } from "@/server/uploads";

export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const env = getEnv();
  await requireAdmin(req, env);
  const { id } = await ctx.params;
  const { partNumbers } = await readJson(req, partsRequestSchema);
  const m = await getDb(env).query.media.findFirst({ where: eq(media.id, id) });
  if (!m || m.status !== "pending") throw new HttpError(404, "No encontré esa subida");
  return json({ parts: await signParts(env, m.r2Key, m.uploadId, partNumbers) });
});
