import { getAuth } from "@/server/auth";
import { getEnv } from "@/server/env";

/**
 * OAuth discovery for MCP clients: /.well-known/oauth-protected-resource/mcp
 * and /.well-known/oauth-authorization-server/api/auth. Better Auth answers
 * them from their full path, so the request goes through as is.
 */
async function handle(req: Request): Promise<Response> {
  const res = await getAuth(getEnv()).handler(req);
  // MCP clients that run in a browser read these documents from another origin.
  const headers = new Headers(res.headers);
  headers.set("access-control-allow-origin", "*");
  return new Response(res.body, { status: res.status, headers });
}

export { handle as GET, handle as HEAD };
