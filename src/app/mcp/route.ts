import { requireMcpAuth } from "@better-auth/mcp";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { MCP_SCOPES } from "@/lib/mcp-scopes";
import { getAuth } from "@/server/auth";
import { getDb } from "@/server/db";
import { appUrl, getEnv } from "@/server/env";
import { resolveConnection } from "@/server/mcp/connections";
import { mcpResource } from "@/server/mcp/oauth";
import { buildMcpServer } from "@/server/mcp/server";

/**
 * Cebador's MCP server. Every request carries an access token issued by
 * Better Auth (OAuth, see src/server/auth.ts); the tools it sees depend on the
 * permissions the admin gave that connection.
 */
async function handle(req: Request): Promise<Response> {
  const env = getEnv();
  const resource = mcpResource(env);
  const protectedHandler = requireMcpAuth(
    getAuth(env),
    async (request, claims) => {
      const db = getDb(env);
      const conn = await resolveConnection(db, claims);
      if (!conn) {
        // The connection was revoked in Ajustes > Conexiones, or the admin no longer exists.
        return new Response(
          JSON.stringify({ jsonrpc: "2.0", error: { code: -32001, message: "La conexión fue revocada. Volvé a conectar Cebador." }, id: null }),
          {
            status: 401,
            headers: {
              "content-type": "application/json",
              "www-authenticate": `Bearer error="invalid_token", error_description="connection revoked", resource_metadata="${appUrl(env)}/.well-known/oauth-protected-resource/mcp"`,
            },
          },
        );
      }
      const handler = createMcpHandler(() => buildMcpServer({ db, env, ...conn }));
      return handler.fetch(request);
    },
    { resource, challengeScopes: ["offline_access", ...MCP_SCOPES] },
  );
  return protectedHandler(req);
}

export { handle as GET, handle as POST, handle as DELETE };
