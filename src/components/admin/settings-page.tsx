"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { ThemePicker } from "../theme";
import { Alert, Button, Card, Field, Input, Spinner } from "../ui";
import { BrandingSettings } from "./branding-settings";
import { Connections } from "./connections";
import { InstallHelp } from "./install-help";
import { PageHeader } from "./shell";
import { StorageBar, useStorage } from "./storage-bar";

type AdminRow = { id: string; name: string; email: string; createdAt: string };

export function SettingsPage() {
  const storage = useStorage();
  const [admins, setAdmins] = useState<AdminRow[] | null>(null);
  const [me, setMe] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<{ admins: AdminRow[]; me: string }>("/api/admin/admins").then(
      (r) => {
        setAdmins(r.admins);
        setMe(r.me);
      },
      (e) => setError((e as Error).message),
    );
  }, []);
   
  useEffect(load, [load]);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Ajustes" />
      <InstallHelp />

      <h2 className="mb-2 text-lg font-semibold">Administradores</h2>
      <p className="mb-3 text-sm text-gray-600">
        Entran al panel con su mail y un código de 6 números que les llega en el momento. No hay contraseñas.
      </p>
      {!admins ? (
        <div className="flex justify-center py-6 text-mate-700">
          <Spinner />
        </div>
      ) : (
        <ul className="mb-4 divide-y divide-cream-100 rounded-xl border border-cream-200 bg-surface">
          {admins.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="min-w-0 flex-1">
                <span className="block font-medium">
                  {a.name} {a.id === me && <span className="text-sm font-normal text-gray-500">(vos)</span>}
                </span>
                <span className="block truncate text-sm text-gray-500">
                  {a.email} · desde {fmtDate(a.createdAt)}
                </span>
              </span>
              {a.id !== me && admins.length > 1 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-red-700"
                  onClick={async () => {
                    if (!confirm(`¿Quitarle el acceso a ${a.name}?`)) return;
                    try {
                      await api(`/api/admin/admins/${a.id}`, { method: "DELETE" });
                      load();
                    } catch (e) {
                      setError((e as Error).message);
                    }
                  }}
                >
                  Quitar
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      <Card className="mb-8 p-4">
        <form
          className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              await api("/api/admin/admins", { method: "POST", body: { name, email } });
              setName("");
              setEmail("");
              load();
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Nombre" htmlFor="ad-name">
            <Input id="ad-name" required value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Mail" htmlFor="ad-email">
            <Input id="ad-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Button type="submit" loading={busy}>
            Agregar
          </Button>
        </form>
        {error && (
          <Alert tone="error" className="mt-3">
            {error}
          </Alert>
        )}
      </Card>

      <h2 className="mb-2 text-lg font-semibold">Tu marca en el portal</h2>
      <p className="mb-3 text-sm text-gray-600">
        Lo que ve tu cliente cuando entra con el código: tu nombre, tu logo y el color de los botones.
      </p>
      <BrandingSettings />

      <h2 className="mb-2 text-lg font-semibold">Conexiones</h2>
      <Connections />

      <h2 className="mb-2 text-lg font-semibold">Espacio</h2>
      <StorageBar storage={storage} detailed />

      <h2 className="mt-8 mb-2 text-lg font-semibold">Apariencia</h2>
      <p className="mb-3 text-sm text-gray-600">
        Se guarda en este dispositivo. En automático sigue el modo claro u oscuro del celu o la compu.
      </p>
      <ThemePicker />
    </div>
  );
}
