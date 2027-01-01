import { AlarmClock, CalendarClock, Check, Droplet, Eye, HeartPulse, IdCard, Siren, SkipForward, Stethoscope, TriangleAlert, Weight, Activity, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import type { AccessEntry, Appointment, Consent, DocumentView, EmergencyProfile, Reminder, ReminderLogAction, TimelineEvent, VitalType } from "../../api/types";
import { AddToCalendar } from "../../components/AddToCalendar";
import { TimeLeft } from "../../components/clock";
import { byChw, ErrorNote, Loading, markOf, ProvenanceBadge, RowLink, Section, StatusChip } from "../../components/ui";
import { flags } from "../../flags";
import { formatDate, formatDateTime, formatNumber, formatSlot, localDigits, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { useLoad, useSession } from "../../session";
import { isLive } from "./Appointments";
import { outcomeOf, partOf } from "./Consent";
import { Viewer } from "./ReadingCheck";
import { currentOf } from "./Timeline";
import { trendsOf } from "./Trends";

type Load<T> = { data?: T; loading: boolean; error?: unknown; reload: () => void };

/** Nothing here yet: why, and what the patient can do about it. */
export function Empty({ icon: Icon, children, to, action }: { icon: LucideIcon; children: ReactNode; to?: string; action?: Key }) {
  const { t } = useI18n();
  return (
    <div className="empty"><span className="disc"><Icon size={24} aria-hidden="true" /></span>
      <div><p>{children}</p>{to && action && <Link className="btn" to={to}>{t(action)}</Link>}</div></div>
  );
}

const bdDay = (at: string | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date(at));
const bdTime = (at: string | Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", hour: "2-digit", minute: "2-digit" }).format(new Date(at));

const VITALS: Array<[VitalType, LucideIcon]> = [["bp", HeartPulse], ["pulse", Activity], ["glucose", Droplet], ["weight", Weight]];

/** The newest reading of each kind the patient (or a health worker) recorded, and the one before it that was measured the same way.
 * Only the numbers: no range, colour or word says whether a value is good (FRD M13). */
export function HealthOverview({ events }: { events: Load<TimelineEvent[]> }) {
  const { t, lang } = useI18n();
  const trends = trendsOf(events.data ?? []);
  return (
    <Section id="overview" title={t("home.overview")}>
      <ErrorNote error={events.error} onRetry={events.reload} />
      {events.loading && <Loading lines={2} />}
      {events.data && (
        <ul className="metrics">
          {VITALS.map(([type, Icon]) => {
            const trend = trends.filter((g) => g.vital === type).sort((a, b) => b.points.at(-1)!.at - a.points.at(-1)!.at)[0];
            const last = trend?.points.at(-1);
            const line = trend?.points.filter((p) => p.values).slice(-8) ?? [];
            const nums = line.map((p) => p.values![0]);
            const [low, high] = [Math.min(...nums), Math.max(...nums)];
            const before = trend?.points.at(-2);
            return (
              <li key={type} className="card metric">
                <h3><Icon size={20} aria-hidden="true" />{t(`vitals.${type}`)}</h3>
                {last ? <>
                  <p className="metric-now"><strong><bdi>{last.text}</bdi></strong> <span lang="en">{trend.unit}</span></p>
                  <p className="muted">{formatDate(new Date(last.at).toISOString(), lang)}{trend.context && ` · ${t(`vitals.ctx.${trend.context}` as Key)}`}</p>
                  {line.length > 2 && (
                    <svg className="spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"><polyline points={nums.map((v, i) =>
                      `${(i / (nums.length - 1)) * 100},${high === low ? 14 : 25 - ((v - low) / (high - low)) * 22}`).join(" ")} /></svg>
                  )}
                  {before && <p className="muted">{t("home.before")} <bdi>{before.text}</bdi></p>}
                  <ProvenanceBadge value={markOf(last.event)} chw={byChw(last.event)} />
                </> : <p className="muted">{t("home.noReading")}</p>}
                <Link to={`/patient/vitals?type=${type}`} aria-label={`${t("home.addReading")}: ${t(`vitals.${type}`)}`}>{t("home.addReading")}</Link>
              </li>
            );
          })}
        </ul>
      )}
      {trends.some((g) => g.points.length > 1) && <p><Link to="/patient/trends">{t("tr.title")}</Link></p>}
    </Section>
  );
}

/** Medicines the patient switched reminders on for. The words are the prescription's own; the times are the patient's. A time that went
 * by without a tap is called "not noted", not "missed": the app cannot know. */
export function MedicinesToday() {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const list = useLoad(() => api.request<Reminder[]>("GET", "/reminders"), []);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const medicines = (list.data ?? []).filter((r) => r.kind === "medicine");
  const active = medicines.filter((r) => r.status === "active");
  const proposed = medicines.filter((r) => r.status === "proposed").length;
  const now = bdTime(new Date());

  const log = async (r: Reminder, action: ReminderLogAction) => {
    setBusy(r.id);
    setError(null);
    try {
      await api.request("POST", `/reminders/${r.id}/log`, { body: { action, at: new Date().toISOString() } });
      list.reload();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(null);
    }
  };
  return (
    <Section id="medicines" title={t("home.medicines")}>
      <ErrorNote error={error ?? list.error} onRetry={error ? undefined : list.reload} />
      {list.loading && !list.data && <Loading lines={2} />}
      {list.data && active.length === 0 && (
        <Empty icon={AlarmClock} to={proposed ? "/patient/reminders" : "/patient/capture"} action={proposed ? "home.med.review" : "nav.capture"}>
          {proposed ? t("home.med.proposed", { n: formatNumber(proposed, lang) }) : t("home.med.none")}</Empty>
      )}
      <ul className="stack-list">
        {active.map((r) => {
          const [name, ...how] = r.source_event_id ? r.as_written.split(" · ") : [r.as_written]; // the server joins the written parts this way (reminders/service.py)
          const today = r.log.filter((l) => l.action !== "snoozed" && bdDay(l.at) === bdDay(new Date()));
          const gone = r.times.filter((x) => x <= now).length - today.length;
          const next = r.times.find((x) => x > now);
          return (
            <li key={r.id} className="card">
              <h3><bdi>{name}</bdi></h3>
              {!r.source_event_id && <p className="muted">{t("rem.own.label")}</p>}
              {how.length > 0 && <p>{t("home.med.how")} <bdi>{how.join(" · ")}</bdi></p>}
              <p className="muted">{r.times.length === 0 ? <Link to="/patient/reminders">{t("home.med.setTime")}</Link>
                : t(next ? "home.med.next" : "home.med.tomorrow", { time: localDigits(next ?? r.times[0], lang) })}</p>
              {today.length > 0 && <p role="status">{today.map((l) => `${t(`rem.${l.action}` as Key)} ${localDigits(bdTime(l.at), lang)}`).join(" · ")}</p>}
              {gone > 0 && <p className="muted">{t("home.med.gone", { n: formatNumber(gone, lang) })}</p>}
              <div className="actions">
                <button type="button" className="btn-primary" disabled={busy === r.id} aria-label={`${t("rem.taken")}: ${name}`} onClick={() => log(r, "taken")}><Check size={18} aria-hidden="true" />{t("rem.taken")}</button>
                <button type="button" disabled={busy === r.id} aria-label={`${t("rem.skipped")}: ${name}`} onClick={() => log(r, "skipped")}><SkipForward size={18} aria-hidden="true" />{t("rem.skipped")}</button>
              </div>
            </li>
          );
        })}
      </ul>
      {active.length > 0 && <p><Link to="/patient/reminders">{proposed ? t("home.med.proposed", { n: formatNumber(proposed, lang) }) : t("home.med.all")}</Link></p>}
    </Section>
  );
}

/** The patient's appointments, then the dates a doctor wrote on a checked paper to come back on: those are not bookings, and it says so. */
export function UpcomingVisits({ events }: { events: Load<TimelineEvent[]> }) {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const booked = useLoad(() => api.request<Appointment[]>("GET", "/appointments"), []);
  const next = booked.data?.filter(isLive).reverse().slice(0, 3) ?? [];
  const all = currentOf(events.data ?? []);
  const dateOf = (e: TimelineEvent) => e.payload.follow_up_date ?? e.date;
  const coming = all.filter((e) => e.event_type === "follow_up" && e.verification_status === "document_verified" && dateOf(e) >= bdDay(new Date()))
    .sort((a, b) => dateOf(a).localeCompare(dateOf(b)));
  return (
    <Section id="visits" title={t("home.visits")}>
      {events.loading && <Loading lines={2} />}
      <ErrorNote error={booked.error} onRetry={booked.reload} />
      {next.length > 0 && <ul className="rows">{next.map((a) => (
        <li key={a.id}><RowLink to="/patient/appointments" icon={CalendarClock} title={formatSlot(a.starts_at, lang)}>
          <span className="muted">{a.doctor_name} · {t(`apt.status.${a.status}`)}</span></RowLink></li>))}</ul>}
      {events.data && coming.length === 0 && next.length === 0 && <Empty icon={CalendarClock} to="/patient/capture" action="nav.capture">{t("home.visits.none")}</Empty>}
      <ul className="stack-list">
        {coming.slice(0, 3).map((e) => {
          const paper = all.find((x) => x.event_type === "prescription" && x.source_document_id && x.source_document_id === e.source_document_id)?.payload;
          return (
            <li key={e.event_id} className="card">
              <h3>{formatDate(dateOf(e), lang)}</h3>
              <p>{paper?.prescriber_name ? <bdi>{paper.prescriber_name}</bdi> : t("home.visits.noDoctor")}{paper?.facility_name && <> · <bdi>{paper.facility_name}</bdi></>}</p>
              <p className="muted">{t("home.visits.note")}</p>
              {e.source_document_id && <p><Link to={`/patient/documents/${e.source_document_id}`}>{t("tl.openPrescription")}</Link></p>}
              <AddToCalendar date={dateOf(e)} />
            </li>
          );
        })}
      </ul>
      {coming.length > 0 && <p><Link to="/patient/visit-note">{t("vn.title")}</Link></p>}
    </Section>
  );
}

/** The newest papers. The photo itself loads only when asked for: each look decrypts it on the server and is audited. */
export function RecentPapers({ docs }: { docs: Load<DocumentView[]> }) {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const [open, setOpen] = useState<string | null>(null);
  const newest = [...(docs.data ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 4);
  return (
    <Section id="papers" title={t("home.papers")}>
      <ErrorNote error={docs.error} onRetry={docs.reload} />
      {docs.loading && !docs.data && <Loading lines={2} />}
      {docs.data && newest.length === 0 && <Empty icon={Eye} to="/patient/capture" action="nav.capture">{t("home.papers.none")}</Empty>}
      <ul className="stack-list papers">
        {newest.map((d) => {
          const name = `${t(`doc.${d.doc_type}`)}, ${formatDate(d.created_at, lang)}`;
          return (
            <li key={d.id} className="card">
              <div className="row"><h3><Link to={`/patient/documents/${d.id}`}>{t(`doc.${d.doc_type}`)}</Link></h3><StatusChip status={d.status} /></div>
              <p className="muted">{t("home.papers.added", { date: formatDate(d.created_at, lang) })}</p>
              <button type="button" aria-expanded={open === d.id} aria-label={`${t(open === d.id ? "home.papers.hide" : "home.papers.show")}: ${name}`}
                      onClick={() => setOpen(open === d.id ? null : d.id)}><Eye size={18} aria-hidden="true" />{t(open === d.id ? "home.papers.hide" : "home.papers.show")}</button>
              {open === d.id && <Viewer api={api} doc={d} focus={null} />}
            </li>
          );
        })}
      </ul>
      {newest.length > 0 && <p><Link to="/patient/records">{t("home.papers.all")}</Link></p>}
    </Section>
  );
}

/** The emergency card as the patient set it (M10, behind its flag). */
function CardState() {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const card = useLoad(() => api.request<EmergencyProfile>("GET", "/me/emergency-profile"), []);
  if (!card.data) return card.error ? <ErrorNote error={card.error} onRetry={card.reload} /> : <Loading />;
  const { available: a, contacts, enabled, fields } = card.data;
  const rows: Array<[EmergencyProfile["fields"][number], string]> = [["blood_group", a.blood_group ?? ""], ["conditions", a.conditions.join(", ")],
    ["emergency_contacts", contacts.map((c) => `${c.name} · ${localDigits(c.phone, lang)}`).join(", ")]];
  return (<>
    <dl className="facts">{rows.map(([f, text]) => (
      <div key={f}><dt>{t(`profile.f.${f}` as Key)}</dt><dd>{text ? <bdi>{text}</bdi> : t("home.em.unknown")}
        {" · "}<span className="muted">{t(enabled && fields.includes(f) ? "home.em.shown" : "home.em.hidden")}</span></dd></div>))}</dl>
    <p><Link className="btn" to="/patient/emergency-profile"><IdCard size={18} aria-hidden="true" />{t("home.em.choose")}</Link></p>
  </>);
}

/** What matters in an emergency, from checked papers only. */
export function EmergencyInfo({ events }: { events: Load<TimelineEvent[]> }) {
  const { t } = useI18n();
  const current = currentOf(events.data ?? []);
  const allergies = current.filter((e) => e.event_type === "allergy" && e.verification_status === "document_verified");
  const told = current.filter((e) => e.payload.history_kind === "allergy");
  return (
    <Section id="emergency-info" title={t("home.em")}>
      <div className="card">
        <h3><TriangleAlert size={20} aria-hidden="true" /> {t("profile.f.allergies")}</h3>
        {events.loading ? <Loading /> : events.error ? <ErrorNote error={events.error} onRetry={events.reload} />
          : allergies.length ? <p><strong><bdi>{allergies.map((e) => e.payload.allergy_text).filter(Boolean).join(", ")}</bdi></strong></p>
            : told.length === 0 && <p className="muted">{t("hs.noAllergy")}</p>}
        {told.length > 0 && <p>{t("own.toldAllergy")}: <strong><bdi>{told.map((e) => e.payload.history_text).join(", ")}</bdi></strong></p>}
        {flags.emergencyAccess ? <CardState /> : <p className="muted">{t("home.em.off")}</p>}
        <p><Link className="btn" to="/patient/emergency"><Siren size={18} aria-hidden="true" />{t("more.emergency")}</Link></p>
      </div>
    </Section>
  );
}

/** Who can see the record now (once each: a doctor who asked twice has two consents), and who looked last. */
export function Privacy({ consents }: { consents: Load<Consent[]> }) {
  const { t, lang } = useI18n();
  const { api, claims } = useSession();
  const history = useLoad(() => api.request<AccessEntry[]>("GET", "/me/access-history"), []);
  const viewers = [...new Map((consents.data ?? []).filter((c) => c.status === "active").map((c) => [c.grantee_id, c])).values()];
  const looked = (history.data ?? []).filter((h) => h.actor_id !== claims?.sub && h.actor_id !== claims?.guardian && partOf(h.action) && ["allow", "deny"].includes(outcomeOf(h))
    && !h.action.startsWith("safety.check.")).slice(0, 3);
  return (
    <Section id="who" title={t("consent.title")}>
      <ErrorNote error={consents.error} onRetry={consents.reload} />
      {consents.data && viewers.length === 0 && <p className="muted">{t("consent.nobody")}</p>}
      <ul className="rows">
        {viewers.map((c) => (
          <li key={c.grantee_id}><RowLink to="/patient/consent" icon={Stethoscope} title={c.grantee_name ?? t("history.someone")}>
            {c.expires_at && <span className="muted"><TimeLeft until={c.expires_at} /></span>}</RowLink></li>
        ))}
      </ul>
      {viewers.length > 0 && <p><Link to="/patient/consent">{t("home.who.stop")}</Link></p>}
      <h3>{t("history.title")}</h3>
      <ErrorNote error={history.error} onRetry={history.reload} />
      {history.data && looked.length === 0 && <p className="muted">{t("history.empty")}</p>}
      <ul className="plain">
        {looked.map((h, i) => <li key={i}><bdi>{h.actor_name ?? t("history.someone")}</bdi> · {t(partOf(h.action)!)} · {t(`history.${outcomeOf(h)}`)}
          <br /><span className="muted">{formatDateTime(h.at, lang)}</span></li>)}
      </ul>
      {looked.length > 0 && <p><Link to="/patient/consent?tab=past">{t("home.who.all")}</Link></p>}
    </Section>
  );
}
