import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Every page in this app is dynamic (it depends on a session), so no
// incremental cache is configured.
export default defineCloudflareConfig({});
