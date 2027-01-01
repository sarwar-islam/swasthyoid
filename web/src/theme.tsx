import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Theme = "system" | "light" | "dark";
export const TEXT_SIZES = ["normal", "large", "larger"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];
// display preferences only, kept on this device. Theme has a new key: older builds saved "dark" for everyone, and light is now the
// default (owner, 2026-12-24). scripts/prerender.mjs reads the same three before the first paint.
const THEME_KEY = "swasthyoid.theme.v3", TEXT_KEY = "swasthyoid.text", CONTRAST_KEY = "swasthyoid.contrast";

function read<T extends string>(key: string, known: readonly T[]): T | null {
  try {
    return known.find((value) => value === localStorage.getItem(key)) ?? null;
  } catch {
    return null;
  }
}
function keep(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* not remembered */
  }
}
const deviceWantsContrast = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-contrast: more)").matches;

interface Display {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  text: TextSize;
  setText: (text: TextSize) => void;
  contrast: boolean;
  setContrast: (more: boolean) => void;
}
const ThemeContext = createContext<Display | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => read(THEME_KEY, ["dark", "system"]) ?? "light");
  const [text, setTextState] = useState<TextSize>(() => read(TEXT_KEY, TEXT_SIZES) ?? "normal");
  const [contrast, setContrastState] = useState(() => { const saved = read(CONTRAST_KEY, ["more", "normal"]); return saved ? saved === "more" : deviceWantsContrast(); });
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
    keep(THEME_KEY, theme);
  }, [theme]);
  useEffect(() => {
    document.documentElement.setAttribute("data-text", text);
    document.documentElement.setAttribute("data-contrast", contrast ? "more" : "normal");
  }, [text, contrast]);
  const setText = (value: TextSize) => { setTextState(value); keep(TEXT_KEY, value); };
  const setContrast = (more: boolean) => { setContrastState(more); keep(CONTRAST_KEY, more ? "more" : "normal"); };
  return <ThemeContext.Provider value={{ theme, setTheme, text, setText, contrast, setContrast }}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error("useTheme needs a ThemeProvider");
  return value;
}
