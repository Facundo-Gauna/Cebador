import { and, desc, eq, max } from "drizzle-orm";
import { mcpLog, oauthAccessToken, oauthClient, oauthConsent, oauthRefreshToken, user } from "@/db/schema";
import { cebadorScopes, type McpScope } from "@/lib/mcp-scopes";
import type { DB } from "../db";

/** Scopes as Better Auth stores them on SQLite (a JSON array), or a space separated string. */
export function parseStoredScopes(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const v = JSON.parse(raw) as unknown;
    if (Array.isArray(v)) return v.filter((s): s is string => typeof s === "string");
  } catch {
    // Not JSON: a space separated list.
  }
  return raw.split(/\s+/).filter(Boolean);
}

/**
 * The permissions a request really has: those in the access token that the
 * admin's consent still allows. Revoking the connection deletes the consent,
 * so a token that is still valid stops working at once.
 */
export function effectiveScopes(tokenScope: string | undefined, consentScopes: readonly string[]): McpScope[] {
  return cebadorScopes(tokenScope).filter((s) => consentScopes.includes(s));
}

export type Connection = { userId: string; clientId: string; scopes: McpScope[] };

/** Checks a verified access token against the database: the admin still exists and the connection was not revoked. */
export async function resolveConnection(
  db: DB,
  claims: { sub?: unknown; azp?: unknown; client_id?: unknown; scope?: unknown },
): Promise<Connection | null> {
  const userId = typeof claims.sub === "string" ? claims.sub : null;
  const clientId = typeof claims.azp === "string" ? claims.azp : typeof claims.client_id === "string" ? claims.client_id : null;
  if (!userId || !clientId) return null;
  const [admin, consent] = await Promise.all([
    db.query.user.findFirst({ columns: { id: true }, where: eq(user.id, userId) }),
    db.query.oauthConsent.findFirst({
      where: and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, clientId)),
      orderBy: desc(oauthConsent.updatedAt),
    }),
  ]);
  if (!admin || !consent) return null;
  const scopes = effectiveScopes(typeof claims.scope === "string" ? claims.scope : undefined, parseStoredScopes(consent.scopes));
  if (!scopes.length) return null;
  return { userId, clientId, scopes };
}

/** The apps an admin authorized, with their permissions and last use. */
export async function listConnections(db: DB, userId: string) {
  const rows = await db
    .select({
      id: oauthConsent.id,
      clientId: oauthConsent.clientId,
      scopes: oauthConsent.scopes,
      createdAt: oauthConsent.createdAt,
      updatedAt: oauthConsent.updatedAt,
      name: oauthClient.name,
      uri: oauthClient.uri,
    })
    .from(oauthConsent)
    .leftJoin(oauthClient, eq(oauthClient.clientId, oauthConsent.clientId))
    .where(eq(oauthConsent.userId, userId))
    .orderBy(desc(oauthConsent.createdAt));
  const used = await db
    .select({ clientId: mcpLog.clientId, at: max(mcpLog.at) })
    .from(mcpLog)
    .where(eq(mcpLog.userId, userId))
    .groupBy(mcpLog.clientId);
  const lastUse = new Map(used.map((u) => [u.clientId, u.at]));
  // Better Auth can keep more than one consent row for the same app: show one
  // connection per app, with its newest consent (the one /mcp goes by).
  const newest = new Map<string, (typeof rows)[number]>();
  for (const r of rows) {
    const prev = newest.get(r.clientId);
    if (!prev || (r.updatedAt?.getTime() ?? 0) > (prev.updatedAt?.getTime() ?? 0)) newest.set(r.clientId, r);
  }
  return [...newest.values()].map((r) => ({
    id: r.id,
    clientId: r.clientId,
    name: r.name || r.uri || "App sin nombre",
    scopes: cebadorScopes(parseStoredScopes(r.scopes)),
    createdAt: r.createdAt,
    lastUsedAt: lastUse.get(r.clientId) ?? null,
  }));
}

/** Revokes a connection of this admin: consent, refresh tokens and stored access tokens. */
export async function revokeConnection(db: DB, userId: string, consentId: string): Promise<boolean> {
  const consent = await db.query.oauthConsent.findFirst({
    where: and(eq(oauthConsent.id, consentId), eq(oauthConsent.userId, userId)),
  });
  if (!consent) return false;
  await db.batch([
    db.delete(oauthAccessToken).where(and(eq(oauthAccessToken.userId, userId), eq(oauthAccessToken.clientId, consent.clientId))),
    db.delete(oauthRefreshToken).where(and(eq(oauthRefreshToken.userId, userId), eq(oauthRefreshToken.clientId, consent.clientId))),
    db.delete(oauthConsent).where(and(eq(oauthConsent.userId, userId), eq(oauthConsent.clientId, consent.clientId))),
  ]);
  return true;
}
