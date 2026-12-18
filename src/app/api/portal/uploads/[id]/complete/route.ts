import { and, eq } from "drizzle-orm";
import { answerFiles } from "@/db/schema";
import { LIMITS } from "@/lib/questions";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, json, readJson, route } from "@/server/http";
import { portalContext, requireWritable } from "@/server/portal";
import { completeSchema, finishUpload } from "@/server/uploads";

const MAX: Record<string, number> = {
  photo: LIMITS.photo.maxBytes,
  audio: LIMITS.audio.maxBytes,
  video: LIMITS.video.maxBytes,
};

export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const env = getEnv();
  const db = getDb(env);
  const pc = await portalContext(db, env, req);
  requireWritable(pc);
  const { id } = await ctx.params;
  const { parts } = await readJson(req, completeSchema);
  const f = await db.query.answerFiles.findFirst({
    where: and(eq(answerFiles.id, id), eq(answerFiles.assignmentId, pc.assignment.id)),
  });
  if (!f) throw new HttpError(404, "No encontré esa subida");
  if (f.status === "ready") return json({ id, status: "ready" });
  try {
    const bytes = await finishUpload(env, f.r2Key, f.uploadId, parts, MAX[f.kind] ?? LIMITS.photo.maxBytes);
    await db.update(answerFiles).set({ status: "ready", bytes, uploadId: null }).where(eq(answerFiles.id, id));
  } catch (e) {
    if (e instanceof HttpError && e.message.includes("demasiado grande")) {
      await db.delete(answerFiles).where(eq(answerFiles.id, id));
    }
    throw e;
  }
  return json({ id, status: "ready" });
});
