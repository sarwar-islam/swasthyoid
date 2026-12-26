import { AlarmClock, ClipboardList, FlaskConical, HeartPulse, IdCard, LifeBuoy, ListChecks, MessageSquareText, NotebookPen, Pill, Siren, Syringe, UserRoundPen } from "lucide-react";
import { useI18n } from "../../i18n/i18n";
import { TileList, type Tile } from "./More";

const TILES: Tile[] = [
  { to: "/patient/help", title: "more.help", desc: "more.help.desc", icon: LifeBuoy },
  { to: "/patient/vitals", title: "more.vitals", desc: "more.vitals.desc", icon: HeartPulse },
  { to: "/patient/medicines", title: "med.title", desc: "med.desc", icon: Pill },
  { to: "/patient/lab-tests", title: "lt.title", desc: "lt.desc", icon: FlaskConical },
  { to: "/patient/reminders", title: "more.reminders", desc: "more.reminders.desc", icon: AlarmClock },
  { to: "/patient/medicine-log", title: "ml.title", desc: "ml.desc", icon: ListChecks },
  { to: "/patient/symptoms", title: "sym.title", desc: "sym.desc", icon: NotebookPen },
  { to: "/patient/own-history", title: "own.title", desc: "own.desc", icon: UserRoundPen },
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
      <TileList tiles={TILES} />
      <section className="card section" aria-labelledby="clinic-title">
        <h2 id="clinic-title">{t("pc.clinic.title")}</h2>
        <p>{t("pc.clinic")}</p>
      </section>
    </>
  );
}
