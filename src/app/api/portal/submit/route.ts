import { and, eq, inArray } from "drizzle-orm";
import { answerFiles, answers, assignments, clients } from "@/db/schema";
import { parseDevice } from "@/lib/device";
import { allQuestions, checkComplete, visibleQuestionIds, type AnswerValue } from "@/lib/questions";
import { getDb } from "@/server/db";
import { getEnv, waitUntil } from "@/server/env";
import { HttpError, json, route } from "@/server/http";
import { notifySubmitted } from "@/server/notify";
import { portalContext, requireConsent, requireWritable } from "@/server/portal";
import { abortMultipart, deleteObjects } from "@/server/storage";

export const POST = route(async (req) => {
  const env = getEnv();
  const db = getDb(env);
  const ctx = await portalContext(db, env, req);
  requireWritable(ctx);
  const id = ctx.assignment.id;
  await requireConsent(db, id);

  const [ans, files] = await Promise.all([
    db.select({ questionId: answers.questionId, value: answers.value }).from(answers).where(eq(answers.assignmentId, id)),
    db
      .select({ id: answerFiles.id, questionId: answerFiles.questionId, status: answerFiles.status, key: answerFiles.r2Key, uploadId: answerFiles.uploadId })
      .from(answerFiles)
      .where(eq(answerFiles.assignmentId, id)),
  ]);
  const values: Record<string, AnswerValue> = Object.fromEntries(ans.map((a) => [a.questionId, a.value as AnswerValue]));
  const visible = visibleQuestionIds(ctx.snapshot, values);

  const missing: { questionId: string; error: string }[] = [];
  for (const q of allQuestions(ctx.snapshot)) {
    if (!visible.has(q.id)) continue;
    const ready = files.filter((f) => f.questionId === q.id && f.status === "ready").length;
    const pending = files.filter((f) => f.questionId === q.id && f.status === "pending").length;
    if (pending > 0) {
      missing.push({ questionId: q.id, error: "Todavía se está subiendo un archivo" });
      continue;
    }
    const err = checkComplete(q, values[q.id] ?? null, ready);
    if (err) missing.push({ questionId: q.id, error: err });
  }
  if (missing.length) {
    throw new HttpError(400, "Faltan respuestas antes de enviar", { missing });
  }

  // Answers and files of questions that ended up hidden are not kept.
  const hiddenFiles = files.filter((f) => !visible.has(f.questionId));
  for (const f of hiddenFiles) if (f.uploadId) await abortMultipart(env, f.key, f.uploadId);
  await deleteObjects(env, hiddenFiles.map((f) => f.key));
  const hiddenAnswers = ans.filter((a) => !visible.has(a.questionId)).map((a) => a.questionId);
  const now = new Date();
  const device = parseDevice(req.headers.get("user-agent"));
  const chunks = <T,>(xs: T[]) => Array.from({ length: Math.ceil(xs.length / 90) }, (_, i) => xs.slice(i * 90, i * 90 + 90));
  await db.batch([
    ...chunks(hiddenAnswers).map((ids) =>
      db.delete(answers).where(and(eq(answers.assignmentId, id), inArray(answers.questionId, ids))),
    ),
    ...chunks(hiddenFiles.map((f) => f.id)).map((ids) => db.delete(answerFiles).where(inArray(answerFiles.id, ids))),
    db
      .update(assignments)
      .set({ status: "submitted", submittedAt: now, submission: { device, at: now.toISOString() }, updatedAt: now })
      .where(eq(assignments.id, id)),
  ] as unknown as Parameters<typeof db.batch>[0]);

  const client = await db.query.clients.findFirst({ where: eq(clients.id, ctx.assignment.clientId) });
  waitUntil(
    notifySubmitted(db, env, {
      assignmentId: id,
      clientName: client?.name ?? "Un cliente",
      company: client?.company ?? "",
      templateTitle: ctx.snapshot.title,
      at: now,
      device,
    }),
  );
  return json({ ok: true, submittedAt: now });
});
