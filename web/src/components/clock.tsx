import { useEffect, useState } from "react";
import { formatDate, localDigits, useI18n } from "../i18n/i18n";

/** Seconds left until `iso` (0 once passed), ticking every second. */
export function useSecondsLeft(iso: string | null): number {
  // worked out on every render, so a consent that arrives later (after a reload) never shows a stale 0 ("ended") first
  const [, tick] = useState(0);
  useEffect(() => {
    if (!iso) return;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [iso]);
  return iso ? Math.max(0, Math.floor((Date.parse(iso) - Date.now()) / 1000)) : 0;
}

export function clock(seconds: number, lang: "bn" | "en"): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return localDigits(`${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`, lang);
}

/** The time left on a permission: a running clock in its last two days, its last date before that. */
export function TimeLeft({ until }: { until: string }) {
  const { t, lang } = useI18n();
  const left = useSecondsLeft(until);
  return left > 48 * 3600 ? <>{t("consent.expires", { date: formatDate(until, lang) })}</>
    : <><span>{t("consent.left")}</span> <b>{clock(left, lang)}</b></>;
}
