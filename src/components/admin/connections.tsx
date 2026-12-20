"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { fmtAgo, fmtDate } from "@/lib/format";
import { SCOPE_INFO, type McpScope } from "@/lib/mcp-scopes";
import { Alert, Badge, Button, Spinner } from "../ui";

type Connection = {
  id: string;
  clientId: string;
  name: string;
  scopes: McpScope[];
  createdAt: string | null;
  lastUsedAt: string | null;
};

/**
 * Ajustes > Conexiones: apps that this admin connected through MCP (for
 * example Claude), with their permissions and last use. Revoking cuts access
 * at once.
 */
export function Connections() {
  const [mcpUrl, setMcpUrl] = useState("");
  const [rows, setRows] = useState<Connection[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<{ connections: Connection[]; mcpUrl: string }>("/api/admin/connections").then(
      (r) => {
        setRows(r.connections);
        setMcpUrl(r.mcpUrl);
      },
      (e) => setError((e as Error).message),
    );
  }, []);

  useEffect(load, [load]);

  return (
    <div className="mb-8">
      <p className="mb-3 text-sm text-gray-600">
        Para usar Cebador desde Claude u otra app con MCP, agregá un conector con la dirección{" "}
        <code className="rounded bg-cream-100 px-1 break-all">{mcpUrl || "…/mcp"}</code>. Al conectar entrás con tu mail y elegís qué
        le dejás hacer a esa app.
      </p>
      {error && (
        <Alert tone="error" className="mb-3">
          {error}
        </Alert>
      )}
      {!rows ? (
        !error && (
          <div className="flex justify-center py-6 text-mate-700">
            <Spinner />
          </div>
        )
      ) : rows.length === 0 ? (
        <p className="rounded-xl border border-cream-200 bg-surface px-4 py-3 text-sm text-gray-600">
          Todavía no conectaste ninguna app.
        </p>
      ) : (
        <ul className="divide-y divide-cream-100 rounded-xl border border-cream-200 bg-surface">
          {rows.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">{c.name}</span>
                <span className="mt-1 flex flex-wrap gap-1">
                  {c.scopes.map((s) => (
                    <Badge key={s} tone={SCOPE_INFO[s].risky ? "red" : "gray"}>
                      {SCOPE_INFO[s].label}
                    </Badge>
                  ))}
                </span>
                <span className="mt-1 block text-sm text-gray-500">
                  {c.createdAt ? `Conectada el ${fmtDate(c.createdAt)}` : "Conectada"} ·{" "}
                  {c.lastUsedAt ? `último uso ${fmtAgo(c.lastUsedAt)}` : "sin uso todavía"}
                </span>
              </span>
              <Button
                variant="ghost"
                size="sm"
                className="text-red-700"
                onClick={async () => {
                  if (!confirm(`¿Revocar la conexión de ${c.name}? Va a perder el acceso enseguida.`)) return;
                  try {
                    await api(`/api/admin/connections/${c.id}`, { method: "DELETE" });
                    load();
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                Revocar
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
