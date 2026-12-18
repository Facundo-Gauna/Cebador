"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ThemeToggle } from "../theme";
import { Alert, Button, Field, Input, Logo, Spinner } from "../ui";

const MESSAGES: Record<string, string> = {
  INVALID_OTP: "El código no es correcto.",
  OTP_EXPIRED: "El código venció. Pedí uno nuevo.",
  TOO_MANY_ATTEMPTS: "Hubo demasiados intentos. Pedí un código nuevo.",
  INVALID_EMAIL: "Ese mail no es válido.",
};

async function authPost(path: string, body: unknown) {
  let res: Response;
  try {
    res = await fetch(`/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      credentials: "same-origin",
    });
  } catch {
    throw new Error("No hay conexión. Revisá internet y probá de nuevo.");
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { code?: string; message?: string; error?: string };
    if (res.status === 429) throw new Error("Hubo demasiados intentos. Esperá un rato y probá de nuevo.");
    throw new Error(MESSAGES[data.code ?? ""] ?? data.error ?? "No se pudo ingresar. Probá de nuevo.");
  }
}

/** Where to go after signing in: only pages of the panel. */
function nextPage(): string {
  const next = new URLSearchParams(window.location.search).get("volver");
  return next?.startsWith("/admin") && !next.startsWith("/admin/ingresar") ? next : "/admin";
}

/** Admin sign-in: email, then the 6-digit code that arrives by mail. */
export function AdminLogin() {
  const router = useRouter();
  // The session lasts 30 days: if it is still open, go straight to the panel.
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch("/api/admin/me", { credentials: "same-origin", cache: "no-store" })
      .then((r) => {
        if (!alive) return;
        if (r.ok) router.replace(nextPage());
        else setChecking(false);
      })
      .catch(() => alive && setChecking(false));
    return () => {
      alive = false;
    };
  }, [router]);

  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await authPost("/email-otp/send-verification-otp", { email: email.trim().toLowerCase(), type: "sign-in" });
      setStep("code");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setBusy(true);
    setError(null);
    try {
      await authPost("/sign-in/email-otp", { email: email.trim().toLowerCase(), otp });
      router.replace(nextPage());
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  if (checking)
    return (
      <div className="flex min-h-dvh items-center justify-center text-mate-700" role="status" aria-label="Cargando">
        <Spinner className="size-8" />
      </div>
    );

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-5 py-10">
      <ThemeToggle className="fixed top-3 right-3" />
      <div className="mb-8 flex flex-col items-center text-center">
        <Logo className="mb-3 size-14" />
        <h1 className="text-2xl font-semibold text-mate-800">Cebador</h1>
        <p className="text-gray-600">Panel de administración</p>
      </div>
      {step === "email" ? (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <Field label="Tu mail" htmlFor="email">
            <Input
              id="email"
              type="email"
              autoComplete="email"
              required
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          {error && <Alert tone="error">{error}</Alert>}
          <Button type="submit" className="w-full" size="lg" loading={busy}>
            Mandarme un código
          </Button>
        </form>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void verify();
          }}
        >
          <p className="text-sm text-gray-700">
            Si <strong>{email}</strong> es un administrador, le llega un código de 6 números. Vence en 5 minutos.
          </p>
          <Field label="Código" htmlFor="otp">
            <Input
              id="otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              required
              autoFocus
              className="text-center font-mono text-2xl tracking-[0.5em]"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
            />
          </Field>
          {error && <Alert tone="error">{error}</Alert>}
          <Button type="submit" className="w-full" size="lg" loading={busy} disabled={otp.length !== 6}>
            Ingresar
          </Button>
          <div className="flex justify-between text-sm">
            <button type="button" className="min-h-11 text-mate-700" onClick={() => setStep("email")}>
              Cambiar mail
            </button>
            <button type="button" className="min-h-11 text-mate-700" disabled={busy} onClick={send}>
              Reenviar código
            </button>
          </div>
        </form>
      )}
    </main>
  );
}
