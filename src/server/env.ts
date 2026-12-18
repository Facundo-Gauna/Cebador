import { getCloudflareContext } from "@opennextjs/cloudflare";

export type Env = CloudflareEnv;

export function getEnv(): Env {
  return getCloudflareContext().env as Env;
}

/** Runs work after the response is sent (emails, cleanup). */
export function waitUntil(p: Promise<unknown>) {
  try {
    getCloudflareContext().ctx.waitUntil(p.catch((e) => console.error(e)));
  } catch {
    void p.catch((e) => console.error(e));
  }
}

export function appUrl(env: Env): string {
  let url = env.APP_URL || "http://localhost:3000";
  while (url.endsWith("/")) url = url.slice(0, -1);
  return url;
}
