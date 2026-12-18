import { b64decode, b64url, hmacKey } from "@/lib/codes";

const enc = new TextEncoder();
const dec = new TextDecoder();

function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  return b64decode(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
}

/** Compact signed token: base64url(json).base64url(hmac). */
export async function signToken(payload: object, keyB64: string): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(
    await crypto.subtle.sign("HMAC", await hmacKey(keyB64, "SESSION_SIGNING_KEY"), enc.encode(body)),
  );
  return `${body}.${b64url(sig)}`;
}

/** Returns the payload when the signature is valid and `exp` (ms) is in the future. */
export async function verifyToken<T extends { exp: number }>(
  token: string | undefined | null,
  keyB64: string,
): Promise<T | null> {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  let ok = false;
  try {
    ok = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(keyB64, "SESSION_SIGNING_KEY"),
      fromB64url(sig),
      enc.encode(body),
    );
  } catch {
    return null;
  }
  if (!ok) return null;
  try {
    const payload = JSON.parse(dec.decode(fromB64url(body))) as T;
    if (typeof payload.exp !== "number" || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}
