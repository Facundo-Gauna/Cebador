import type { Env } from "./env";
import { HttpError } from "./errors";

/** Secrets the app cannot run without. The three keys must be 32 bytes in base64. */
const KEYS = ["CODE_ENCRYPTION_KEY", "CODE_HMAC_KEY", "SESSION_SIGNING_KEY"] as const;

function isKey(value: unknown): boolean {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    return atob(value.trim()).length >= 32;
  } catch {
    return false;
  }
}

/** Names of the secrets that are missing or not valid, in the order of `.env.example`. */
export function badSecrets(env: Partial<Record<string, unknown>>): string[] {
  const bad: string[] = [];
  if (typeof env.BETTER_AUTH_SECRET !== "string" || env.BETTER_AUTH_SECRET.trim().length < 16) bad.push("BETTER_AUTH_SECRET");
  for (const k of KEYS) if (!isKey(env[k])) bad.push(k);
  return bad;
}

/** True for this computer or an address on the local network. */
export function isPrivateHost(host: string): boolean {
  return /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
}

/** True when the app runs on this computer or the local network, not on Cloudflare. */
export function isLocal(env: Pick<Env, "APP_URL">): boolean {
  try {
    return isPrivateHost(new URL(env.APP_URL || "http://localhost").hostname);
  } catch {
    return false;
  }
}

/** Tells exactly which lines to fill in, so a missing key is not a bare "something went wrong". */
export function secretsMessage(bad: string[], local: boolean): string {
  const list = bad.join(", ");
  return local
    ? `Faltan claves en .dev.vars, o no son válidas: ${list}. Corré "npm run claves" para completarlas solas, ` +
        `o poné en cada línea (por ejemplo ${bad[0]}=) una clave generada con "openssl rand -base64 32". ` +
        "Después reiniciá el servidor."
    : `Faltan secretos en Cloudflare, o no son válidos: ${list}. Cargá cada uno con "npx wrangler secret put NOMBRE".`;
}

const checked = new WeakSet<object>();

/**
 * Checks the secrets once per environment object. On Cloudflare the detail
 * only goes to the logs; visitors get the usual generic error.
 */
export function assertSecrets(env: Env): void {
  if (checked.has(env)) return;
  const bad = badSecrets(env as unknown as Record<string, unknown>);
  if (!bad.length) {
    checked.add(env);
    return;
  }
  const local = isLocal(env);
  const message = secretsMessage(bad, local);
  console.error(message);
  throw new HttpError(500, local ? message : "Algo salió mal. Probá de nuevo.");
}
