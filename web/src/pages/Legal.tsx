import { Info } from "lucide-react";
import { useEffect } from "react";
import { Link } from "react-router";
import { LanguageToggle, ThemeSelect } from "../components/Controls";
import { BoatMark } from "../components/River";
import { LEGAL, type LegalDoc } from "../content/legal";
import { useI18n } from "../i18n/i18n";
import { POLICY_VERSION } from "../policy";
import { SkipLink } from "../shells/Shells";

/** /privacy and /terms: open to everyone, marked as a draft until a lawyer has read them. */
export function Legal({ doc }: { doc: LegalDoc }) {
  const { t, lang } = useI18n();
  const other = doc === "privacy" ? "terms" : "privacy";
  const title = t(`legal.${doc}`);
  useEffect(() => {
    document.title = `${title} · SwasthyoID`;
    return () => { document.title = "SwasthyoID"; };
  }, [title]);
  return (
    <div className="shell" data-portal="patient">
      <SkipLink />
      <header className="topbar">
        <Link className="brand" to="/"><BoatMark />{t("app.name")}</Link>
        <div className="controls"><LanguageToggle /><ThemeSelect /></div>
      </header>
      <main id="main" className="content legal" tabIndex={-1}>
        <h1>{title}</h1>
        <p className="notice" role="note"><Info size={18} aria-hidden="true" /> <strong>{t("legal.draft")}</strong> <span className="muted">{t("legal.version", { version: POLICY_VERSION })}</span></p>
        {LEGAL[doc][lang].map((s) => (
          <section key={s.id} aria-labelledby={`legal-${s.id}`}>
            <h2 id={`legal-${s.id}`}>{s.title}</h2>
            {s.body.map((part, i) => typeof part === "string" ? <p key={i}>{part}</p> : <ul key={i}>{part.map((line) => <li key={line}>{line}</li>)}</ul>)}
          </section>
        ))}
        <p><Link to={`/${other}`}>{t(`legal.${other}`)}</Link></p>
      </main>
    </div>
  );
}
