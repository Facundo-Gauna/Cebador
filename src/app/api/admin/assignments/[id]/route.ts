import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { answerFiles, answers, assignments, clients, consents, user } from "@/db/schema";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { json, readJson, requireAdmin, route } from "@/server/http";
import { SALES_STAGES } from "@/lib/status";
import { deleteAssignmentData, effectiveStatus, getAssignment } from "@/server/assignments";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (req, ctx: Ctx) => {
  const env = getEnv();
  await requireAdmin(req, env);
  const { id } = await ctx.params;
  const db = getDb(env);
  const a = await getAssignment(db, id);
  const [client, ans, files, consent, names] = await Promise.all([
    db.query.clients.findFirst({ where: eq(clients.id, a.clientId) }),
    db.select().from(answers).where(eq(answers.assignmentId, id)),
    db.select().from(answerFiles).where(eq(answerFiles.assignmentId, id)).orderBy(asc(answerFiles.createdAt)),
    db.select().from(consents).where(eq(consents.assignmentId, id)).orderBy(asc(consents.acceptedAt)),
    db.select({ id: user.id, name: user.name }).from(user),
  ]);
  const nameOf = (uid: string | null) => names.find((n) => n.id === uid)?.name ?? null;
  return json({
    assignment: {
      id: a.id,
      status: effectiveStatus(a),
      storedStatus: a.status,
      snapshot: a.snapshot,
      templateId: a.templateId,
      templateVersion: a.templateVersion,
      codeLast4: a.codeLast4,
      expiresAt: a.expiresAt,
      startedAt: a.startedAt,
      submittedAt: a.submittedAt,
      submission: a.submission,
      dataDeletedAt: a.dataDeletedAt,
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
      stage: a.stage,
      internalNotes: a.internalNotes,
      remindedAt: a.remindedAt,
      reminderCount: a.reminderCount,
      lastActivityAt: ans.reduce<Date | null>((m, r) => (!m || r.updatedAt > m ? r.updatedAt : m), a.startedAt ?? null),
      createdBy: nameOf(a.createdBy),
      updatedBy: nameOf(a.updatedBy),
    },
    client,
    answers: Object.fromEntries(ans.map((r) => [r.questionId, r.value])),
    files: files.map((f) => ({
      id: f.id,
      questionId: f.questionId,
      kind: f.kind,
      mime: f.mime,
      bytes: f.bytes,
      durationMs: f.durationMs,
      status: f.status,
      createdAt: f.createdAt,
    })),
    consents: consent,
  });
});

const patchBody = z
  .object({
    stage: z.enum(SALES_STAGES).optional(),
    internalNotes: z.string().max(20_000, "Las notas son muy largas").optional(),
  })
  .refine((v) => v.stage !== undefined || v.internalNotes !== undefined, "No hay nada para guardar");

/** Admin-only follow-up: sales stage and internal notes. The client never sees these. */
export const PATCH = route(async (req, ctx: Ctx) => {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  const { id } = await ctx.params;
  const input = await readJson(req, patchBody);
  const db = getDb(env);
  await getAssignment(db, id);
  await db
    .update(assignments)
    .set({ ...input, updatedBy: admin.id })
    .where(eq(assignments.id, id));
  return json({ ok: true });
});

/** Deletes answers and files (also from R2). The code stays, revoked, as a record. */
export const DELETE = route(async (req, ctx: Ctx) => {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  const { id } = await ctx.params;
  const db = getDb(env);
  await getAssignment(db, id);
  const deletedFiles = await deleteAssignmentData(db, env, id, admin.id);
  return json({ ok: true, deletedFiles });
});
