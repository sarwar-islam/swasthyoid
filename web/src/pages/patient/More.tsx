import { AlarmClock, Bell, BriefcaseMedical, CalendarClock, ChartLine, ClipboardCheck, ClipboardList, FileSearch, FileText, FlaskConical, HeartHandshake, HeartPulse, IdCard, KeyRound, LifeBuoy, ListChecks, MessageSquareText, NotebookPen, Pill, Siren, Stethoscope, Syringe, UserRound, UserRoundPen, Users, type LucideIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { FirstAidCard } from "../../api/types";
import { LanguageToggle, ThemeSelect, useNarrow } from "../../components/Controls";
import { Sessions } from "../../components/Sessions";
import { ErrorNote, RowLink, Section } from "../../components/ui";
import { flags } from "../../flags";
import { useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { saveFile } from "../../save";
import { useLoad, useSession } from "../../session";
import { OWN_PAGES, SignOut } from "../../shells/Shells";
import { Problem } from "./Account";
import { OfflineSetup } from "./Offline";

export interface Tile { to: string; title: Key; desc: Key; icon: LucideIcon; flag?: keyof typeof flags }

const GROUPS: Array<{ id: string; title: Key; tiles: Tile[] }> = [
  { id: "care", title: "home.care", tiles: [
    { to: "/patient/care", title: "pc.title", desc: "pc.desc", icon: Stethoscope },
    { to: "/patient/appointments", title: "nav.appointments", desc: "apt.desc", icon: CalendarClock },
    { to: "/patient/help", title: "more.help", desc: "more.help.desc", icon: LifeBuoy },
    { to: "/patient/vitals", title: "more.vitals", desc: "more.vitals.desc", icon: HeartPulse },
    { to: "/patient/reminders", title: "more.reminders", desc: "more.reminders.desc", icon: AlarmClock },
    { to: "/patient/medicine-log", title: "ml.title", desc: "ml.desc", icon: ListChecks },
    { to: "/patient/symptoms", title: "sym.title", desc: "sym.desc", icon: NotebookPen },
    { to: "/patient/medicines", title: "med.title", desc: "med.desc", icon: Pill },
    { to: "/patient/lab-tests", title: "lt.title", desc: "lt.desc", icon: FlaskConical },
    { to: "/patient/first-aid", title: "more.firstAid", desc: "more.firstAid.desc", icon: BriefcaseMedical },
    { to: "/patient/emergency", title: "more.emergency", desc: "more.emergency.desc", icon: Siren },
    { to: "/patient/emergency-profile", title: "more.profile", desc: "more.profile.desc", icon: IdCard, flag: "emergencyAccess" },
  ] },
  { id: "record", title: "more.record", tiles: [
    { to: "/patient/ask", title: "ask.title", desc: "ask.desc", icon: FileSearch },
    { to: "/patient/records", title: "records.title", desc: "records.desc", icon: FileText },
    { to: "/patient/summary", title: "hs.title", desc: "hs.desc", icon: ClipboardList },
    { to: "/patient/trends", title: "tr.title", desc: "tr.desc", icon: ChartLine },
    { to: "/patient/own-history", title: "own.title", desc: "own.desc", icon: UserRoundPen },
    { to: "/patient/vaccinations", title: "vac.title", desc: "vac.desc", icon: Syringe },
    { to: "/patient/visit-note", title: "vn.title", desc: "vn.desc", icon: MessageSquareText },
    { to: "/patient/check", title: "rc.title", desc: "rc.desc", icon: ClipboardCheck },
  ] },
  { id: "me", title: "more.me", tiles: [
    { to: "/patient/inbox", title: "nav.inbox", desc: "more.inbox.desc", icon: Bell },
    { to: "/patient/profile", title: "me.title", desc: "me.desc", icon: UserRound },
    { to: "/patient/family", title: "fam.title", desc: "fam.desc", icon: Users },
    { to: "/patient/caregiving", title: "more.care", desc: "more.care.desc", icon: HeartHandshake },
    { to: "/patient/account", title: "account.title", desc: "account.desc", icon: KeyRound },
  ] },
];

export function TileList({ tiles }: { tiles: Tile[] }) {
  const { t } = useI18n();
  return (
    <ul className="rows">
      {tiles.filter((tile) => !tile.flag || flags[tile.flag]).map(({ to, title, desc, icon }) => (
        <li key={to}><RowLink to={to} icon={icon} title={t(title)}><span className="muted">{t(desc)}</span></RowLink></li>
      ))}
    </ul>
  );
}

/** Both files and every original photo as one ZIP. The server asks for the password again and sends the file itself, never a link. */
function PhotosExport() {
  const { t } = useI18n();
  const { api } = useSession();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [state, setState] = useState<"" | "busy" | "done">("");
  const [error, setError] = useState<unknown>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (state === "busy") return;
    setState("busy");
    setError(null);
    try {
      const file = await api.request<Blob>("POST", "/me/export/zip", { body: { current_password: password }, binary: true });
      saveFile("swasthyoid-export.zip", "application/zip", file);
      setState("done");
      setOpen(false);
    } catch (err) {
      setError(err);
      setState("");
    }
    setPassword("");
  };
  return (
    <>
      <p className="muted">{t("more.zip.desc")}</p>
      {!open ? <button type="button" onClick={() => { setOpen(true); setState(""); }}>{t("more.zip")}</button> : (
        <form onSubmit={submit}>
          <div className="field">
            <label htmlFor="zip-password">{t("account.current")}</label>
            <input id="zip-password" type="password" autoComplete="current-password" required maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <Problem error={error} />
          <div className="actions">
            <button type="submit" className="btn-primary" disabled={state === "busy"}>{t(state === "busy" ? "more.zip.busy" : "more.zip.go")}</button>
            <button type="button" onClick={() => { setOpen(false); setPassword(""); setError(null); }}>{t("req.cancel")}</button>
          </div>
        </form>
      )}
      <div role="status">{state === "done" && <p className="ok-note">{t("more.export.done")}</p>}</div>
    </>
  );
}

/** Every page of the patient's app that is not in the bottom bar, in three groups; on a phone also the language, the colours
 * and sign-out, which the top bar has on wide screens. */
export function More() {
  const { t } = useI18n();
  const { api, claims } = useSession();
  const narrow = useNarrow();
  const cards = useLoad(() => api.request<FirstAidCard[]>("GET", "/first-aid"), []); // no way there until a clinician has approved one
  const [exported, setExported] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // W2: the server builds the file; the browser saves it (nothing of it is kept in browser storage)
  const download = async (path: string, file: string) => {
    setError(null);
    setExported(false);
    try {
      saveFile(file, "application/json", JSON.stringify(await api.request<unknown>("GET", path), null, 2));
      setExported(true);
    } catch (e) {
      setError(e);
    }
  };
  return (
    <>
      <h1>{t("more.title")}</h1>
      {narrow && <div className="quick"><LanguageToggle /><ThemeSelect /><SignOut /></div>}
      {GROUPS.map(({ id, title, tiles }) => <Section key={id} id={`more-${id}`} title={t(title)}><TileList tiles={tiles.filter(({ to }) => (to !== "/patient/first-aid" || cards.data?.length) && !(claims?.guardian && OWN_PAGES.includes(to)))} /></Section>)}
      <section className="card section" aria-labelledby="account-title">
        <h2 id="account-title">{t("more.account")}</h2>
        <p className="muted">{t("more.export.desc")}</p>
        <button type="button" onClick={() => download("/me/export", "swasthyoid-export.json")}>{t("more.export")}</button>
        <p className="muted">{t("more.fhir.desc")}</p>
        <button type="button" onClick={() => download("/me/export/fhir", "swasthyoid-fhir.json")}>{t("more.fhir")}</button>
        {exported && <p className="ok-note" role="status">{t("more.export.done")}</p>}
        <ErrorNote error={error} />
        <PhotosExport />
      </section>
      {!claims?.guardian && <><OfflineSetup /><Sessions /></>}
    </>
  );
}
