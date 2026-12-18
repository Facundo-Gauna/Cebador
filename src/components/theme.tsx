"use client";

import { useCallback, useSyncExternalStore } from "react";
import { isDark, nextTheme, parseTheme, THEME_KEY, THEME_LABELS, type ThemeChoice } from "@/lib/theme";
import { cn } from "./ui";

const listeners = new Set<() => void>();
const DARK_QUERY = "(prefers-color-scheme: dark)";

function readChoice(): ThemeChoice {
  try {
    return parseTheme(localStorage.getItem(THEME_KEY));
  } catch {
    return "system";
  }
}

function apply(choice: ThemeChoice) {
  const dark = isDark(choice, window.matchMedia(DARK_QUERY).matches);
  document.documentElement.classList.toggle("dark", dark);
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const media = window.matchMedia(DARK_QUERY);
  const onSystem = () => apply(readChoice());
  const onStorage = (e: StorageEvent) => {
    if (e.key !== THEME_KEY) return;
    apply(readChoice());
    cb();
  };
  media.addEventListener("change", onSystem);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    media.removeEventListener("change", onSystem);
    window.removeEventListener("storage", onStorage);
  };
}

export function useTheme() {
  const choice = useSyncExternalStore(subscribe, readChoice, () => "system" as ThemeChoice);
  const setChoice = useCallback((next: ThemeChoice) => {
    try {
      if (next === "system") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next);
    } catch {
      // Private mode without storage: the change still applies to this page.
    }
    apply(next);
    listeners.forEach((l) => l());
  }, []);
  return { choice, setChoice };
}

const ICONS: Record<ThemeChoice, string> = { system: "🌓", light: "☀️", dark: "🌙" };

/** Small header button that cycles Automático → Claro → Oscuro. */
export function ThemeToggle({ className }: { className?: string }) {
  const { choice, setChoice } = useTheme();
  const label = `Tema: ${THEME_LABELS[choice].toLowerCase()}. Tocá para cambiar.`;
  return (
    <button
      type="button"
      onClick={() => setChoice(nextTheme(choice))}
      className={cn("flex size-11 items-center justify-center rounded-lg text-lg hover:bg-cream-200", className)}
      aria-label={label}
      title={label}
    >
      <span aria-hidden>{ICONS[choice]}</span>
    </button>
  );
}

/** Three-way choice for the settings page. */
export function ThemePicker() {
  const { choice, setChoice } = useTheme();
  const options: ThemeChoice[] = ["system", "light", "dark"];
  return (
    <div role="radiogroup" aria-label="Apariencia" className="grid grid-cols-3 gap-2">
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          role="radio"
          aria-checked={choice === opt}
          onClick={() => setChoice(opt)}
          className={cn(
            "flex min-h-14 flex-col items-center justify-center rounded-lg border text-sm",
            choice === opt
              ? "border-mate-600 bg-mate-50 font-medium text-mate-800"
              : "border-cream-300 bg-surface text-gray-700 hover:bg-cream-50",
          )}
        >
          <span aria-hidden className="text-lg">
            {ICONS[opt]}
          </span>
          {THEME_LABELS[opt]}
        </button>
      ))}
    </div>
  );
}
