import { sql } from "drizzle-orm";
import { answerFiles, media } from "@/db/schema";
import { LIMITS } from "@/lib/questions";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { json, requireAdmin, route } from "@/server/http";

/** Space used in R2, counted from the database (files are only stored through the app). */
export const GET = route(async (req) => {
  const env = getEnv();
  await requireAdmin(req, env);
  const db = getDb(env);
  const [[m], [a]] = await Promise.all([
    db.select({ bytes: sql<number>`coalesce(sum(${media.bytes}), 0)` }).from(media),
    db.select({ bytes: sql<number>`coalesce(sum(${answerFiles.bytes}), 0)`, files: sql<number>`count(*)` }).from(answerFiles),
  ]);
  const used = Number(m.bytes) + Number(a.bytes);
  return json({
    mediaBytes: Number(m.bytes),
    answerBytes: Number(a.bytes),
    answerFiles: Number(a.files),
    usedBytes: used,
    freeLimitBytes: LIMITS.r2FreeBytes,
    adminReservedBytes: LIMITS.adminReservedBytes,
    ratio: used / LIMITS.r2FreeBytes,
    warn: used / LIMITS.r2FreeBytes >= 0.8,
  });
});
