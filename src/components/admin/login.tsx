"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ThemeToggle } from "../theme";
import { Alert, Button, Field, Input, Logo, Spinner } from "../ui";

const MESSAGES: Record<string, string> = {
  INVALID_OTP: "El código no es correcto.",
  OTP_EXPIRED: "El código venció. Pedí uno nuevo.",
  TOO_MANY_ATTEMPTS: "Hubo demasiados intentos. Pedí un código nuevo.",
  INVALID_EMAIL: "Ese mail no es válido.",
};

async function authPost(path: string, body: unknown): Promise<{ url?: string }> {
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
  return (await res.json().catch(() => ({}))) as { url?: string };
}

/**
 * When an app (for example Claude) asks to connect by MCP, the sign-in page
 * opens with a signed query. Sending it back with the sign-in lets Better Auth
 * continue to the authorization screen.
 */
function oauthQuery(): string | null {
  const params = new URLSearchParams(window.location.search);
  if (!params.has("sig")) return null;
  const signed = new Set(params.getAll("ba_param"));
  const out = new URLSearchParams();
  for (const [k, v] of params) if (k === "sig" || k === "ba_param" || signed.has(k)) out.append(k, v);
  return out.toString();
}

const noSubscribe = () => () => {};

/** Only addresses of this site, or the app's own redirect that Better Auth built. */
function safeRedirect(url: string): string | null {
  try {
    const u = new URL(url, window.location.origin);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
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
  // Connecting an app: the admin signs in again even with an open session.
  const connecting = useSyncExternalStore(noSubscribe, () => oauthQuery() !== null, () => false);
  const [sessionChecked, setSessionChecked] = useState(false);
  const checking = !connecting && !sessionChecked;
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    if (connecting) return;
    fetch("/api/admin/me", { credentials: "same-origin", cache: "no-store" })
      .then((r) => {
        if (!alive) return;
        if (r.ok) router.replace(nextPage());
        else setSessionChecked(true);
      })
      .catch(() => alive && setSessionChecked(true));
    return () => {
      alive = false;
    };
  }, [router, connecting]);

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
      const query = oauthQuery();
      const res = await authPost("/sign-in/email-otp", {
        email: email.trim().toLowerCase(),
        otp,
        ...(query ? { oauth_query: query } : {}),
      });
      const next = query && res.url ? safeRedirect(res.url) : null;
      if (next) window.location.assign(next);
      else router.replace(nextPage());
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
        <p className="text-gray-600">{connecting ? "Entrá para conectar una app a Cebador" : "Panel de administración"}</p>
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
