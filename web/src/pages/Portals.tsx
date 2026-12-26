import { Link } from "react-router";
import { LanguageToggle, ThemeSelect } from "../components/Controls";
import { BoatMark } from "../components/River";
import { useI18n } from "../i18n/i18n";
import type { Key } from "../i18n/strings";

const PORTALS: Array<{ to: string; title: Key; desc: Key }> = [
  { to: "/patient", title: "portal.patient", desc: "portal.patient.desc" },
  { to: "/doctor", title: "portal.doctor", desc: "portal.doctor.desc" },
  { to: "/verifier", title: "portal.verifier", desc: "portal.verifier.desc" },
  { to: "/console", title: "portal.console", desc: "portal.console.desc" },
];

/** Development page at /portals: one card per portal (the landing page at / is for visitors, W1). */
export function PortalChooser() {
  const { t } = useI18n();
  return (
    <div className="shell" data-portal="patient">
      <header className="topbar">
        <span className="brand"><BoatMark />{t("app.name")}</span>
        <div className="controls"><LanguageToggle /><ThemeSelect /></div>
      </header>
      <main id="main" className="content">
        <h1>{t("portal.choose")}</h1>
        <p>{t("portal.devNote")} {t("app.synthetic")}</p>
        <ul className="portal-grid" style={{ listStyle: "none", padding: 0 }}>
          {PORTALS.map((p) => (
            <li key={p.to}><Link to={p.to} className="card"><strong>{t(p.title)}</strong><span>{t(p.desc)}</span></Link></li>
          ))}
        </ul>
      </main>
    </div>
  );
}
