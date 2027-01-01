import { Accessibility as AccessibilityIcon, Languages } from "lucide-react";
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { langOfPath, useI18n } from "../i18n/i18n";
import { TEXT_SIZES, useTheme, type Theme } from "../theme";

const narrow = () => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(max-width: 1023px)") : null);

/** Whether the patient's app shows its phone layout (the bottom bar). There the top bar holds only the name and 999, and these
 * controls live on the More page. */
export const useNarrow = () => useSyncExternalStore((changed) => {
  const query = narrow();
  query?.addEventListener("change", changed);
  return () => query?.removeEventListener("change", changed);
}, () => narrow()?.matches ?? false, () => false);

function LanguageToggle() {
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

function ThemeSelect() {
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

/** Bigger words and stronger colours, for whoever needs them: on every page, changed at once, and remembered on this device. */
function Accessibility() {
  const { text, setText, contrast, setContrast } = useTheme();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const id = useId();
  return (<>
    <button type="button" className="icon-btn" aria-haspopup="dialog" aria-label={t("a11y.settings")} onClick={() => setOpen(true)}>
      <AccessibilityIcon size={22} aria-hidden="true" /><span className="a11y-word">{t("a11y.settings")}</span></button>
    {/* the browser's own dialog: it keeps the focus inside, closes on Escape and gives the focus back. At the root, so that no bar's colours reach it */}
    {open && createPortal(<dialog ref={(d) => { if (d && !d.open) { d.showModal(); d.querySelector<HTMLInputElement>(":checked")?.focus(); } }} className="dialog card reading" aria-labelledby={`${id}-title`}
                                  onClose={() => setOpen(false)} onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
      <div>
        <p id={`${id}-title`} className="dialog-title">{t("a11y.settings")}</p>
        <fieldset className="segmented">
          <legend>{t("a11y.text")}</legend>
          {TEXT_SIZES.map((size) => (
            <label key={size}><input type="radio" name={`${id}-text`} value={size} checked={text === size} onChange={() => setText(size)} />{t(`a11y.text.${size}`)}</label>))}
        </fieldset>
        <label className="switch"><input type="checkbox" role="switch" checked={contrast} onChange={(e) => setContrast(e.target.checked)} />{t("a11y.contrast")}</label>
        <p className="muted">{t("a11y.kept")}</p>
        <div className="actions"><button type="button" className="btn-primary" onClick={(e) => e.currentTarget.closest("dialog")!.close()}>{t("a11y.done")}</button></div>
      </div>
    </dialog>, document.body)}
  </>);
}

/** How the site looks and speaks: the same three on every page. */
export const DisplayControls = () => <><LanguageToggle /><ThemeSelect /><Accessibility /></>;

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
