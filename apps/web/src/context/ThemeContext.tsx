import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

export type Theme = "light" | "dark";

const THEME_KEY = "pulsedesk-theme";

/** Resolved CSS variable values, for consumers that need real colors (charts, tooltips). */
export interface ThemeColors {
  bg: string;
  surface: string;
  ink: string;
  muted: string;
  line: string;
  accent: string;
}

interface ThemeValue {
  theme: Theme;
  colors: ThemeColors;
  setTheme: (t: Theme) => void;
  toggle: () => void;
}

function readStoredTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
    /* storage unavailable — fall through to system preference */
  }
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "light";
}

function readColors(): ThemeColors {
  const cs = getComputedStyle(document.documentElement);
  const raw = (name: string) => cs.getPropertyValue(name).trim() || "0 0 0";
  const rgb = (name: string) => `rgb(${raw(name)})`;
  return {
    bg: rgb("--bg"),
    surface: rgb("--surface"),
    ink: rgb("--ink"),
    muted: rgb("--muted"),
    line: rgb("--line"),
    accent: rgb("--accent"),
  };
}

const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => {
    const initial = readStoredTheme();
    // Apply before first paint so charts/colors resolve against the right theme.
    document.documentElement.classList.toggle("dark", initial === "dark");
    return initial;
  });
  const [colors, setColors] = useState<ThemeColors>(() => readColors());

  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* ignore */
    }
    setColors(readColors());
  }, [theme]);

  const setTheme = useCallback((t: Theme) => setThemeState(t), []);
  const toggle = useCallback(() => setThemeState((prev) => (prev === "dark" ? "light" : "dark")), []);

  const value = useMemo<ThemeValue>(() => ({ theme, colors, setTheme, toggle }), [theme, colors, setTheme, toggle]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
