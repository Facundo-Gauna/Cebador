/**
 * Client access codes: 12 random characters shown as XXXX-XXXX-XXXX.
 *
 * The alphabet leaves out characters that are easy to confuse (0, O, 1, I, L),
 * which leaves 31 symbols: 12 * log2(31) ≈ 59.4 bits of entropy.
 *
 * Codes are stored encrypted (AES-GCM) so the admin panel can show them
 * again, plus an HMAC-SHA256 fingerprint to look them up without decrypting.
 * A copy of the database alone is not enough to read the codes.
 */

export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
export const CODE_LENGTH = 12;

const enc = new TextEncoder();
const dec = new TextDecoder();

/** Uniform random code using rejection sampling (no modulo bias). */
export function generateCode(random: (n: number) => Uint8Array = randomBytes): string {
  const n = CODE_ALPHABET.length;
  const limit = 256 - (256 % n);
  let out = "";
  while (out.length < CODE_LENGTH) {
    for (const b of random(CODE_LENGTH * 2)) {
      if (b < limit) out += CODE_ALPHABET[b % n];
      if (out.length === CODE_LENGTH) break;
    }
  }
  return out;
}

function randomBytes(n: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(n));
}

/**
 * Uppercases, removes spaces and dashes, and maps look-alike characters
 * (O→0 is not in the alphabet, so O and 0 are rejected later).
 * Returns null when the input cannot be a code.
 */
export function normalizeCode(input: string): string | null {
  const s = input.toUpperCase().replace(/[\s\-_.]/g, "");
  if (s.length !== CODE_LENGTH) return null;
  for (const ch of s) if (!CODE_ALPHABET.includes(ch)) return null;
  return s;
}

export function formatCode(code: string): string {
  return code.match(/.{1,4}/g)!.join("-");
}

/* ------------------------------------------------------------------ */
/* Crypto helpers (Web Crypto, works in Workers, browsers and Node)   */
/* ------------------------------------------------------------------ */

export function b64encode(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function b64decode(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function b64url(bytes: Uint8Array): string {
  return b64encode(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function keyBytes(b64: string, name: string): Uint8Array<ArrayBuffer> {
  if (!b64) throw new Error(`Missing secret ${name}`);
  const bytes = b64decode(b64);
  if (bytes.length < 32) throw new Error(`${name} must be at least 32 bytes (base64)`);
  return bytes;
}

const keyCache = new Map<string, Promise<CryptoKey>>();

function aesKey(b64: string): Promise<CryptoKey> {
  const k = `aes:${b64}`;
  if (!keyCache.has(k)) {
    keyCache.set(
      k,
      crypto.subtle.importKey("raw", keyBytes(b64, "CODE_ENCRYPTION_KEY").slice(0, 32), "AES-GCM", false, [
        "encrypt",
        "decrypt",
      ]),
    );
  }
  return keyCache.get(k)!;
}

export function hmacKey(b64: string, name = "CODE_HMAC_KEY"): Promise<CryptoKey> {
  const k = `hmac:${b64}`;
  if (!keyCache.has(k)) {
    keyCache.set(
      k,
      crypto.subtle.importKey("raw", keyBytes(b64, name), { name: "HMAC", hash: "SHA-256" }, false, [
        "sign",
        "verify",
      ]),
    );
  }
  return keyCache.get(k)!;
}

export async function encryptCode(code: string, keyB64: string): Promise<string> {
  const iv = randomBytes(12);
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(keyB64), enc.encode(code)),
  );
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return b64encode(out);
}

export async function decryptCode(ciphertext: string, keyB64: string): Promise<string> {
  const data = b64decode(ciphertext);
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: data.slice(0, 12) },
    await aesKey(keyB64),
    data.slice(12),
  );
  return dec.decode(pt);
}

export async function hmacHex(value: string, keyB64: string, name?: string): Promise<string> {
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(keyB64, name), enc.encode(value));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function codeFingerprint(normalizedCode: string, keyB64: string): Promise<string> {
  return hmacHex(`code:${normalizedCode}`, keyB64);
}

export function randomId(bytes = 16): string {
  return b64url(randomBytes(bytes));
}
