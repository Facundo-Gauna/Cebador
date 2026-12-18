// Custom Worker entry: the app built by OpenNext plus the daily cleanup.
// See https://opennext.js.org/cloudflare/howtos/custom-worker
// The file only exists after `opennextjs-cloudflare build`, so the check must pass with and without it.
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore
import { default as handler } from "./.open-next/worker.js";
import { runCleanup } from "./src/server/cleanup";

export default {
  fetch: handler.fetch,

  async scheduled(_controller: ScheduledController, env: CloudflareEnv, ctx: ExecutionContext) {
    ctx.waitUntil(
      runCleanup(env).then((r) => console.log("cleanup", JSON.stringify(r))),
    );
  },
} satisfies ExportedHandler<CloudflareEnv>;
