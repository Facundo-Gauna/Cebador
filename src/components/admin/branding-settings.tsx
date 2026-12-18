"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { brandStyle, contrastWithWhite, type Branding } from "@/lib/branding";
import { fmtBytes } from "@/lib/format";
import { compressImage } from "@/lib/media-client";
import { LIMITS } from "@/lib/questions";
import { ADMIN_MEDIA_ENDPOINTS, runUpload } from "@/lib/upload-client";
import { Alert, Button, Card, Field, Input, Logo, Spinner } from "../ui";

const SWATCHES = ["#3f6b3a", "#1d4ed8", "#7c3aed", "#be123c", "#c2410c", "#0f766e", "#111827"];

/** Business name, logo and color shown to clients in the portal. */
export function BrandingSettings() {
  const [saved, setSaved] = useState<Branding | null>(null);
  const [b, setB] = useState<Branding | null>(null);
  const [busy, setBusy] = useState<"" | "save" | "logo">("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    api<{ branding: Branding }>("/api/admin/branding").then(
      (r) => {
        setSaved(r.branding);
        setB(r.branding);
      },
      (e) => setError((e as Error).message),
    );
  }, []);

  if (!b || !saved)
    return error ? (
      <Alert tone="error">{error}</Alert>
    ) : (
      <div className="flex justify-center py-6 text-mate-700">
        <Spinner />
      </div>
    );

  const dirty = JSON.stringify(b) !== JSON.stringify(saved);
  const color = b.color ?? "#3f6b3a";
  const lowContrast = b.color !== null && contrastWithWhite(b.color) < 4.5;

  const uploadLogo = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy("logo");
    try {
      if (file.size > LIMITS.adminImage.maxBytes) throw new Error(`La imagen supera los ${fmtBytes(LIMITS.adminImage.maxBytes)}`);
      // Shrunk to 512 px as WebP, which keeps a transparent background.
      const r = await compressImage(file, 512, 0.9);
      const id = await runUpload(
        ADMIN_MEDIA_ENDPOINTS,
        { kind: "image", mime: r.blob.type || file.type, bytes: r.blob.size, width: r.width, height: r.height },
        r.blob,
        { parts: [] },
        () => {},
      );
      setB({ ...b, logoMediaId: id });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const save = async () => {
    setBusy("save");
    setError(null);
    try {
      const r = await api<{ branding: Branding }>("/api/admin/branding", { method: "PUT", body: b });
      setSaved(r.branding);
      setB(r.branding);
      setDone(true);
      setTimeout(() => setDone(false), 2000);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  return (
    <Card className="mb-8 p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-4">
          <Field label="Nombre de tu negocio" htmlFor="br-name" hint="Aparece arriba del campo del código.">
            <Input id="br-name" value={b.name} maxLength={80} onChange={(e) => setB({ ...b, name: e.target.value })} />
          </Field>
          <div>
            <p className="mb-1 text-sm font-medium text-gray-800">Logo</p>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-cream-300 bg-surface px-3 text-sm font-medium text-mate-800 hover:bg-cream-50">
                {busy === "logo" ? "Subiendo…" : b.logoMediaId ? "Cambiar logo" : "Subir logo"}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  disabled={busy === "logo"}
                  onChange={(e) => {
                    void uploadLogo(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
              </label>
              {b.logoMediaId && (
                <Button variant="ghost" size="sm" onClick={() => setB({ ...b, logoMediaId: null })}>
                  Usar el de Cebador
                </Button>
              )}
            </div>
            <p className="mt-1 text-xs text-gray-500">Mejor un PNG cuadrado con fondo transparente.</p>
          </div>
          <div>
            <p className="mb-1 text-sm font-medium text-gray-800">Color de los botones</p>
            <div className="flex flex-wrap items-center gap-2">
              {SWATCHES.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Usar ${c}`}
                  onClick={() => setB({ ...b, color: c === "#3f6b3a" ? null : c })}
                  className={`size-8 rounded-full border-2 ${color === c ? "border-gray-900 dark:border-white" : "border-transparent"}`}
                  style={{ background: c }}
                />
              ))}
              <input
                type="color"
                aria-label="Otro color"
                value={color}
                onChange={(e) => setB({ ...b, color: e.target.value })}
                className="size-8 cursor-pointer rounded border border-cream-300 bg-surface"
              />
            </div>
            {lowContrast && (
              <p className="mt-2 text-sm text-amber-700">
                Con este color el texto blanco de los botones se lee poco. Probá uno más oscuro.
              </p>
            )}
          </div>
        </div>

        <div>
          <p className="mb-1 text-sm font-medium text-gray-800">Así lo ve tu cliente</p>
          <div style={brandStyle(b)} className="rounded-xl border border-cream-200 bg-cream-50 p-4 text-center">
            {b.logoMediaId ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/api/admin/media/${b.logoMediaId}`} alt="" className="mx-auto mb-2 size-14 object-contain" />
            ) : (
              <Logo className="mx-auto mb-2 size-14" />
            )}
            {b.name && <p className="text-sm font-medium text-gray-600">{b.name}</p>}
            <p className="text-lg font-semibold text-mate-800">Tu cuestionario</p>
            <div className="mx-auto mt-3 h-1.5 w-2/3 overflow-hidden rounded-full bg-cream-200">
              <div className="h-full w-1/2 bg-primary" />
            </div>
            <Button className="mt-3" type="button">
              Empezar
            </Button>
          </div>
        </div>
      </div>

      {error && (
        <Alert tone="error" className="mt-3">
          {error}
        </Alert>
      )}
      <div className="mt-4 flex items-center justify-end gap-2">
        {done && <span className="text-sm text-mate-700">Guardado ✓</span>}
        {dirty && (
          <Button variant="ghost" onClick={() => setB(saved)}>
            Descartar
          </Button>
        )}
        <Button onClick={save} loading={busy === "save"} disabled={!dirty || busy === "logo"}>
          Guardar
        </Button>
      </div>
    </Card>
  );
}
