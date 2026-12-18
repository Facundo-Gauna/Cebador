import { and, count, eq, gte } from "drizzle-orm";
import { accessAttempts } from "@/db/schema";
import { hmacHex, randomId } from "@/lib/codes";
import type { DB } from "./db";
import type { Env } from "./env";

export const PER_IP_FAILURES = 5;
export const PER_IP_WINDOW_MS = 15 * 60 * 1000;
export const GLOBAL_FAILURES_PER_HOUR = 200;

export function ipHash(env: Env, ip: string): Promise<string> {
  return hmacHex(`ip:${ip}`, env.CODE_HMAC_KEY);
}

/**
 * Returns null when the attempt may go ahead, or the number of seconds
 * to wait. After 5 wrong codes in 15 minutes an IP waits 15 minutes, and a
 * global cap slows down attacks spread over many IPs.
 */
export async function checkAttempts(db: DB, hash: string, now = Date.now()): Promise<number | null> {
  const [perIp] = await db
    .select({ n: count() })
    .from(accessAttempts)
    .where(
      and(
        eq(accessAttempts.ipHash, hash),
        eq(accessAttempts.success, false),
        gte(accessAttempts.at, new Date(now - PER_IP_WINDOW_MS)),
      ),
    );
  if (perIp.n >= PER_IP_FAILURES) return PER_IP_WINDOW_MS / 1000;
  const [global] = await db
    .select({ n: count() })
    .from(accessAttempts)
    .where(and(eq(accessAttempts.success, false), gte(accessAttempts.at, new Date(now - 60 * 60 * 1000))));
  if (global.n >= GLOBAL_FAILURES_PER_HOUR) return 15 * 60;
  return null;
}

export async function recordAttempt(db: DB, hash: string, success: boolean): Promise<void> {
  await db.insert(accessAttempts).values({ id: randomId(), ipHash: hash, success, at: new Date() });
}
