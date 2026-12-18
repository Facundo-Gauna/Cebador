import Link from "next/link";
import { ThemeToggle } from "@/components/theme";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-5 py-10 text-center">
      <ThemeToggle className="fixed top-3 right-3" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.svg" alt="" className="mb-4 size-20" />
      <h1 className="text-3xl font-semibold text-mate-800">Cebador</h1>
      <p className="mt-2 text-gray-600">Cuestionarios para clientes, desde el celular.</p>
      <Link
        href="/r"
        className="mt-8 flex min-h-12 w-full items-center justify-center rounded-lg bg-primary px-5 text-lg font-medium text-white hover:bg-primary-hover"
      >
        Tengo un código
      </Link>
      <Link href="/admin" className="mt-4 min-h-11 text-sm text-mate-700 hover:underline">
        Entrar al panel
      </Link>
    </main>
  );
}
