import { eq } from "drizzle-orm";
import { z } from "zod";
import { assignments } from "@/db/schema";
import { codeFingerprint, normalizeCode } from "@/lib/codes";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { clientIp, HttpError, json, readJson, route } from "@/server/http";
import { effectiveStatus } from "@/server/assignments";
import { portalCookie } from "@/server/portal-session";
import { checkAttempts, ipHash, recordAttempt } from "@/server/rate-limit";

const body = z.object({ code: z.string().max(40) });

const WRONG = "Ese código no es válido. Revisalo y probá de nuevo.";

export const POST = route(async (req) => {
  const env = getEnv();
  const db = getDb(env);
  const { code } = await readJson(req, body);
  const hash = await ipHash(env, clientIp(req));
  const wait = await checkAttempts(db, hash);
  if (wait) {
    throw new HttpError(429, `Hubo demasiados intentos. Esperá ${Math.ceil(wait / 60)} minutos y probá de nuevo.`, {
      retryAfter: wait,
    });
  }
  const normalized = normalizeCode(code);
  const a = normalized
    ? await db.query.assignments.findFirst({
        where: eq(assignments.codeHash, await codeFingerprint(normalized, env.CODE_HMAC_KEY)),
      })
    : undefined;
  await recordAttempt(db, hash, Boolean(a));
  if (!a) throw new HttpError(401, WRONG);
  const status = effectiveStatus(a);
  if (status === "revoked") throw new HttpError(403, "Este código ya no está activo. Pedile uno nuevo a quien te lo mandó.");
  if (status === "expired") throw new HttpError(403, "Este código venció. Pedile a quien te lo mandó que lo extienda.");
  return json({ ok: true, status }, { headers: { "set-cookie": await portalCookie(env, req, a.id, a.codeHash) } });
});
