import { hmacHex } from "@/lib/codes";
import { getAuth } from "@/server/auth";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { clientIp, HttpError, json } from "@/server/http";
import { takeToken } from "@/server/rate-limit";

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

/**
 * Each login code is an email that costs quota, so sending them is limited
 * per IP and per address. Better Auth's own limiter keeps its counters in
 * memory, which on Workers is not shared between instances.
 */
async function limitOtpMail(req: Request): Promise<Response | null> {
  if (req.method !== "POST" || !new URL(req.url).pathname.endsWith(SEND_OTP)) return null;
  const env = getEnv();
  const db = getDb(env);
  const body = (await req
    .clone()
    .json()
    .catch(() => ({}))) as { email?: unknown };
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const ipWait = await takeToken(db, await hmacHex(`otp-ip:${clientIp(req)}`, env.CODE_HMAC_KEY), PER_IP, WINDOW_MS);
  if (ipWait) return tooMany(ipWait);
  if (email) {
    const mailWait = await takeToken(db, await hmacHex(`otp-mail:${email}`, env.CODE_HMAC_KEY), PER_EMAIL, WINDOW_MS);
    if (mailWait) return tooMany(mailWait);
  }
  return null;
}

const handler = async (req: Request) => {
  try {
    return (await limitOtpMail(req)) ?? (await getAuth(getEnv()).handler(req));
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, { status: e.status });
    throw e;
  }
};

export { handler as GET, handler as POST };
