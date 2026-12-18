"use client";

import { createContext, useContext, type ReactNode } from "react";
import { brandStyle, DEFAULT_BRANDING, type Branding } from "@/lib/branding";
import { cn, Logo } from "../ui";

const BrandContext = createContext<Branding>(DEFAULT_BRANDING);

export function useBrand() {
  return useContext(BrandContext);
}

/** Wraps the client portal so its buttons and progress bar take the business color. */
export function BrandScope({ branding, children }: { branding: Branding; children: ReactNode }) {
  return (
    <BrandContext.Provider value={branding}>
      <div style={brandStyle(branding)}>{children}</div>
    </BrandContext.Provider>
  );
}

/** The business logo when there is one, Cebador's otherwise. */
export function BrandLogo({ className }: { className?: string }) {
  const b = useBrand();
  if (!b.logoMediaId) return <Logo className={className} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/api/brand/logo?v=${encodeURIComponent(b.logoMediaId)}`}
      alt={b.name || "Logo"}
      className={cn("object-contain", className)}
    />
  );
}
