import { AlarmClock, ArrowRight, Bell, ChevronRight, ClipboardCheck, Clock, FileSearch, History, HeartPulse, MessageCircleQuestionMark, ShieldQuestion, Stethoscope, UserRoundCheck, type LucideIcon } from "lucide-react";
import { Link } from "react-router";
import type { Consent, DocumentView, Me, PatientNotification, TimelineEvent } from "../../api/types";
import { PaperThumb, PhonePaper, Scene } from "../../components/River";
import { byChw, CopyButton, ErrorNote, Loading, markOf, ProvenanceBadge, RowLink, Section } from "../../components/ui";
import { formatDate, formatEventDate, formatNumber, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { useLoad, useSession } from "../../session";
import { DeletionNotice } from "./Deletion";
import { Empty, EmergencyInfo, HealthOverview, MedicinesToday, Privacy, RecentPapers, UpcomingVisits } from "./HomeSections";
import { byDate, currentOf, LOOK, papersOf, titleOf } from "./Timeline";

const CARE: Array<{ to: string; label: Key; icon: LucideIcon }> = [
  { to: "/patient/vitals", label: "home.care.vitals", icon: HeartPulse },
  { to: "/patient/reminders", label: "more.reminders", icon: AlarmClock },
  { to: "/patient/help", label: "more.help", icon: MessageCircleQuestionMark },
  { to: "/patient/ask", label: "ask.title", icon: FileSearch },
  { to: "/patient/consent", label: "home.quick.share", icon: UserRoundCheck },
  { to: "/patient/care", label: "pc.title", icon: Stethoscope },
];

/** The patient's home, most needed first: who I am, what to do, the numbers, today, the papers, the story, emergencies, who can look. */
export function Home() {
  const { t, lang } = useI18n();
  const { api, claims } = useSession();
  const me = useLoad(() => api.request<Me>("GET", "/me"), []);
  const docs = useLoad(() => api.request<DocumentView[]>("GET", `/patients/${claims?.sub}/documents`), [claims?.sub]);
  const consents = useLoad(() => api.request<Consent[]>("GET", "/consents"), []);
  const notes = useLoad(() => api.request<PatientNotification[]>("GET", "/notifications"), []);
  const events = useLoad(() => api.request<TimelineEvent[]>("GET", `/patients/${claims?.sub}/timeline`), [claims?.sub]);

  const toVerify = docs.data?.filter((d) => d.status === "needs_review") ?? [];
  const waiting = consents.data?.filter((c) => c.status === "pending").length ?? 0;
  const unread = notes.data?.filter((n) => !n.read_at).length ?? 0;
  const recent = papersOf(currentOf(events.data ?? [])).sort((a, b) => byDate(b, a)).slice(0, 4);
  const paper = toVerify[0]; // the paper that waits longest for the patient's eyes comes first

  return (
    <>
      {me.data?.deletion_due_at && <DeletionNotice due={me.data.deletion_due_at} onCancelled={me.reload} />}
      <div className="scene">
        <h1>{me.data ? t("home.welcome", { name: me.data.name }) : t("nav.home")}</h1>
        <section aria-labelledby="hid">
          {me.loading ? <Loading /> : <>
            <div className="id-line">
              <div>
                <h2 id="hid" className="id-label">{t("home.healthId")}</h2>
                {/* the ID is shown in ASCII digits: it is typed on a doctor's keyboard */}
                {me.data ? <span className="health-id" lang="en">{me.data.health_id}</span> : <p>{t("home.healthIdMissing")}</p>}
              </div>
              {me.data && <CopyButton value={me.data.health_id} label="home.copy" />}
            </div>
            {me.data && <p>{t("home.healthIdNote")}</p>}
          </>}
        </section>
        <Scene />
      </div>

      <div className="over-river">
        {paper && (
          <section className="card sheet" aria-labelledby="paper">
            <div className="focus-paper">
              <PaperThumb />
              <div>
                <span className="badge badge-waiting"><Clock size={18} aria-hidden="true" />{t("status.needs_review")}</span>
                <h2 id="paper">{t(`doc.${paper.doc_type}`)}</h2>
                <p className="muted">{formatDate(paper.created_at, lang)}</p>
              </div>
            </div>
            <Link className="btn btn-primary btn-lg wide-btn" to={`/patient/documents/${paper.id}`}>{t("home.compare")}<ArrowRight size={22} aria-hidden="true" /></Link>
          </section>
        )}
        <Link className="add-paper" to="/patient/capture"><PhonePaper /><span><strong>{t("home.capture")}</strong>{t("home.captureHint")}</span>
          <ChevronRight size={22} aria-hidden="true" /></Link>
      </div>

      <Section id="care" title={t("home.care")}>
        <ul className="trio">
          {CARE.map(({ to, label, icon: Icon }) => <li key={to}><Link to={to}><i><Icon size={28} aria-hidden="true" /></i>{t(label)}</Link></li>)}
        </ul>
      </Section>

      <Section id="todo" title={t("home.todo")}>
        <ErrorNote error={docs.error ?? consents.error ?? notes.error} />
        <ul className="rows">
          {unread > 0 && <li><RowLink to="/patient/inbox" icon={Bell} title={t("home.inbox", { n: formatNumber(unread, lang) })} /></li>}
          {toVerify.length > 0 && <li><RowLink to="/patient/capture" icon={ClipboardCheck} title={t("home.toVerify", { n: formatNumber(toVerify.length, lang) })} /></li>}
          {waiting > 0 && <li><RowLink to="/patient/consent?tab=requests" icon={ShieldQuestion} title={t("home.toConsent", { n: formatNumber(waiting, lang) })} /></li>}
        </ul>
        {!docs.loading && !consents.loading && !notes.loading && !docs.error && !consents.error && !notes.error
          && toVerify.length === 0 && waiting === 0 && unread === 0 && <p className="muted">{t("home.nothing")}</p>}
      </Section>

      <HealthOverview events={events} />
      <div className="two-col"><UpcomingVisits events={events} /><MedicinesToday /></div>
      <RecentPapers docs={docs} />

      <Section id="recent" title={t("home.recent")}>
        <ErrorNote error={events.error} onRetry={events.reload} />
        {events.loading && <Loading />}
        {events.data && recent.length === 0 && <Empty icon={History} to="/patient/capture" action="nav.capture">{t("tl.empty")}</Empty>}
        <ul className="rows">
          {recent.map((e) => (
            <li key={e.event_id}>
              <RowLink to={`/patient/timeline#event-${e.event_id}`} icon={LOOK[e.event_type]} title={e.paper ? t(e.paper) : <bdi>{titleOf(e) ?? t(`tl.${e.event_type}` as Key)}</bdi>}>
                <span className="muted">{e.parts ? <bdi>{e.parts.map(titleOf).filter(Boolean).join(", ")}</bdi> : t(`tl.${e.event_type}` as Key)} · {formatEventDate(e, lang)}</span><br /><ProvenanceBadge value={markOf(e)} chw={byChw(e)} />
              </RowLink>
            </li>
          ))}
        </ul>
        {recent.length > 0 && <p><Link to="/patient/timeline">{t("home.timeline.all")}</Link></p>}
      </Section>

      <div className="two-col"><EmergencyInfo events={events} /><Privacy consents={consents} /></div>
    </>
  );
}
