import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { json, requireAdmin, route } from "@/server/http";
import { listConnections } from "@/server/mcp/connections";
import { mcpResource } from "@/server/mcp/oauth";

/** Apps this admin connected through MCP (Ajustes > Conexiones). */
export const GET = route(async (req) => {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  return json({ connections: await listConnections(getDb(env), admin.id), mcpUrl: mcpResource(env) });
});
