"use client";

import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { ThemeToggle } from "../theme";
import { Alert, Button, Input } from "../ui";
import { BrandLogo, useBrand } from "./brand";

const ALPHABET = /[^23456789ABCDEFGHJKMNPQRSTUVWXYZ]/g;

function clean(v: string) {
  return v
    .toUpperCase()
    .replace(ALPHABET, "")
    .slice(0, 12);
}

function pretty(v: string) {
  return v.replace(/(.{4})(?=.)/g, "$1-");
}

/** Screen where the client types (or the link fills in) their code. */
export function CodeEntry({ initial, onDone }: { initial: string; onDone: () => void }) {
  const brand = useBrand();
  const [code, setCode] = useState(clean(initial));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const tried = useRef(false);

  const submit = async (value = code) => {
    if (value.length !== 12) {
      setError("El código tiene 12 caracteres.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api("/api/portal/login", { method: "POST", body: { code: value } });
      onDone();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "No se pudo entrar. Probá de nuevo.");
    } finally {
      setBusy(false);
    }
  };

  // A link with the code in it signs in by itself.
  useEffect(() => {
    if (!tried.current && clean(initial).length === 12) {
      tried.current = true;
      void submit(clean(initial));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <ThemeToggle className="fixed top-3 right-3" />
      <div className="mb-8 flex flex-col items-center text-center">
        <BrandLogo className="mb-3 size-16" />
        {brand.name && <p className="text-sm font-medium text-gray-600">{brand.name}</p>}
        <h1 className="text-2xl font-semibold text-mate-800">Tu cuestionario</h1>
        <p className="mt-1 text-gray-600">Escribí el código que te mandaron para empezar o seguir donde dejaste.</p>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="space-y-4"
      >
        <label htmlFor="code" className="sr-only">
          Código
        </label>
        <Input
          id="code"
          autoFocus
          autoComplete="one-time-code"
          autoCapitalize="characters"
          spellCheck={false}
          inputMode="text"
          placeholder="XXXX-XXXX-XXXX"
          className="h-14 text-center font-mono text-2xl tracking-widest"
          value={pretty(code)}
          onChange={(e) => setCode(clean(e.target.value))}
        />
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" size="lg" className="w-full" loading={busy}>
          Entrar
        </Button>
      </form>
      <p className="mt-8 text-center text-sm text-gray-500">
        Tus respuestas se guardan solas. Podés cerrar y volver cuando quieras con el mismo código.
      </p>
    </main>
  );
}
