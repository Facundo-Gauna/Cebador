import type { Metadata } from "next";
import { AdminLogin } from "@/components/admin/login";

export const metadata: Metadata = { title: "Ingresar" };

export default function LoginPage() {
  return <AdminLogin />;
}
