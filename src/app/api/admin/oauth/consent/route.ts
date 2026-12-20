import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { eq } from "drizzle-orm";
import { oauthClient } from "@/db/schema";
import { cebadorScopes, MCP_SCOPES } from "@/lib/mcp-scopes";
import { getAuth } from "@/server/auth";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, json, requireAdmin, route } from "@/server/http";

/**
 * What the authorization screen shows: which app asks for access and which
 * permissions it asked for. The query is the one Better Auth signed when it
 * sent the admin here, so it can't be changed by hand.
 */
export const GET = route(async (req) => {
  const env = getEnv();
  await requireAdmin(req, env);
  const query = new URL(req.url).search.slice(1);
  const { secret } = await getAuth(env).$context;
  if (!(await verifyOAuthQueryParams(query, secret))) {
    throw new HttpError(400, "El pedido de autorización venció o no es válido. Volvé a conectar desde la app.");
  }
  const params = new URLSearchParams(query);
  const clientId = params.get("client_id") ?? "";
  const client = await getDb(env).query.oauthClient.findFirst({ where: eq(oauthClient.clientId, clientId) });
  if (!client) throw new HttpError(404, "No encontré la app que pide acceso");
  const scope = params.get("scope");
  const requested = scope ? cebadorScopes(scope) : [...MCP_SCOPES];
  return json({
    app: { name: client.name || "App sin nombre", uri: client.uri, clientId },
    scope: scope ?? [...MCP_SCOPES, "offline_access"].join(" "),
    requested,
  });
});
