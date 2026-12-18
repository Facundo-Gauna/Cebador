import { getCloudflareContext } from "@opennextjs/cloudflare";
import { assertSecrets } from "./secrets";

export type Env = CloudflareEnv;

/** The Worker's bindings and secrets. Throws a clear error if a secret is missing. */
export function getEnv(): Env {
  const env = getCloudflareContext().env as Env;
  assertSecrets(env);
  return env;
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
