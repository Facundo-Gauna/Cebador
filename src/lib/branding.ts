import { z } from "zod";

/** What the client sees in the portal: business name, logo and button color. */
export type Branding = {
  name: string;
  /** "#rrggbb", or null for Cebador's green. */
  color: string | null;
  logoMediaId: string | null;
};

export const DEFAULT_BRANDING: Branding = { name: "", color: null, logoMediaId: null };

export const brandingSchema = z.object({
  name: z.string().trim().max(80, "El nombre es muy largo").default(""),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "Elegí un color válido")
    .transform((c) => c.toLowerCase())
    .nullable()
    .default(null),
  logoMediaId: z.string().min(1).max(64).nullable().default(null),
});

function channels(hex: string): [number, number, number] {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast of white text on this color (1 to 21). Buttons need 4.5 or more to read well. */
export function contrastWithWhite(hex: string): number {
  return 1.05 / (luminance(hex) + 0.05);
}

/** A darker shade of the color, for the hover state of buttons. */
export function hoverShade(hex: string, amount = 0.25): string {
  return `#${channels(hex)
    .map((v) => Math.round(v * (1 - amount)).toString(16).padStart(2, "0"))
    .join("")}`;
}

/** CSS variables that recolor the buttons and the progress bar. Empty when using the default. */
export function brandStyle(b: Pick<Branding, "color">): Record<string, string> {
  if (!b.color) return {};
  return { "--color-primary": b.color, "--color-primary-hover": hoverShade(b.color) };
}
