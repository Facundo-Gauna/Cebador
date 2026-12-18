import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-5 text-center">
      <h1 className="text-2xl font-semibold text-mate-800">No encontramos esta página</h1>
      <Link href="/" className="mt-4 text-mate-700 hover:underline">
        Volver al inicio
      </Link>
    </main>
  );
}
