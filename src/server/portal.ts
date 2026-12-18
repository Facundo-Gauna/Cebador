import { and, eq, inArray } from "drizzle-orm";
import { answerFiles, answers, assignments, clients, consents } from "@/db/schema";
import { allQuestions, type AnswerValue, type TemplateSnapshot } from "@/lib/questions";
import type { DB } from "./db";
import type { Env } from "./env";
import { HttpError } from "./http";
import { effectiveStatus, getAssignment, snapshotOf, WRITABLE, type AssignmentRow } from "./assignments";
import { codeTag, requirePortal } from "./portal-session";

export type PortalContext = {
  assignment: AssignmentRow;
  snapshot: TemplateSnapshot;
  status: ReturnType<typeof effectiveStatus>;
};

export async function portalContext(db: DB, env: Env, req: Request): Promise<PortalContext> {
  const { id, tag } = await requirePortal(env, req);
  let assignment: AssignmentRow;
  try {
    assignment = await getAssignment(db, id);
  } catch {
    throw new HttpError(401, "Tu sesión venció. Volvé a escribir tu código.");
  }
  if (codeTag(assignment.codeHash) !== tag) {
    throw new HttpError(401, "Tu código cambió. Escribí el código nuevo que te mandaron.");
  }
  const status = effectiveStatus(assignment);
  if (status === "revoked") throw new HttpError(403, "Este código ya no está activo.");
  return { assignment, snapshot: snapshotOf(assignment), status };
}

export function requireWritable(ctx: PortalContext) {
  if (ctx.status === "expired") throw new HttpError(403, "Este código venció.");
  if (!WRITABLE.includes(ctx.status)) throw new HttpError(409, "Este cuestionario ya fue enviado.");
}

export async function requireConsent(db: DB, assignmentId: string) {
  const c = await db.query.consents.findFirst({
    columns: { id: true },
    where: eq(consents.assignmentId, assignmentId),
  });
  if (!c) throw new HttpError(403, "Primero tenés que aceptar el aviso.");
}

export function findQuestion(snapshot: TemplateSnapshot, questionId: string) {
  const q = allQuestions(snapshot).find((x) => x.id === questionId);
  if (!q) throw new HttpError(404, "No encontré esa pregunta");
  return q;
}

/** Marks the questionnaire as started the first time the client writes. */
export async function markStarted(db: DB, a: AssignmentRow) {
  if (a.status === "pending") {
    await db
      .update(assignments)
      .set({ status: "in_progress", startedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(assignments.id, a.id), eq(assignments.status, "pending")));
  }
}

export async function portalState(db: DB, ctx: PortalContext) {
  const id = ctx.assignment.id;
  const [client, ans, files, consent] = await Promise.all([
    db.query.clients.findFirst({ columns: { name: true }, where: eq(clients.id, ctx.assignment.clientId) }),
    db.select({ questionId: answers.questionId, value: answers.value }).from(answers).where(eq(answers.assignmentId, id)),
    db
      .select({
        id: answerFiles.id,
        questionId: answerFiles.questionId,
        kind: answerFiles.kind,
        mime: answerFiles.mime,
        bytes: answerFiles.bytes,
        durationMs: answerFiles.durationMs,
        status: answerFiles.status,
      })
      .from(answerFiles)
      .where(and(eq(answerFiles.assignmentId, id), inArray(answerFiles.status, ["ready", "pending"]))),
    db.query.consents.findFirst({ columns: { acceptedAt: true }, where: eq(consents.assignmentId, id) }),
  ]);
  return {
    status: ctx.status,
    ref: ctx.assignment.codeLast4,
    // Stable even when the code changes: names what this phone keeps (drafts, step, upload queue).
    key: id,
    clientName: client?.name ?? "",
    submittedAt: ctx.assignment.submittedAt,
    consentAcceptedAt: consent?.acceptedAt ?? null,
    questionnaire: ctx.snapshot,
    answers: Object.fromEntries(ans.map((a) => [a.questionId, a.value as AnswerValue])),
    files,
  };
}
