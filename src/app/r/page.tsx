import type { Metadata } from "next";
import { BrandScope } from "@/components/portal/brand";
import { Portal } from "@/components/portal/portal";
import { DEFAULT_BRANDING, type Branding } from "@/lib/branding";
import { getBranding } from "@/server/branding";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";

// Read the business name, logo and color on each visit, so a change in Ajustes shows right away.
export const dynamic = "force-dynamic";

async function loadBranding(): Promise<Branding> {
  try {
    return await getBranding(getDb(getEnv()));
  } catch (e) {
    console.error("branding", e);
    return DEFAULT_BRANDING;
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const b = await loadBranding();
  return { title: b.name ? { absolute: `Tu cuestionario · ${b.name}` } : "Tu cuestionario" };
}

export default async function PortalPage() {
  return (
    <BrandScope branding={await loadBranding()}>
      <Portal />
    </BrandScope>
  );
}
