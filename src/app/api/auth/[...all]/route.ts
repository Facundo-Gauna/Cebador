import { hmacHex } from "@/lib/codes";
import { getAuth } from "@/server/auth";
import { getDb } from "@/server/db";
import { getEnv, type Env } from "@/server/env";
import { clientIp, HttpError, json } from "@/server/http";
import { spendToken, tokenWait } from "@/server/rate-limit";
import { isLocal } from "@/server/secrets";

const SEND_OTP = "/email-otp/send-verification-otp";
const WINDOW_MS = 15 * 60 * 1000;
const PER_IP = 6;
const PER_EMAIL = 3;

function tooMany(retryAfter: number) {
  return new Response(JSON.stringify({ code: "TOO_MANY_REQUESTS", message: "Too many requests" }), {
    status: 429,
    headers: { "content-type": "application/json", "retry-after": String(retryAfter) },
  });
}

/** Counter keys for one request to send a login code. */
async function otpKeys(req: Request, env: Env): Promise<{ hash: string; max: number }[]> {
  const body = (await req
    .clone()
    .json()
    .catch(() => ({}))) as { email?: unknown };
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const keys = [{ hash: await hmacHex(`otp-ip:${clientIp(req)}`, env.CODE_HMAC_KEY), max: PER_IP }];
  if (email) keys.push({ hash: await hmacHex(`otp-mail:${email}`, env.CODE_HMAC_KEY), max: PER_EMAIL });
  return keys;
}

/**
 * Each login code is an email that costs quota, so sending them is limited
 * per IP and per address. Better Auth's own limiter keeps its counters in
 * memory, which on Workers is not shared between instances. Only codes that
 * were really sent count, and on this computer without Brevo (codes only go
 * to the console) there is no limit.
 */
async function sendOtp(req: Request, env: Env): Promise<Response> {
  const auth = getAuth(env);
  if (isLocal(env) && !env.BREVO_API_KEY) return auth.handler(req);
  const db = getDb(env);
  const keys = await otpKeys(req, env);
  for (const k of keys) {
    const wait = await tokenWait(db, k.hash, k.max, WINDOW_MS);
    if (wait) return tooMany(wait);
  }
  const res = await auth.handler(req);
  if (res.ok) for (const k of keys) await spendToken(db, k.hash);
  return res;
}

const handler = async (req: Request) => {
  try {
    const env = getEnv();
    if (req.method === "POST" && new URL(req.url).pathname.endsWith(SEND_OTP)) return await sendOtp(req, env);
    return await getAuth(env).handler(req);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, { status: e.status });
    throw e;
  }
};

export { handler as GET, handler as POST };
