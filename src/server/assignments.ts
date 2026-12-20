import { and, eq, inArray, sql } from "drizzle-orm";
import { answerFiles, answers, assignments, consents } from "@/db/schema";
import {
  codeFingerprint,
  decryptCode,
  encryptCode,
  formatCode,
  generateCode,
  randomId,
} from "@/lib/codes";
import type { TemplateSnapshot } from "@/lib/questions";
import { REMINDABLE } from "@/lib/status";
import type { DB } from "./db";
import { appUrl, type Env } from "./env";
import { HttpError } from "./http";
import { abortMultipart, deleteObjects } from "./storage";
import { snapshotTemplate } from "./templates";

export type AssignmentStatus =
  | "pending"
  | "in_progress"
  | "submitted"
  | "reopened"
  | "revoked"
  | "expired";

export { STATUS_LABELS } from "@/lib/status";

export const WRITABLE: AssignmentStatus[] = ["pending", "in_progress", "reopened"];

export type AssignmentRow = typeof assignments.$inferSelect;

/** Status taking the expiry date into account. */
export function effectiveStatus(a: Pick<AssignmentRow, "status" | "expiresAt">, now = Date.now()): AssignmentStatus {
  const s = a.status as AssignmentStatus;
  if (WRITABLE.includes(s) && a.expiresAt && a.expiresAt.getTime() < now) return "expired";
  return s;
}

export function portalLink(env: Env, code: string): string {
  // The code goes in the fragment: browsers never send it to the server or logs.
  return `${appUrl(env)}/r#${formatCode(code)}`;
}

/** A fresh code that no other questionnaire uses. */
async function uniqueCode(db: DB, env: Env): Promise<{ code: string; hash: string }> {
  for (let i = 0; i < 5; i++) {
    const code = generateCode();
    const hash = await codeFingerprint(code, env.CODE_HMAC_KEY);
    const exists = await db.query.assignments.findFirst({
      columns: { id: true },
      where: eq(assignments.codeHash, hash),
    });
    if (!exists) return { code, hash };
  }
  throw new HttpError(500, "No pude generar un código único");
}

/**
 * Replaces the code of a questionnaire, for when the old one was shared by
 * mistake. The old code and link stop working at once, and so do the
 * sessions opened with it. Answers are kept.
 */
export async function rotateCode(db: DB, env: Env, id: string, adminId: string) {
  const { code, hash } = await uniqueCode(db, env);
  await db
    .update(assignments)
    .set({
      codeCiphertext: await encryptCode(code, env.CODE_ENCRYPTION_KEY),
      codeHash: hash,
      codeLast4: code.slice(-4),
      updatedBy: adminId,
      updatedAt: new Date(),
    })
    .where(eq(assignments.id, id));
  return { code: formatCode(code), link: portalLink(env, code) };
}

export async function createAssignment(
  db: DB,
  env: Env,
  input: { clientId: string; templateId: string; expiresAt: Date | null },
  adminId: string,
) {
  const snapshot = await snapshotTemplate(db, input.templateId);
  const { code, hash } = await uniqueCode(db, env);
  const id = randomId();
  await db.insert(assignments).values({
    id,
    clientId: input.clientId,
    templateId: input.templateId,
    templateVersion: snapshot.version,
    snapshot,
    codeCiphertext: await encryptCode(code, env.CODE_ENCRYPTION_KEY),
    codeHash: hash,
    codeLast4: code.slice(-4),
    status: "pending",
    expiresAt: input.expiresAt,
    createdBy: adminId,
    updatedBy: adminId,
  });
  return { id, code: formatCode(code), link: portalLink(env, code) };
}

export async function revealCode(env: Env, a: Pick<AssignmentRow, "codeCiphertext">) {
  const code = await decryptCode(a.codeCiphertext, env.CODE_ENCRYPTION_KEY);
  return { code: formatCode(code), link: portalLink(env, code) };
}

export async function getAssignment(db: DB, id: string): Promise<AssignmentRow> {
  const a = await db.query.assignments.findFirst({ where: eq(assignments.id, id) });
  if (!a) throw new HttpError(404, "No encontré ese cuestionario");
  return a;
}

export function snapshotOf(a: AssignmentRow): TemplateSnapshot {
  return a.snapshot as TemplateSnapshot;
}

export async function setStatus(db: DB, id: string, status: AssignmentStatus, adminId: string | null) {
  await db
    .update(assignments)
    .set({ status, updatedAt: new Date(), ...(adminId ? { updatedBy: adminId } : {}) })
    .where(eq(assignments.id, id));
}

