import type { Metadata } from "next";
import { Portal } from "@/components/portal/portal";

export const metadata: Metadata = { title: "Tu cuestionario" };

export default function PortalPage() {
  return <Portal />;
}
