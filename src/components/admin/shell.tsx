"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError } from "@/lib/api";
import { ThemeToggle } from "../theme";
import { Alert, Badge, Button, cn, Logo, Spinner } from "../ui";

export type Admin = { id: string; name: string; email: string };

const AdminContext = createContext<Admin | null>(null);
export const useAdmin = () => useContext(AdminContext)!;

const NAV = [
  { href: "/admin", label: "Cuestionarios", icon: "📋" },
  { href: "/admin/plantillas", label: "Plantillas", icon: "🧩" },
  { href: "/admin/clientes", label: "Clientes", icon: "👥" },
  { href: "/admin/ajustes", label: "Ajustes", icon: "⚙️" },
];

function active(path: string, href: string) {
  if (href === "/admin") return path === "/admin" || path.startsWith("/admin/cuestionarios");
  return path.startsWith(href);
}

export function AdminShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [admin, setAdmin] = useState<Admin | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const load = () => {
    api<{ admin: Admin }>("/api/admin/me")
      .then((r) => setAdmin(r.admin))
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) router.replace(`/admin/ingresar?volver=${encodeURIComponent(path)}`);
        // Any other error keeps the session: offer to try again instead of spinning forever.
        else setFailed(e instanceof Error ? e.message : "No se pudo cargar el panel.");
      });
  };

  useEffect(() => {
    load();
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { scope: "/admin" }).catch(() => {});
    // Only on first load: the session lasts 30 days.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!admin && failed)
    return (
      <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 px-5">
        <Alert tone="error">{failed}</Alert>
        <Button
          onClick={() => {
            setFailed(null);
            load();
          }}
        >
          Probar de nuevo
        </Button>
      </div>
    );

  if (!admin)
    return (
      <div className="flex min-h-dvh items-center justify-center text-mate-700">
        <Spinner className="size-8" />
      </div>
    );

  const signOut = async () => {
    await fetch("/api/auth/sign-out", { method: "POST", credentials: "same-origin" }).catch(() => {});
    router.replace("/admin/ingresar");
  };

  return (
    <AdminContext.Provider value={admin}>
      <div className="min-h-dvh lg:flex">
        <aside className="hidden w-60 shrink-0 flex-col border-r border-cream-200 bg-surface lg:flex">
          <Link href="/admin" className="flex items-center gap-2 px-5 py-5">
            <Logo className="size-9" />
            <span className="text-lg font-semibold text-mate-800">Cebador</span>
          </Link>
          <nav className="flex-1 space-y-1 px-3">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-lg px-3 text-gray-700 hover:bg-cream-100",
                  active(path, n.href) && "bg-mate-50 font-medium text-mate-800",
                )}
              >
                <span aria-hidden>{n.icon}</span>
                {n.label}
              </Link>
            ))}
          </nav>
          <div className="border-t border-cream-200 p-4 text-sm">
            <p className="truncate font-medium">{admin.name}</p>
            <p className="truncate text-gray-500">{admin.email}</p>
            <div className="mt-2 flex items-center justify-between">
              <button type="button" onClick={signOut} className="min-h-9 text-mate-700 hover:underline">
                Cerrar sesión
              </button>
              <ThemeToggle className="-mr-2" />
            </div>
          </div>
        </aside>

        <header className="sticky top-0 z-30 flex items-center gap-2 border-b border-cream-200 bg-surface/95 px-4 py-2 backdrop-blur lg:hidden">
          <Logo className="size-8" />
          <span className="flex-1 font-semibold text-mate-800">Cebador</span>
          <Badge>{admin.name.split(" ")[0]}</Badge>
          <ThemeToggle />
          <button type="button" onClick={signOut} className="min-h-11 px-2 text-sm text-gray-600">
            Salir
          </button>
        </header>

        <main className="min-w-0 flex-1 px-4 pt-5 pb-24 sm:px-6 lg:px-8 lg:pb-10">{children}</main>

        <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-cream-200 bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className={cn(
                "flex min-h-14 flex-col items-center justify-center text-xs text-gray-600",
                active(path, n.href) && "font-semibold text-mate-800",
              )}
            >
              <span aria-hidden className="text-lg">
                {n.icon}
              </span>
              {n.label}
            </Link>
          ))}
        </nav>
      </div>
    </AdminContext.Provider>
  );
}

export function PageHeader({ title, children, back }: { title: ReactNode; children?: ReactNode; back?: string }) {
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3">
      {back && (
        <Link href={back} className="-ml-2 flex size-10 items-center justify-center rounded-lg text-xl text-gray-600 hover:bg-cream-100" aria-label="Volver">
          ←
        </Link>
      )}
      <h1 className="min-w-0 flex-1 text-2xl font-semibold text-gray-900">{title}</h1>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}
