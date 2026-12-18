import { and, eq, inArray, lt } from "drizzle-orm";
import { accessAttempts, answerFiles, media, session, verification } from "@/db/schema";
import { markExpired } from "./assignments";
import { getDb } from "./db";
import type { Env } from "./env";
import { abortMultipart, deleteObjects } from "./storage";

const DAY = 24 * 60 * 60 * 1000;

/**
 * Daily job (Cron Trigger): removes expired admin sessions and login codes,
 * old access attempts, uploads that never finished, and marks expired codes.
 */
export async function runCleanup(env: Env, now = new Date()) {
  const db = getDb(env);
  const old = new Date(now.getTime() - DAY);

  await db.batch([
    db.delete(session).where(lt(session.expiresAt, now)),
    db.delete(verification).where(lt(verification.expiresAt, now)),
    db.delete(accessAttempts).where(lt(accessAttempts.at, old)),
  ]);
  await markExpired(db, now);

  const stale = await db
    .select({ id: answerFiles.id, key: answerFiles.r2Key, uploadId: answerFiles.uploadId })
    .from(answerFiles)
    .where(and(eq(answerFiles.status, "pending"), lt(answerFiles.createdAt, old)))
    .limit(90);
  const staleMedia = await db
    .select({ id: media.id, key: media.r2Key, uploadId: media.uploadId })
    .from(media)
    .where(and(eq(media.status, "pending"), lt(media.createdAt, old)))
    .limit(90);

  for (const f of [...stale, ...staleMedia]) {
    if (f.uploadId) await abortMultipart(env, f.key, f.uploadId);
  }
  await deleteObjects(env, [...stale, ...staleMedia].map((f) => f.key));
  if (stale.length) await db.delete(answerFiles).where(inArray(answerFiles.id, stale.map((f) => f.id)));
  if (staleMedia.length) await db.delete(media).where(inArray(media.id, staleMedia.map((f) => f.id)));

  return { staleFiles: stale.length, staleMedia: staleMedia.length };
}
