import { appUrl, type Env } from "./env";
import { isLocal, isPrivateHost } from "./secrets";

/**
 * Origins allowed to sign in to the panel. On Cloudflare only APP_URL. While
 * testing on this computer the panel can also be opened from the local network
 * (for example a phone on 192.168.x.x) without "Invalid origin" errors.
 */
export function trustedOrigins(env: Env): string[] | ((req?: Request) => string[]) {
  const base = appUrl(env);
  if (!isLocal(env)) return [base];
  return (req) => {
    const origin = req?.headers.get("origin");
    if (!origin) return [base];
    try {
      const url = new URL(origin);
      const ok = (url.protocol === "http:" || url.protocol === "https:") && isPrivateHost(url.hostname);
      return ok && url.origin !== base ? [base, url.origin] : [base];
    } catch {
      return [base];
    }
  };
}
