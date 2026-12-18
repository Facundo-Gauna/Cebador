import { describe, expect, it } from "vitest";
import { isDark, nextTheme, parseTheme, THEME_SCRIPT } from "@/lib/theme";

describe("theme", () => {
  it("treats anything unknown as following the device", () => {
    expect(parseTheme(null)).toBe("system");
    expect(parseTheme("blue")).toBe("system");
    expect(parseTheme("dark")).toBe("dark");
  });

  it("cycles automático, claro, oscuro", () => {
    expect(nextTheme("system")).toBe("light");
    expect(nextTheme("light")).toBe("dark");
    expect(nextTheme("dark")).toBe("system");
  });

  it("only follows the device in automático", () => {
    expect(isDark("system", true)).toBe(true);
    expect(isDark("system", false)).toBe(false);
    expect(isDark("light", true)).toBe(false);
    expect(isDark("dark", false)).toBe(true);
  });

  it("ships a head script that parses", () => {
    expect(() => new Function(THEME_SCRIPT)).not.toThrow();
  });
});
