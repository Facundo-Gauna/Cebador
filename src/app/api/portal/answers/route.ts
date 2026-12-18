import { sql } from "drizzle-orm";
import { z } from "zod";
import { answers } from "@/db/schema";
import { randomId } from "@/lib/codes";
import { isFileType, validateAnswer } from "@/lib/questions";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, json, readJson, route } from "@/server/http";
import { findQuestion, markStarted, portalContext, requireConsent, requireWritable } from "@/server/portal";

const body = z.object({ questionId: z.string().min(1).max(64), value: z.unknown() });

export const PUT = route(async (req) => {
  const env = getEnv();
  const db = getDb(env);
  const ctx = await portalContext(db, env, req);
  requireWritable(ctx);
  await requireConsent(db, ctx.assignment.id);
  const input = await readJson(req, body);
  const q = findQuestion(ctx.snapshot, input.questionId);
  if (isFileType(q.type) || q.type === "info") throw new HttpError(400, "Esta pregunta no guarda texto");
  const result = validateAnswer(q, input.value);
  if (!result.ok) throw new HttpError(400, result.error);
  const now = new Date();
  await db
    .insert(answers)
    .values({ id: randomId(), assignmentId: ctx.assignment.id, questionId: q.id, value: result.value, updatedAt: now })
    .onConflictDoUpdate({
      target: [answers.assignmentId, answers.questionId],
      set: { value: sql`excluded.value`, updatedAt: now },
    });
  await markStarted(db, ctx.assignment);
  return json({ ok: true, value: result.value });
});
