import { Languages } from "lucide-react";
import { useEffect, useSyncExternalStore } from "react";
import { langOfPath, useI18n } from "../i18n/i18n";
import { useTheme, type Theme } from "../theme";

const narrow = () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(max-width: 1023px)") : null);

/** Whether the patient's app shows its phone layout (the bottom bar). There the top bar holds only the name and 999, and these
 * controls live on the More page. */
export const useNarrow = () => useSyncExternalStore((changed) => {
  const query = narrow();
  query?.addEventListener("change", changed);
  return () => query?.removeEventListener("change", changed);
}, () => narrow()?.matches ?? false, () => false);

export function LanguageToggle() {
  const { lang, setLang, t } = useI18n();
  const other = lang === "bn" ? "en" : "bn";
  const change = () => {
    setLang(other);
    if (langOfPath(location.pathname)) history.replaceState(history.state, "", `/${other}`); // /bn and /en are one language each; no router here: the error page has none
  };
  return (
    <button type="button" onClick={change} aria-label={t("lang.switchLabel")}
            lang={other}>
      <Languages size={18} aria-hidden="true" />
      {t("lang.switch")}
    </button>
  );
}

export function ThemeSelect() {
  const { theme, setTheme } = useTheme();
  const { t } = useI18n();
  return (
    <label>
      <span className="sr-only">{t("theme.label")}</span>
      <select value={theme} onChange={(e) => setTheme(e.target.value as Theme)} className="btn">
        <option value="system">{t("theme.system")}</option>
        <option value="light">{t("theme.light")}</option>
        <option value="dark">{t("theme.dark")}</option>
      </select>
    </label>
  );
}

export function SkipLink() {
  const { t } = useI18n();
  return <a className="skip-link" href="#main">{t("a11y.skip")}</a>;
}

/** The browser tab's words while this page is open. Never a person's name or anything from a record: titles stay in the history. */
export function usePageTitle(title: string | undefined) {
  useEffect(() => {
    if (!title) return;
    document.title = `${title} · SwasthyoID`;
    return () => { document.title = "SwasthyoID"; };
  }, [title]);
}