/**
 * Deletes the answers, consents and files of an assignment (database and R2).
 * The assignment row stays, revoked, as a record of the code.
 */
export async function deleteAssignmentData(db: DB, env: Env, id: string, adminId: string) {
  const files = await db
    .select({ key: answerFiles.r2Key, uploadId: answerFiles.uploadId, status: answerFiles.status })
    .from(answerFiles)
    .where(eq(answerFiles.assignmentId, id));
  for (const f of files) {
    if (f.status === "pending" && f.uploadId) await abortMultipart(env, f.key, f.uploadId);
  }
  await deleteObjects(env, files.map((f) => f.key));
  await db.batch([
    db.delete(answerFiles).where(eq(answerFiles.assignmentId, id)),
    db.delete(answers).where(eq(answers.assignmentId, id)),
    db.delete(consents).where(eq(consents.assignmentId, id)),
    db
      .update(assignments)
      .set({
        status: "revoked",
        dataDeletedAt: new Date(),
        submission: null,
        updatedBy: adminId,
        updatedAt: new Date(),
      })
      .where(eq(assignments.id, id)),
  ]);
  return files.length;
}

/** Bytes used by ready and pending files of an assignment. */
export async function assignmentBytes(db: DB, id: string): Promise<number> {
  const [r] = await db
    .select({ total: sql<number>`coalesce(sum(${answerFiles.bytes}), 0)` })
    .from(answerFiles)
    .where(eq(answerFiles.assignmentId, id));
  return Number(r.total);
}

export async function countFiles(db: DB, id: string, filter: { questionId?: string; kind?: string }) {
  const conds = [eq(answerFiles.assignmentId, id)];
  if (filter.questionId) conds.push(eq(answerFiles.questionId, filter.questionId));
  if (filter.kind) conds.push(eq(answerFiles.kind, filter.kind));
  const [r] = await db.select({ n: sql<number>`count(*)` }).from(answerFiles).where(and(...conds));
  return Number(r.n);
}

export async function markExpired(db: DB, now = new Date()) {
  await db
    .update(assignments)
    .set({ status: "expired", updatedAt: now })
    .where(
      and(
        inArray(assignments.status, WRITABLE),
        sql`${assignments.expiresAt} is not null and ${assignments.expiresAt} < ${now.getTime()}`,
      ),
    );
}

/** "YYYY-MM-DD" as the end of that day, Argentina time (UTC-3). */
export function endOfDayAr(date: string): Date {
  return new Date(`${date}T23:59:59-03:00`);
}

export type StatusAction =
  | { action: "revoke" }
  | { action: "reopen" }
  | { action: "reminded" }
  | { action: "expiry"; expiresAt: string | null };

/**
 * The status buttons of the panel: revoke the code, reopen, change the expiry
 * date, or count a reminder. Returns the resulting status.
 */
export async function changeStatus(db: DB, id: string, input: StatusAction, adminId: string): Promise<AssignmentStatus> {
  const a = await getAssignment(db, id);
  const current = effectiveStatus(a);
  const set: Partial<typeof assignments.$inferInsert> = { updatedBy: adminId, updatedAt: new Date() };

  if (input.action === "reminded") {
    if (!REMINDABLE.includes(current)) throw new HttpError(400, "Este cuestionario no está esperando respuestas");
    await db
      .update(assignments)
      .set({ remindedAt: new Date(), reminderCount: sql`${assignments.reminderCount} + 1`, updatedBy: adminId })
      .where(eq(assignments.id, id));
    return current;
  }
  if (input.action === "revoke") {
    if (current === "revoked") return current;
    set.status = "revoked";
  } else if (input.action === "reopen") {
    if (a.dataDeletedAt) throw new HttpError(400, "Las respuestas de este cuestionario se borraron; asigná uno nuevo");
    // Reopening also lifts a revoke or an expiry (the expiry date is cleared).
    set.status = "reopened";
    if (current === "expired") set.expiresAt = null;
  } else {
    const expiresAt = input.expiresAt ? endOfDayAr(input.expiresAt) : null;
    set.expiresAt = expiresAt;
    if (a.status === "expired" && (!expiresAt || expiresAt.getTime() > Date.now())) {
      set.status = a.submittedAt ? "reopened" : a.startedAt ? "in_progress" : "pending";
    }
  }
  await db.update(assignments).set(set).where(eq(assignments.id, id));
  return effectiveStatus(await getAssignment(db, id));
}
