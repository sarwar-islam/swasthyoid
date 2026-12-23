import { AlarmClock, ClipboardList, HeartPulse, IdCard, LifeBuoy, MessageSquareText, Pill, Siren, Syringe, type LucideIcon } from "lucide-react";
import { Link } from "react-router";
import { flags } from "../../flags";
import { useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";

const TILES: Array<{ to: string; title: Key; desc: Key; icon: LucideIcon; flag?: keyof typeof flags }> = [
  { to: "/patient/help", title: "more.help", desc: "more.help.desc", icon: LifeBuoy },
  { to: "/patient/vitals", title: "more.vitals", desc: "more.vitals.desc", icon: HeartPulse },
  { to: "/patient/medicines", title: "med.title", desc: "med.desc", icon: Pill },
  { to: "/patient/reminders", title: "more.reminders", desc: "more.reminders.desc", icon: AlarmClock },
  { to: "/patient/vaccinations", title: "vac.title", desc: "vac.desc", icon: Syringe },
  { to: "/patient/visit-note", title: "vn.title", desc: "vn.desc", icon: MessageSquareText },
  { to: "/patient/summary", title: "hs.title", desc: "hs.desc", icon: ClipboardList },
  { to: "/patient/emergency", title: "more.emergency", desc: "more.emergency.desc", icon: Siren },
  { to: "/patient/emergency-profile", title: "more.profile", desc: "more.profile.desc", icon: IdCard, flag: "emergencyAccess" },
];

/** Primary health care: the patient's everyday care tools in one place, and what a health worker at a community clinic can
 * do with the patient's code. Only links to pages that already exist; no clinical content of its own. */
export function PrimaryCare() {
  const { t } = useI18n();
  return (
    <>
      <h1>{t("pc.title")}</h1>
      <p className="notice">{t("pc.intro")}</p>
      <ul className="tiles">
        {TILES.filter((tile) => !tile.flag || flags[tile.flag]).map(({ to, title, desc, icon: Icon }) => (
          <li key={to}>
            <Link to={to} className="card"><Icon size={28} aria-hidden="true" /><span><strong>{t(title)}</strong><br /><span className="muted">{t(desc)}</span></span></Link>
          </li>
        ))}
      </ul>
      <section className="card section" aria-labelledby="clinic-title">
        <h2 id="clinic-title">{t("pc.clinic.title")}</h2>
        <p>{t("pc.clinic")}</p>
      </section>
    </>
  );
}
