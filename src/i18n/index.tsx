import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { en, type Key } from "./en";
import { es } from "./es";

export type Locale = "en" | "es";
export const LOCALES: { id: Locale; label: string }[] = [
  { id: "en", label: "English" },
  { id: "es", label: "Español" },
];

const DICTIONARIES: Record<Locale, Record<Key, string>> = { en, es };
const STORAGE_KEY = "c4l1n.locale";

/** Replaces {name} placeholders. Unknown placeholders are left as they are. */
export function format(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function detectLocale(stored: string | null, languages: readonly string[]): Locale {
  if (stored === "en" || stored === "es") return stored;
  for (const l of languages) {
    const base = l.toLowerCase().split("-")[0];
    if (base === "es") return "es";
    if (base === "en") return "en";
  }
  return "en";
}

export type TFunction = (key: Key, vars?: Record<string, string | number>) => string;

interface I18n {
  locale: Locale;
  setLocale: (l: Locale) => void;
  t: TFunction;
}

const Ctx = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(() =>
    detectLocale(
      typeof localStorage !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null,
      typeof navigator !== "undefined" ? navigator.languages ?? [navigator.language] : [],
    ),
  );

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((l: Locale) => {
    localStorage.setItem(STORAGE_KEY, l);
    setLocaleState(l);
  }, []);

  const value = useMemo<I18n>(() => {
    const dict = DICTIONARIES[locale];
    return { locale, setLocale, t: (key, vars) => format(dict[key], vars) };
  }, [locale, setLocale]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useI18n(): I18n {
  const v = useContext(Ctx);
  if (!v) throw new Error("I18nProvider is missing");
  return v;
}

export function useT(): TFunction {
  return useI18n().t;
}
