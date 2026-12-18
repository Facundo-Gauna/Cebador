import { and, eq } from "drizzle-orm";
import { answerFiles } from "@/db/schema";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, json, route } from "@/server/http";
import { portalContext, requireWritable } from "@/server/portal";
import { abortMultipart, deleteObjects } from "@/server/storage";

/** The client removes one of their files before sending. */
export const DELETE = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const env = getEnv();
  const db = getDb(env);
  const pc = await portalContext(db, env, req);
  requireWritable(pc);
  const { id } = await ctx.params;
  const f = await db.query.answerFiles.findFirst({
    where: and(eq(answerFiles.id, id), eq(answerFiles.assignmentId, pc.assignment.id)),
  });
  if (!f) throw new HttpError(404, "No encontré ese archivo");
  if (f.uploadId && f.status === "pending") await abortMultipart(env, f.r2Key, f.uploadId);
  await deleteObjects(env, [f.r2Key]);
  await db.delete(answerFiles).where(eq(answerFiles.id, id));
  return json({ ok: true });
});
