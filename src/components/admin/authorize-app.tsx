"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { acceptedScope, SCOPE_INFO, type McpScope } from "@/lib/mcp-scopes";
import { ThemeToggle } from "../theme";
import { Alert, Button, Card, Checkbox, Logo, Spinner } from "../ui";

type Info = {
  app: { name: string; uri: string | null; clientId: string; returnsTo: string | null };
  scope: string;
  requested: McpScope[];
};

/** The signed query Better Auth sent with the redirect. It has to go back unchanged. */
function signedQuery(): string {
  return window.location.search.slice(1);
}

async function consent(body: Record<string, unknown>): Promise<string> {
  const res = await fetch("/api/auth/oauth2/consent", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ ...body, oauth_query: signedQuery() }),
    credentials: "same-origin",
  });
  const data = (await res.json().catch(() => ({}))) as { url?: string; message?: string; error_description?: string };
  if (!res.ok || !data.url) {
    throw new Error(data.error_description ?? data.message ?? "No se pudo completar la autorización. Volvé a conectar desde la app.");
  }
  return data.url;
}

/**
 * The screen an admin sees when an app (Claude or another MCP client) asks to
 * connect: what app it is and which permissions to give it. Read starts
 * ticked; Write and Delete start unticked, and Delete shows a red warning.
 */
export function AuthorizeApp() {
  const [info, setInfo] = useState<Info | null>(null);
  const [ticked, setTicked] = useState<McpScope[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"accept" | "deny" | null>(null);

  useEffect(() => {
    api<Info>(`/api/admin/oauth/consent?${signedQuery()}`).then(
      (i) => {
        setInfo(i);
        setTicked(i.requested.filter((s) => SCOPE_INFO[s].byDefault));
      },
      (e) => {
        if ((e as { status?: number }).status === 401) {
          window.location.replace(`/admin/ingresar${window.location.search}`);
          return;
        }
        setError((e as Error).message);
      },
    );
  }, []);

  const toggle = (s: McpScope, on: boolean) => setTicked((t) => (on ? [...t, s] : t.filter((x) => x !== s)));

  const finish = async (accept: boolean) => {
    if (!info) return;
    setBusy(accept ? "accept" : "deny");
    setError(null);
    try {
      const url = await consent(accept ? { accept: true, scope: acceptedScope(info.scope, ticked) } : { accept: false });
      window.location.assign(url);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <ThemeToggle className="fixed top-3 right-3" />
      <div className="mb-6 flex flex-col items-center text-center">
        <Logo className="mb-3 size-12" />
        <h1 className="text-xl font-semibold text-mate-800">Conectar una app a Cebador</h1>
      </div>
      {!info && !error && (
        <div className="flex justify-center text-mate-700" role="status" aria-label="Cargando">
          <Spinner className="size-8" />
        </div>
      )}
      {error && <Alert tone="error" className="mb-4">{error}</Alert>}
      {info && (
        <Card className="space-y-4 p-5">
          <p>
            <strong>{info.app.name}</strong> quiere usar tus datos de Cebador.
            {info.app.uri && <span className="block text-sm break-all text-gray-600">{info.app.uri}</span>}
          </p>
          {info.app.returnsTo && (
            <p className="rounded-lg bg-cream-50 px-3 py-2 text-sm">
              Al terminar vuelve a <strong className="break-all">{info.app.returnsTo}</strong>. Si no es la app que estás
              conectando (por ejemplo, claude.ai para Claude), no la autorices.
            </p>
          )}
          <p className="text-sm text-gray-700">Elegí qué le dejás hacer. Lo podés revocar cuando quieras en Ajustes &gt; Conexiones.</p>
          {info.requested.length === 0 ? (
            <Alert tone="warning">Esta app no pidió ningún permiso de Cebador.</Alert>
          ) : (
            <div className="space-y-3">
              {info.requested.map((s) => {
                const meta = SCOPE_INFO[s];
                const on = ticked.includes(s);
                return (
                  <div key={s} className={meta.risky ? "rounded-lg border border-red-300 p-3" : ""}>
                    <Checkbox checked={on} onChange={(v) => toggle(s, v)} label={<strong>{meta.label}</strong>} />
                    <p className="ml-8 text-sm text-gray-600">{meta.detail}</p>
                    {meta.risky && (
                      <Alert tone="error" className="mt-2 ml-8">
                        Alto riesgo: el modelo podría borrar respuestas, archivos, clientes y plantillas, y no se puede deshacer.
                        Cada borrado pide dos pasos y queda registrado, pero un texto de un cliente podría intentar engañar al
                        modelo. Tildalo solo en una conexión que uses para eso.
                      </Alert>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <Button
              className="flex-1"
              loading={busy === "accept"}
              disabled={busy !== null || ticked.length === 0}
              onClick={() => void finish(true)}
            >
              Autorizar
            </Button>
            <Button variant="outline" className="flex-1" loading={busy === "deny"} disabled={busy !== null} onClick={() => void finish(false)}>
              No autorizar
            </Button>
          </div>
        </Card>
      )}
    </main>
  );
}
