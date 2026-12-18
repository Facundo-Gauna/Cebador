import { HttpError, isSecureRequest } from "./http";
import type { Env } from "./env";
import { signToken, verifyToken } from "./signed";

export const PORTAL_COOKIE = "cebador_portal";
const MAX_AGE_SEC = 30 * 24 * 60 * 60;

/** `h` ties the session to the code it was opened with, so changing the code signs everyone out. */
type PortalToken = { a: string; h: string; exp: number };

export function codeTag(codeHash: string): string {
  return codeHash.slice(0, 16);
}

export async function portalCookie(env: Env, req: Request, assignmentId: string, codeHash: string): Promise<string> {
  const token = await signToken(
    { a: assignmentId, h: codeTag(codeHash), exp: Date.now() + MAX_AGE_SEC * 1000 } satisfies PortalToken,
    env.SESSION_SIGNING_KEY,
  );
  return [
    `${PORTAL_COOKIE}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${MAX_AGE_SEC}`,
    isSecureRequest(req) ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export function clearPortalCookie(req: Request): string {
  return `${PORTAL_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isSecureRequest(req) ? "; Secure" : ""}`;
}

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

/** Returns the assignment id and code tag bound to the client's cookie, or throws 401. */
export async function requirePortal(env: Env, req: Request): Promise<{ id: string; tag: string }> {
  const payload = await verifyToken<PortalToken>(readCookie(req, PORTAL_COOKIE), env.SESSION_SIGNING_KEY);
  if (!payload?.h) throw new HttpError(401, "Tu sesión venció. Volvé a escribir tu código.");
  return { id: payload.a, tag: payload.h };
}
