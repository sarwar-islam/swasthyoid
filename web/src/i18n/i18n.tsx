import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Key } from "./strings";
import { bn, en } from "./strings.public";

export type Lang = "bn" | "en";
const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
const LANG_KEY = "swasthyoid.lang"; // a display preference only; health data is in browser storage only as the encrypted offline copy (offline.ts)

/** ASCII digits in `text` as Bangla digits (০-৯). Everything else is unchanged. */
export function toBanglaDigits(text: string): string {
  return text.replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)]);
}

/** Bangla digits in `text` as ASCII digits: what is sent to the API and stored. */
export function toAsciiDigits(text: string): string {
  return text.replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
}

/** Digits for display in the current language (IDs, codes, numbers already formatted as text). */
export function localDigits(text: string, lang: Lang): string {
  return lang === "bn" ? toBanglaDigits(text) : text;
}

export function formatNumber(value: number, lang: Lang, options?: Intl.NumberFormatOptions): string {
  return localDigits(new Intl.NumberFormat("en-US", { useGrouping: false, ...options }).format(value), lang);
}

export function formatDate(iso: string, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "long", year: "numeric" })
    .format(new Date(iso));
}

/** An entry's date as far as it is known: "17 August 2021", "August 2021" or "2021", never a made-up day. */
export function formatEventDate(e: { date: string; date_precision: "day" | "month" | "year" }, lang: Lang): string {
  if (e.date_precision === "day") return formatDate(e.date, lang);
  return new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB", { year: "numeric", timeZone: "UTC",
    ...(e.date_precision === "month" ? { month: "long" } : {}) }).format(new Date(e.date));
}

// audit M-05: typed day/month/year (Bangla or English digits), so the order never depends on the browser's locale
export function isoFromDayFirst(text: string): string | null {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(toAsciiDigits(text.trim()));
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : null; // 31/02 is not a date
}
/** As much of a date as is known: "17/08/2021", "08/2021" or "2021", with the first day of what is left out. */
export function partFromDayFirst(text: string): { date: string; date_precision: "day" | "month" | "year" } | null {
  const typed = toAsciiDigits(text.trim());
  const missing = ["", "01/", "01/01/"][[/^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$/, /^\d{1,2}[/.-]\d{4}$/, /^\d{4}$/].findIndex((shape) => shape.test(typed))];
  const date = missing === undefined ? null : isoFromDayFirst(missing + typed);
  return date ? { date, date_precision: missing === "" ? "day" : missing === "01/" ? "month" : "year" } : null;
}

/** Date and time to the minute (audit and metrics), in the local digits. */
export function formatDateTime(iso: string, lang: Lang): string {
  return localDigits(new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso)), lang); // 24-hour: no Latin AM/PM in Bangla
}

const DAY_PARTS: Array<[number, string]> = [[4, "রাত"], [6, "ভোর"], [12, "সকাল"], [16, "দুপুর"], [18, "বিকাল"], [20, "সন্ধ্যা"], [24, "রাত"]];

/** An appointment's day in Bangladesh, wherever the phone is: "Monday 28 December". */
export function formatDay(iso: string, lang: Lang): string {
  return new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", weekday: "long", day: "numeric", month: "long" }).format(new Date(iso));
}

/** Its clock time in Bangladesh as people say it: "সকাল ১০:৩০", "10:30 am". */
export function formatTime(iso: string, lang: Lang): string {
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso)).split(":");
  const clock = `${Number(h) % 12 || 12}:${m}`;
  return lang === "bn" ? `${DAY_PARTS.find(([end]) => Number(h) < end)![1]} ${toBanglaDigits(clock)}` : `${clock} ${Number(h) < 12 ? "am" : "pm"}`;
}

export const formatSlot = (iso: string, lang: Lang) => `${formatDay(iso, lang)}, ${formatTime(iso, lang)}`;

const WORDS: Record<Lang, Partial<Record<Key, string>>> = { bn: { ...bn }, en: { ...en } };
/** The portals' words join the first pages' (./all). */
export function addWords(more: Record<Lang, Record<Key, string>>) {
  Object.assign(WORDS.bn, more.bn);
  Object.assign(WORDS.en, more.en);
}
export const hasWord = (key: string): key is Key => key in WORDS.bn;

/** /bn and /en are the landing page in one language each; everywhere else the visitor's own choice counts. */
export const langOfPath = (path: string): Lang | null => (/^\/(bn|en)\/?$/.exec(path)?.[1] as Lang | undefined) ?? null;

function readLang(): Lang {
  const named = typeof location === "undefined" ? null : langOfPath(location.pathname);
  if (named) return named;
  try {
    return localStorage.getItem(LANG_KEY) === "en" ? "en" : "bn";
  } catch {
    return "bn"; // storage blocked: Bangla first
  }
}

interface I18n {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: Key, vars?: Record<string, string>) => string;
}

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ children, initial }: { children: ReactNode; initial?: Lang }) {
  const [lang, setLangState] = useState<Lang>(initial ?? readLang);
  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* the choice just isn't remembered */
    }
  }, [lang]);
  const t = (key: Key, vars?: Record<string, string>) =>
    (WORDS[lang][key] ?? key).replace(/\{(\w+)\}/g, (_, name: string) => vars?.[name] ?? `{${name}}`);
  return <I18nContext.Provider value={{ lang, setLang: setLangState, t }}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const value = useContext(I18nContext);
  if (!value) throw new Error("useI18n needs an I18nProvider");
  return value;
}
