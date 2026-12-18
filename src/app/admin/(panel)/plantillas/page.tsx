import type { Metadata } from "next";
import { TemplatesPage } from "@/components/admin/templates-page";

export const metadata: Metadata = { title: "Plantillas" };

export default function Page() {
  return <TemplatesPage />;
}
