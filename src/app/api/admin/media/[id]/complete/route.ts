import { eq } from "drizzle-orm";
import { media } from "@/db/schema";
import { LIMITS } from "@/lib/questions";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, json, readJson, requireAdmin, route } from "@/server/http";
import { completeSchema, finishUpload } from "@/server/uploads";

export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const env = getEnv();
  await requireAdmin(req, env);
  const { id } = await ctx.params;
  const { parts } = await readJson(req, completeSchema);
  const db = getDb(env);
  const m = await db.query.media.findFirst({ where: eq(media.id, id) });
  if (!m) throw new HttpError(404, "No encontré esa subida");
  if (m.status === "ready") return json({ id, status: "ready" });
  const max = m.kind === "image" ? LIMITS.adminImage.maxBytes : LIMITS.adminVideoBytes;
  try {
    const bytes = await finishUpload(env, m.r2Key, m.uploadId, parts, max);
    await db.update(media).set({ status: "ready", bytes, uploadId: null }).where(eq(media.id, id));
  } catch (e) {
    if (e instanceof HttpError && e.message.includes("demasiado grande")) {
      await db.delete(media).where(eq(media.id, id));
    }
    throw e;
  }
  return json({ id, status: "ready" });
});
