import type { Metadata } from "next";
import { AuthorizeApp } from "@/components/admin/authorize-app";

export const metadata: Metadata = { title: "Conectar una app" };

export default function AuthorizePage() {
  return <AuthorizeApp />;
}
