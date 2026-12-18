// Light, dark or follow the device. The choice is kept per browser in localStorage.

export type ThemeChoice = "system" | "light" | "dark";

export const THEME_KEY = "cebador-theme";

export const THEME_LABELS: Record<ThemeChoice, string> = {
  system: "Automático",
  light: "Claro",
  dark: "Oscuro",
};

export function parseTheme(value: unknown): ThemeChoice {
  return value === "light" || value === "dark" ? value : "system";
}

export function nextTheme(choice: ThemeChoice): ThemeChoice {
  if (choice === "system") return "light";
  if (choice === "light") return "dark";
  return "system";
}

export function isDark(choice: ThemeChoice, systemDark: boolean): boolean {
  return choice === "dark" || (choice === "system" && systemDark);
}

/**
 * Runs in <head> before the page paints, so a dark page never flashes white.
 * Kept as plain ES5 text because it is inlined, not bundled.
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");var d=t==="dark"||(t!=="light"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d)}catch(e){}})();`;
