import { describe, expect, it } from "vitest";
import { brandingSchema, brandStyle, contrastWithWhite, hoverShade } from "@/lib/branding";

describe("branding", () => {
  it("fills defaults and normalizes the color", () => {
    expect(brandingSchema.parse({})).toEqual({ name: "", color: null, logoMediaId: null });
    expect(brandingSchema.parse({ name: " Estudio Sur ", color: "#1D4ED8" })).toMatchObject({
      name: "Estudio Sur",
      color: "#1d4ed8",
    });
    expect(brandingSchema.safeParse({ color: "red" }).success).toBe(false);
  });

  it("measures how readable white text is on the color", () => {
    expect(contrastWithWhite("#3f6b3a")).toBeGreaterThan(4.5);
    expect(contrastWithWhite("#facc15")).toBeLessThan(4.5);
    expect(contrastWithWhite("#000000")).toBeCloseTo(21, 0);
  });

  it("darkens for hover and only overrides when a color is set", () => {
    expect(hoverShade("#ffffff")).toBe("#bfbfbf");
    expect(brandStyle({ color: null })).toEqual({});
    expect(brandStyle({ color: "#1d4ed8" })).toEqual({
      "--color-primary": "#1d4ed8",
      "--color-primary-hover": hoverShade("#1d4ed8"),
    });
  });
});
