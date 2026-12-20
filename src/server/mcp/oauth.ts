import { appUrl, type Env } from "../env";

/** The protected resource MCP clients connect to. Access tokens are bound to it. */
export function mcpResource(env: Env): string {
  return `${appUrl(env)}/mcp`;
}

/**
 * Fetches a Client ID Metadata Document (an app that identifies itself with a
 * URL). Workers' fetch already refuses private addresses
 * (`global_fetch_strictly_public` in wrangler.jsonc); redirects are never
 * followed, and only https is allowed.
 */
export async function fetchClientMetadata(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : input.toString());
  if (url.protocol !== "https:") throw new TypeError("Only https metadata documents are allowed");
  return fetch(input, { ...init, redirect: "manual" });
}
