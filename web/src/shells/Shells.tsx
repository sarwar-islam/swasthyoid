import type { LucideIcon } from "lucide-react";
import { Activity, BadgeCheck, CalendarClock, Camera, Database, FileSearch, Gavel, HeartPulse, Home, Inbox, KeyRound, LayoutGrid,
  LifeBuoy, ListChecks, LogOut, Phone, ScrollText, ShieldAlert, ShieldCheck, Siren, UserPlus, UserRound, Users } from "lucide-react";
import { Suspense, useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { CommandMenu, type Command } from "../components/CommandMenu";
import { BoatMark } from "../components/River";
import { Listen } from "../components/Voice";
import { CareBar } from "../pages/patient/Family";
import { OfflineKeeper } from "../pages/patient/Offline";
import { PHONE_PATH, PushKeeper } from "../pages/patient/PhoneReminders";
import { ConfirmDialog, Loading } from "../components/ui";
import { leaveReasons } from "../leave";
import { LanguageToggle, SkipLink, ThemeSelect, usePageTitle, useNarrow } from "../components/Controls";
import { flags } from "../flags";
import { useI18n } from "../i18n/i18n";
import { homeOf, useSession } from "../session";
import type { Key } from "../i18n/strings";

export interface NavItem {
  to: string;
  label: Key;
  icon: LucideIcon;
  phase: string; // the build phase that fills the page
  flag?: keyof typeof flags;
  roles?: string[]; // only these staff roles (the console holds two)
}

/** The items whose feature flag is on (checked at render time) and, when `role` is given, that this role may use. */
export const visible = (items: NavItem[], role?: string) =>
  items.filter((item) => (!item.flag || flags[item.flag]) && (!item.roles || (role !== undefined && item.roles.includes(role))));

const REVIEWER = ["clinical_reviewer"];
const ADMIN = ["admin"];

export const PATIENT_NAV: NavItem[] = [
  { to: "/patient", label: "nav.home", icon: Home, phase: "F1" },
  { to: "/patient/timeline", label: "nav.timeline", icon: Activity, phase: "F1" },
  { to: "/patient/capture", label: "nav.capture", icon: Camera, phase: "F1" },
  { to: "/patient/consent", label: "nav.consent", icon: ShieldCheck, phase: "F1" },
  { to: "/patient/more", label: "nav.more", icon: LayoutGrid, phase: "F2" },
];

export const STAFF_NAV: Record<"doctor" | "verifier" | "console", { title: Key; items: NavItem[] }> = {
  doctor: { title: "portal.doctor", items: [
    { to: "/doctor", label: "nav.patients", icon: Users, phase: "F3" },
    { to: "/doctor/appointments", label: "nav.appointments", icon: CalendarClock, phase: "F3" },
    { to: "/doctor/alerts", label: "nav.alerts", icon: ShieldAlert, phase: "F3" },
    { to: "/doctor/emergency", label: "nav.breakglass", icon: Siren, phase: "F3", flag: "emergencyAccess" },
    { to: "/doctor/credentials", label: "nav.credentials", icon: BadgeCheck, phase: "F3" },
    { to: "/doctor/account", label: "nav.account", icon: UserRound, phase: "F3" },
  ] },
  verifier: { title: "portal.verifier", items: [
    { to: "/verifier", label: "nav.capture", icon: Camera, phase: "F4" },
    { to: "/verifier/queue", label: "nav.queue", icon: ListChecks, phase: "F4" },
    { to: "/verifier/vitals", label: "vf.vitals", icon: HeartPulse, phase: "F4" },
    { to: "/verifier/triage", label: "vf.triage", icon: LifeBuoy, phase: "F4" },
    { to: "/verifier/account", label: "nav.account", icon: UserRound, phase: "F4" },
  ] },
  console: { title: "portal.console", items: [
    { to: "/console/rules", label: "nav.rules", icon: Gavel, phase: "F5", roles: REVIEWER },
    { to: "/console/reviews", label: "nav.reviews", icon: FileSearch, phase: "F5", flag: "emergencyAccess", roles: REVIEWER },
    { to: "/console/credentials", label: "nav.approvals", icon: KeyRound, phase: "F5", roles: ADMIN },
    { to: "/console/staff", label: "nav.staff", icon: UserPlus, phase: "F5", roles: ADMIN },
    { to: "/console/catalog", label: "nav.catalog", icon: Database, phase: "F5", roles: ADMIN },
    { to: "/console/audit", label: "nav.audit", icon: ScrollText, phase: "F5", roles: ADMIN },
    { to: "/console/metrics", label: "nav.metrics", icon: Inbox, phase: "F5", roles: ADMIN },
    { to: "/console/account", label: "nav.account", icon: UserRound, phase: "F5" },
  ] },
};

/** Sign out, asked first; it says what would be lost (a session with a patient, or a form not sent yet). */
export function SignOut() {
  const { t } = useI18n();
  const { signOut } = useSession();
  const { pathname } = useLocation();
  // UX-2: typing in a form on the page makes it unsaved until it is sent or the page changes
  const dirty = useRef(false);
  useEffect(() => {
    dirty.current = false;
    const onInput = (e: Event) => { if ((e.target as Element | null)?.closest?.("main form")) dirty.current = true; };
    const onSubmit = () => { dirty.current = false; };
    document.addEventListener("input", onInput, true);
    document.addEventListener("change", onInput, true);
    document.addEventListener("submit", onSubmit, true);
    return () => {
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("change", onInput, true);
      document.removeEventListener("submit", onSubmit, true);
    };
  }, [pathname]);
  const [ask, setAsk] = useState<{ assist: boolean; unsaved: boolean } | null>(null);
  return (<>
    <button type="button" onClick={() => setAsk({ assist: leaveReasons().includes("assist"), unsaved: dirty.current })}>
      <LogOut size={18} aria-hidden="true" />{t("common.signOut")}</button>
    <ConfirmDialog open={ask !== null} title={t("logout.confirm")} confirmLabel={t("logout.yes")} danger={Boolean(ask?.assist || ask?.unsaved)}
                   onCancel={() => setAsk(null)} onConfirm={() => { setAsk(null); signOut(); }}>
      {ask?.assist && <p className="error-note">{t("logout.assist")}</p>}
      {ask?.unsaved && <p className="error-note">{t("logout.unsaved")}</p>}
    </ConfirmDialog>
  </>);
}

/** The name, and the controls. The patient's has the 999 call on every page, and on a phone nothing else. */
function TopBar({ subtitle, commands, patient = false }: { subtitle?: Key; commands: Command[]; patient?: boolean }) {
  const { t } = useI18n();
  const { claims } = useSession();
  const narrow = useNarrow();
  return (
    <header className="topbar">
      <Link to={claims ? homeOf(claims.role) : "/"} className="brand"><BoatMark />{t("app.name")}{subtitle && <> <small>{t(subtitle)}</small></>}</Link>
      {!(patient && narrow) && (
        <div className="controls">{claims && <CommandMenu items={commands} />}<LanguageToggle /><ThemeSelect />{claims && <SignOut />}</div>
      )}
      {patient && <Emergency />}
      {patient && claims?.guardian && <CareBar key={claims.sub} />}
    </header>
  );
}

/** The 999 call. tel: works with no server at all: the emergency route never depends on the backend. */
export function Emergency() {
  const { t } = useI18n();
  return <a className="sos" href="tel:999"><Phone size={18} strokeWidth={2.4} aria-hidden="true" />{t("emergency.bar")}</a>;
}

// the patient's pages for the command menu: the bottom bar, then the More pages (all the patient's own)
const PATIENT_COMMANDS: Command[] = [
  ...PATIENT_NAV.map(({ to, label }) => ({ to, label })),
  { to: "/patient/appointments", label: "nav.appointments" }, { to: "/patient/ask", label: "ask.title" }, { to: "/patient/summary", label: "hs.title" }, { to: "/patient/records", label: "records.title" },
  { to: "/patient/profile", label: "me.title" }, { to: "/patient/account", label: "account.title" }, { to: "/patient/inbox", label: "nav.inbox" },
  { to: "/patient/vitals", label: "more.vitals" }, { to: "/patient/trends", label: "tr.title" }, { to: "/patient/check", label: "rc.title" }, { to: "/patient/vaccinations", label: "vac.title" }, { to: "/patient/symptoms", label: "sym.title" }, { to: "/patient/own-history", label: "own.title" }, { to: "/patient/visit-note", label: "vn.title" }, { to: "/patient/medicines", label: "med.title" }, { to: "/patient/lab-tests", label: "lt.title" }, { to: "/patient/reminders", label: "more.reminders" }, { to: PHONE_PATH, label: "ph.title" }, { to: "/patient/medicine-log", label: "ml.title" },
  { to: "/patient/family", label: "fam.title" }, { to: "/patient/caregiving", label: "more.care" }, { to: "/patient/help", label: "more.help" },
  { to: "/patient/emergency", label: "more.emergency" },
];

/** The tab's title is the menu's own word for the page (or for the page it belongs to). */
function useMenuTitle(pages: Command[]) {
  const { t } = useI18n();
  const { pathname } = useLocation();
  const here = pages.filter(({ to }) => pathname === to || pathname.startsWith(`${to}/`)).sort((a, b) => b.to.length - a.to.length)[0];
  usePageTitle(here && t(here.label));
}

/** Pages about the person who signs in, not about a record: closed while somebody else's is open. The server refuses them too. */
export const OWN_PAGES = ["/patient/caregiving", PHONE_PATH];
function OwnOnly() {
  const { t } = useI18n();
  return <p className="notice">{t("fam.ownOnly")}</p>;
}

/** Patient app: mobile-first, the 999 call on every screen, a bottom bar of five (a side menu on wide screens). */
export function PatientShell() {
  const { t } = useI18n();
  useMenuTitle(PATIENT_COMMANDS);
  const { claims } = useSession();
  const { pathname } = useLocation();
  return (
    <div className="shell" data-portal="patient">
      <SkipLink />
      <TopBar commands={claims?.guardian ? PATIENT_COMMANDS.filter(({ to }) => !OWN_PAGES.includes(to)) : PATIENT_COMMANDS} patient />
      <main id="main" className="content" tabIndex={-1}>{/* the offline copy and this phone's reminders are the signed-in person's own; a page of one record never lives on into another's */}
        {!claims?.guardian && <><OfflineKeeper /><PushKeeper /></>}<Listen />
        {claims?.guardian && OWN_PAGES.includes(pathname) ? <OwnOnly /> : <Outlet key={claims?.sub} />}</main>
      <nav className="bottom-nav" aria-label={t("a11y.mainNav")}>
        <ul>
          {PATIENT_NAV.map(({ to, label, icon: Icon }) => (
            <li key={to}><NavLink to={to} end><Icon size={24} aria-hidden="true" />{t(label)}</NavLink></li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

/** Doctor, verifier and console: a side menu on wide screens, a scrolling row on narrow ones. */
export function StaffShell({ portal }: { portal: keyof typeof STAFF_NAV }) {
  const { t } = useI18n();
  const { claims } = useSession();
  const { title } = STAFF_NAV[portal];
  const items = visible(STAFF_NAV[portal].items, claims?.role);
  useMenuTitle(items);
  return (
    <div className="shell" data-portal="staff">
      <SkipLink />
      <div className="side">
        <TopBar subtitle={title} commands={items.map(({ to, label }) => ({ to, label }))} />
        <nav className="side-nav" aria-label={t("a11y.mainNav")}>
          <ul>
            {items.map(({ to, label, icon: Icon }) => (
              <li key={to}><NavLink to={to} end><Icon size={20} aria-hidden="true" />{t(label)}</NavLink></li>
            ))}
          </ul>
        </nav>
      </div>
      <main id="main" className="content" tabIndex={-1}><Suspense fallback={<Loading lines={3} />}><Outlet /></Suspense></main>
    </div>
  );
}
