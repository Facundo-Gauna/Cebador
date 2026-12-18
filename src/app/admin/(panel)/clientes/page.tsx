import type { Metadata } from "next";
import { ClientsPage } from "@/components/admin/clients-page";

export const metadata: Metadata = { title: "Clientes" };

export default function Page() {
  return <ClientsPage />;
}
