import { AlertOctagon, Clock, FlaskConical, Pill, Search as SearchIcon, ShieldCheck, Stethoscope, TriangleAlert, UserRound,
  type LucideIcon } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, NavLink, Outlet, useOutletContext, useParams } from "react-router";
import { ApiError, type Client } from "../../api/client";
import type { Cited, DoctorConsent, DocumentView, EventType, HistoryKind, SafetyAlert, SafetyCheck, SearchHit, Summary as SummaryData, VitalThresholds } from "../../api/types";
import { ReportedAllergies } from "../../components/ReportedAllergies";
import { FlowWater } from "../../components/River";
import { ErrorNote, Loading, markOf, ProvenanceBadge, Reviewed, Section } from "../../components/ui";
import { formatDate, formatDateTime, formatEventDate, formatNumber, toAsciiDigits, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { TimelineView } from "../patient/Timeline";
import { TrendsView } from "../patient/Trends";
import { useLoad, useSession } from "../../session";
import { clock, useConsentLeft, useOpenPatients } from "./doctor";

interface Ctx {
  consent: DoctorConsent;
  base: string;
  alerts: Alerts;
}
/** A patient's safety alerts, loaded once for the whole record; null when the consent does not cover them. */
export function useAlerts(consent: DoctorConsent | undefined) {
  const { api } = useSession();
  const covered = consent?.status === "active" && allows(consent, "safety");
  return useLoad(() => (covered ? api.request<SafetyAlert[]>("GET", `/patients/${consent.patient_id}/safety-alerts`) : Promise.resolve(null)), [consent?.id, covered]);
}
type Alerts = ReturnType<typeof useAlerts>;
const SEVERITY: SafetyAlert["severity"][] = ["contraindicated", "major", "moderate", "minor"];
/** The alerts nobody has answered yet, the most severe first. */
const openOf = (alerts: Alerts) => (alerts.data ?? []).filter((a) => a.status === "open")
  .sort((a, b) => SEVERITY.indexOf(a.severity) - SEVERITY.indexOf(b.severity));
const isSevere = (a: SafetyAlert) => a.severity === "contraindicated" || a.severity === "major";
const allows = (c: DoctorConsent, category: "timeline" | "documents" | "safety") => c.allowed_categories.includes(category);

/** The persistent patient context bar: who, what the consent covers, the exact time left, and the alerts still open, on every part
 * of the record. Alerts that could not be loaded are said: it never looks like a clean record. Content goes away at expiry. */
function ContextBar({ consent, left, base, alerts }: { consent: DoctorConsent; left: number; base: string; alerts: Alerts }) {
  const { t, lang } = useI18n();
  const open = openOf(alerts);
  return (
    <div className={`context-bar${left ? "" : " expired"}`} role="region" aria-label={t("ws.record")}>
      <h1><span className="sr-only">{t("bar.patient")} </span><span lang="en">{consent.health_id}</span></h1>
      <span><ShieldCheck size={18} aria-hidden="true" /> {t("bar.allowed", { what: consent.allowed_categories.map((c) => t(`cat.${c}` as Key)).join(", ") })}</span>
      <span aria-live="off"><Clock size={18} aria-hidden="true" /> {left ? t("bar.expires", { time: clock(left, lang) })
        : t(consent.status === "revoked" ? "bar.revoked" : "bar.expired")}</span>
      {left > 0 && (alerts.error || open.length > 0) && (
        <Link to={`${base}/alerts`} className={`pill ${!alerts.error && open.some(isSevere) ? "pill-red" : "pill-amber"}`}>
          <TriangleAlert size={20} aria-hidden="true" />{alerts.error ? t("bar.alertsFailed") : t("bar.alerts", { n: formatNumber(open.length, lang) })}</Link>
      )}
    </div>
  );
}

/** One patient's record, only under an active consent this doctor confirmed in this session. Sections the consent does not cover
 * are not offered (and the server refuses them anyway). */
export function Workspace() {
  const { pid = "" } = useParams();
  const { t } = useI18n();
  const { open, restoring } = useOpenPatients();
  const consent = open.find((c) => c.patient_id === pid);
  const left = useConsentLeft(consent);
  const alerts = useAlerts(consent);
  if (!consent) return restoring ? <Loading /> : <><h1>{t("ws.record")}</h1><p className="notice">{t("ws.unknown")}</p></>;
  const base = `/doctor/patients/${pid}`;
  const tabs: Array<[string, Key, boolean]> = [
    [base, "ws.summary", allows(consent, "timeline")], [`${base}/timeline`, "tl.title", allows(consent, "timeline")],
    [`${base}/trends`, "tr.title", allows(consent, "timeline")],
    [`${base}/search`, "ws.search", allows(consent, "timeline")], [`${base}/alerts`, "nav.alerts", allows(consent, "safety")],
    [`${base}/thresholds`, "ws.thresholds", allows(consent, "safety")],
  ];
  return (
    <>
      <ContextBar consent={consent} left={left} base={base} alerts={alerts} />
      {left ? (
        <>
          <nav aria-label={t("ws.sections")} className="tabs-nav">
            {tabs.filter(([, , ok]) => ok).map(([to, label]) => <NavLink key={to} to={to} end>{t(label)}</NavLink>)}
          </nav>
          <Outlet context={{ consent, base, alerts } satisfies Ctx} />
        </>
      ) : <p className="notice">{t("bar.expired")}</p>}
    </>
  );
}

const useCtx = () => useOutletContext<Ctx>();

/** A hospital stay is two lines with one date each: say which is the admission and which the discharge. */
function StayLabel({ line }: { line: Cited }) {
  const { t } = useI18n();
  const [admitted, discharged] = ["admission_date", "discharge_date"].map((f) => line.facts.some((x) => x.field === f));
  return admitted === discharged ? null : <strong>{t(admitted ? "tl.admission" : "tl.discharge")}: </strong>;
}

function Cite({ ids, base }: { ids: string[]; base: string }) {
  const { t, lang } = useI18n();
  return <>{ids.map((id, i) => (
    <Link key={id} className="cite" to={`${base}/timeline#event-${id}`} aria-label={t("sum.cite", { n: formatNumber(i + 1, lang) })}>
      [{formatNumber(i + 1, lang)}]
    </Link>
  ))}</>;
}

/** One line of the summary: the sentence as the server wrote it, who checked it, and its source events. */
function Line({ line, base, mark, label }: { line: Cited; base: string; mark: ReactNode; label?: string }) {
  return (
    <li><span className="line">{label ? `${label}: ` : <StayLabel line={line} />}<bdi>{line.text}</bdi></span>{mark}
      <span className="cites"><Cite ids={line.citations} base={base} /></span></li>
  );
}

/** The most severe alert that still waits for the doctor, above everything else; the others are on their own tab. */
function TopAlert({ alerts, base }: { alerts: Alerts; base: string }) {
  const { t, lang } = useI18n();
  const open = openOf(alerts);
  if (alerts.error) return <p className="error-note">{t("bar.alertsFailed")} <button type="button" className="btn-link" onClick={alerts.reload}>{t("common.retry")}</button></p>;
  if (!open.length || !isSevere(open[0])) return null;
  return (
    <section className="top-alert" aria-labelledby="top-alert">
      <TriangleAlert size={34} aria-hidden="true" />
      <h2 id="top-alert">{t("bar.alerts", { n: formatNumber(open.length, lang) })}</h2>
      <div>
        <SeverityChip severity={open[0].severity} />
        <Reviewed text={open[0].explanation} />
        <p>{t("al.evidence")}: <Cite ids={open[0].evidence_event_ids} base={base} /></p>
      </div>
      <Link className="btn btn-danger" to={`${base}/alerts`}>{t("al.see")}</Link>
    </section>
  );
}

const FLOW: Partial<Record<SummaryData["sections"][number]["id"], LucideIcon>> = { medications_recorded: Pill, labs: FlaskConical, visits: Stethoscope };
/** The latest dates of the summary on a river lying down: one landing per date and kind, linked to its event. Only what the summary
 * already holds: no other read of the record. */
function Flow({ summary, base }: { summary: SummaryData; base: string }) {
  const { t, lang } = useI18n();
  const stops = new Map<string, { day: string; icon: LucideIcon; line: Cited; more: number }>();
  for (const { id, sentences } of summary.sections) {
    const icon = FLOW[id];
    for (const line of icon ? sentences : []) {
      const day = line.facts.find((f) => /^\d{4}(-\d\d){0,2}$/.test(f.value))?.value;
      const same = day && stops.get(day + id);
      if (same) same.more += 1;
      else if (day) stops.set(day + id, { day, icon: icon!, line, more: 0 });
    }
  }
  const latest = [...stops.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-6);
  if (latest.length < 2) return null;
  const when = (day: string) => formatEventDate({ date: day + "-01-01".slice(day.length - 4), date_precision: day.length === 4 ? "year" : day.length === 7 ? "month" : "day" }, lang);
  return (
    <section className="flow" aria-labelledby="flow">
      <h2 id="flow">{t("sum.flow")}</h2>
      <div className="flow-scroll" tabIndex={0} role="group" aria-labelledby="flow">
        <FlowWater />
        <ol>
          {latest.map(({ day, icon: Icon, line, more }) => (
            <li key={line.citations[0]} className={markOf(line)}>
              <Link to={`${base}/timeline#event-${line.citations[0]}`}><i><Icon size={20} aria-hidden="true" /></i>
                <b>{when(day)}</b><span><bdi>{line.facts[0].value}</bdi>{more > 0 && ` +${formatNumber(more, lang)}`}</span></Link>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const ASIDE = ["visits", "follow_ups", "diagnoses"];
/** M5: structured sections, each sentence with clickable citations to its events; the template mode is said plainly; home vitals
 * sit in their own "reported by patient, not verified" section and never mix with verified facts. */
export function SummaryPage() {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const { consent, base, alerts } = useCtx();
  const summary = useLoad(() => api.request<SummaryData>("GET", `/patients/${consent.patient_id}/summary`), [consent.patient_id]);
  if (summary.loading) return <Loading />;
  if (!summary.data) return <ErrorNote error={summary.error} />;
  const s = summary.data;
  const told = s.patient_reported.filter((x) => x.kind === "allergy");
  const kind = (x: { event_type: EventType; kind?: HistoryKind | null }) => t(x.kind ? `own.k.${x.kind}` : `tl.${x.event_type}`);
  const part = (section: SummaryData["sections"][number]) => (
    <Section key={section.id} id={`sum-${section.id}`} title={t(`sum.s.${section.id}` as Key)} className={section.id === "allergies" ? "sand-band" : undefined}>
      {section.note === "not_recorded" ? <p className="muted">{t("sum.notRecorded")}</p>
        : section.sentences.length === 0 ? <p className="muted">{t("sum.none")}</p> : (
        // values as written keep their own digits (owner decision 2026-11-17)
        <ul className="cited">{section.sentences.map((x, i) => <Line key={i} line={x} base={base} mark={<ProvenanceBadge value={markOf(x)} />} />)}</ul>
      )}
      {section.id === "allergies" && told.length > 0 && <>
        <p>{t("sum.toldAllergy")}</p>
        <ul className="cited">{told.map((x, i) => <Line key={i} line={x} base={base} mark={<ProvenanceBadge value="patient_reported" />} />)}</ul>
      </>}
      {section.truncated > 0 && <p className="muted">{t("sum.truncated", { n: formatNumber(section.truncated, lang) })}</p>}
    </Section>
  );
  const main = s.sections.filter((x) => !ASIDE.includes(x.id)).sort((a, b) => Number(b.id === "allergies") - Number(a.id === "allergies"));
  return (
    <>
      <div className="summary-grid">
        {s.patient_note && (
          <section className="card reported-section sum-note" aria-labelledby="sum-note">
            <h2 id="sum-note"><UserRound size={20} aria-hidden="true" /> {t("sum.note")}</h2>
            <p>{t("sum.noteWhat", { date: formatDate(s.patient_note.written_at!, lang) })}</p>
            <p className="pre-line"><bdi>{s.patient_note.text}</bdi></p>
          </section>
        )}
        <div className="sum-main">
          <TopAlert alerts={alerts} base={base} />
          {allows(consent, "safety") && <ReportedAllergies patientId={consent.patient_id} matchesOnly />}
          {s.new_since && (
            <Section id="sum-new" title={t("sum.new", { date: formatDate(s.new_since.since, lang) })}>
              {s.new_since.entries.length === 0 ? <p className="muted">{t("sum.newNone")}</p> : (
                <ul className="cited">{s.new_since.entries.map((x, i) => <Line key={i} label={kind(x)} line={x} base={base} mark={<ProvenanceBadge value={markOf(x)} />} />)}</ul>)}
              {s.new_since.truncated > 0 && <p className="muted">{t("sum.truncated", { n: formatNumber(s.new_since.truncated, lang) })}</p>}
            </Section>
          )}
          {s.fallback_reason && <p className="notice">{t("sum.fallback")}</p>}
          {main.map(part)}
          <p className={`mode-badge muted section ${s.mode}`}>{t(s.mode === "template" ? "sum.template" : "sum.llm")} · {t("sum.generated", { date: formatDate(s.generated_at, lang) })}</p>
          <p className="muted">{t("sum.asWritten")}</p>
        </div>
        <aside>
          <section className="card reported-section" aria-labelledby="sum-reported">
            <h2 id="sum-reported"><UserRound size={20} aria-hidden="true" /> {t("sum.reported")}</h2>
            <p>{t("sum.reportedNote")}</p>
            {s.patient_reported.length === 0 ? <p>{t("sum.none")}</p> : (
              <ul className="cited">{s.patient_reported.map((x, i) => <Line key={i} label={kind(x)} line={x} base={base}
                mark={x.source === "chw_measured" && <ProvenanceBadge value="patient_reported" chw />} />)}</ul>
            )}
          </section>
          {ASIDE.flatMap((id) => s.sections.filter((x) => x.id === id)).map(part)}
          <p className="muted section">{t("al.notDiagnosis")}</p>
        </aside>
      </div>
      <Flow summary={s} base={base} />
    </>
  );
}

export function DoctorTimeline() {
  const { consent } = useCtx();
  return <TimelineView patientId={consent.patient_id} docBase={allows(consent, "documents") ? `/doctor/patients/${consent.patient_id}/documents` : null} />;
}

/** The same numbers over time, under the same timeline consent. */
export function DoctorTrends() {
  return <TrendsView patientId={useCtx().consent.patient_id} />;
}

/** M5 search: keyword, inside the consent only (the server filters by patient and categories); results are events, not answers. */
export function SearchPage() {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const { consent, base } = useCtx();
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const search = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      setHits(await api.request<SearchHit[]>("GET", `/patients/${consent.patient_id}/search?q=${encodeURIComponent(q.trim())}`));
    } catch (err) {
      setError(err);
    }
  };
  return (
    <>
      <form onSubmit={search} role="search" className="card" noValidate>
        <div className="field">
          <label htmlFor="q">{t("srch.label")}</label>
          <input id="q" type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-describedby="q-hint" />
          <span id="q-hint" className="hint">{t("srch.hint")}</span>
        </div>
        <button type="submit" className="btn-primary" disabled={!q.trim()}><SearchIcon size={18} aria-hidden="true" />{t("ws.search")}</button>
      </form>
      <ErrorNote error={error} />
      {hits && (hits.length === 0 ? <p className="muted section">{t("srch.none")}</p> : (
        <ul className="list section">
          {hits.map((h) => (
            <li key={h.event_id} className="card">
              <p><strong>{t(`tl.${h.event_type}` as Key)}</strong> · {formatDate(h.date, lang)}</p>
              <p><bdi>{h.snippet}</bdi></p>
              <p><ProvenanceBadge value={markOf(h)} /></p>
              <Link to={`${base}/timeline#event-${h.event_id}`}>{t("srch.event")}</Link>
            </li>
          ))}
        </ul>
      ))}
    </>
  );
}

export function SeverityChip({ severity }: { severity: SafetyAlert["severity"] }) {
  const { t } = useI18n();
  return <span className={`chip sev-${severity}`}><AlertOctagon size={14} aria-hidden="true" />{t(`al.sev.${severity}` as Key)}</span>;
}

/** M6: alerts raised when a prescription was verified. Only the treating doctor, under an active consent with the safety category,
 * acknowledges or overrides; an override needs a reason, here and on the server. */
export function AlertsList({ base, canOpenDocs, alerts }: { base: string; canOpenDocs: boolean; alerts: Alerts }) {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const [overriding, setOverriding] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function ack(alert: SafetyAlert, action: "acknowledge" | "override") {
    if (action === "override" && !reason.trim()) {
      setMissing(true);
      return;
    }
    setError(null);
    try {
      await api.request("POST", `/safety/alerts/${alert.id}/ack`, { body: { action, reason: action === "override" ? reason.trim() : undefined } });
      setOverriding(null);
      setReason("");
      setMissing(false);
      alerts.reload();
    } catch (e) {
      setError(e);
    }
  }

  if (alerts.loading && !alerts.data) return <Loading />;
  if (!alerts.data) return <ErrorNote error={alerts.error} />;
  return (
    <>
      <p className="notice">{t("al.notDiagnosis")}</p>
      <ErrorNote error={error} />
      {alerts.data.length === 0 && <p className="muted">{t("al.none")}</p>}
      <ul className="list">
        {alerts.data.map((a) => (
          <li key={a.id} className={`card alert-item sev-${a.severity}`}>
            <div className="row"><SeverityChip severity={a.severity} /><span className="muted">{t("al.rule")} <span className="mono" lang="en">{a.rule_id}</span></span></div>
            <Reviewed text={a.explanation} />
            <p className="muted">{t("al.evidence")}: <Cite ids={a.evidence_event_ids} base={base} /> · {formatDate(a.created_at, lang)}</p>
            {canOpenDocs && <Link to={`${base}/documents/${a.source_document_id}`}>{t("al.source")}</Link>}
            {a.status === "open" ? (
              overriding === a.id ? (
                <form className="stack section" onSubmit={(e) => { e.preventDefault(); ack(a, "override"); }} noValidate>
                  <div className="field">
                    <label htmlFor={`reason-${a.id}`}>{t("al.reason")}</label>
                    <textarea id={`reason-${a.id}`} rows={3} required value={reason} aria-invalid={missing}
                              aria-describedby={missing ? `reason-err-${a.id}` : undefined}
                              onChange={(e) => { setReason(e.target.value); setMissing(false); }} />
                    {missing && <span id={`reason-err-${a.id}`} className="error-note" role="alert">{t("al.reasonRequired")}</span>}
                  </div>
                  <div className="actions">
                    <button type="submit" className="btn-danger">{t("al.submitOverride")}</button>
                    <button type="button" onClick={() => { setOverriding(null); setReason(""); setMissing(false); }}>{t("req.cancel")}</button>
                  </div>
                </form>
              ) : (
                <div className="actions">
                  <button type="button" className="btn-primary" onClick={() => ack(a, "acknowledge")}>{t("al.ack")}</button>
                  <button type="button" onClick={() => { setOverriding(a.id); setReason(""); }}>{t("al.override")}</button>
                </div>
              )
            ) : (
              <p className="ok-note">{a.status === "overridden" ? t("al.overridden", { reason: a.reason ?? "" }) : t("al.acknowledged")}</p>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

/** P3 (D6): each verified prescription's M6 check, next to the alerts. A block or a technical failure is said plainly and never
 * looks like a clean result; unrecognised medications are listed because they were not checked. */
export function ChecksList({ patientId }: { patientId: string }) {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const checks = useLoad(() => api.request<SafetyCheck[]>("GET", `/patients/${patientId}/safety-checks`), [patientId]);
  if (checks.loading && !checks.data) return <Loading />;
  if (!checks.data) return <ErrorNote error={checks.error} />;
  return (
    <section className="card section" aria-labelledby="chk-title">
      <h2 id="chk-title">{t("chk.title")}</h2>
      {checks.data.length === 0 ? <p className="muted">{t("chk.none")}</p> : (
        <ul className="list">
          {checks.data.map((c) => (
            <li key={c.document_id} className={`check-item check-${c.status}`}>
              <p className={c.status === "completed" ? "" : "notice"}>
                <strong>{t(`chk.status.${c.status}` as Key, { n: formatNumber(c.alert_count, lang) })}</strong>
                {c.reason && <> · {t(`chk.reason.${c.reason}` as Key)}</>}
                {c.checked_at && <span className="muted"> · {formatDateTime(c.checked_at, lang)}</span>}
              </p>
              {c.unrecognised.length > 0 && (
                <>
                  <p>{t("chk.unrecognised")}</p>
                  <ul>
                    {c.unrecognised.map((u) => (
                      <li key={u.event_id}>{u.name_as_written ? <bdi>{u.name_as_written}</bdi> : t("chk.unnamed")} · {t(`chk.why.${u.reason}` as Key)}</li>
                    ))}
                  </ul>
                </>
              )}
              {c.not_run.length > 0 && (
                <p className="muted">{t("chk.notRun", { list: c.not_run.map((n) => t(`chk.check.${n.check}` as Key)).join(", ") })}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function AlertsPage() {
  const { consent, base, alerts } = useCtx();
  return (
    <>
      <AlertsList base={base} canOpenDocs={allows(consent, "documents")} alerts={alerts} />
      <ReportedAllergies patientId={consent.patient_id} />
      <ChecksList patientId={consent.patient_id} />
    </>
  );
}

/** M13 per-patient threshold overrides (GAP, F6), only under a consent covering `safety`. The server lists the fields a doctor may
 * set; the defaults are the reviewer's approved rules (or REVIEWER-PENDING). The UI holds no number of its own and checks only that
 * a value is a number: the allowed range is the server's. Empty means "use the default". */
export function ThresholdsPage() {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const { consent } = useCtx();
  const path = `/patients/${consent.patient_id}/vital-thresholds`;
  const data = useLoad(() => api.request<VitalThresholds>("GET", path), [path]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [bad, setBad] = useState<string[]>([]);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (data.data) setDraft(Object.fromEntries(data.data.fields.map((f) => [f.key, f.override_value === null ? "" : formatNumber(f.override_value, lang)])));
  }, [data.data, lang]);

  async function save(e: FormEvent) {
    e.preventDefault();
    const current = data.data!;
    const values = Object.fromEntries(current.fields.map((f) => {
      const raw = toAsciiDigits(draft[f.key] ?? "").trim();
      return [f.key, raw === "" ? null : Number(raw)];
    }));
    const wrong = Object.keys(values).filter((k) => values[k] !== null && !(Number.isFinite(values[k]) && (values[k] as number) > 0));
    setBad(wrong);
    setSaved(null);
    setError(null);
    if (wrong.length) return;
    setBusy(true);
    try {
      const next = await api.request<VitalThresholds>("PUT", path, { body: { version: current.version, overrides: values } });
      setSaved(next.version);
      data.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (data.loading && !data.data) return <Loading />;
  if (!data.data) return <ErrorNote error={data.error} />;
  const th = data.data;
  return (
    <form className="stack" onSubmit={save} noValidate>
      <p className="notice">{t("th.note")}</p>
      <p className="muted">
        {t("th.version", { v: formatNumber(th.version, lang) })} · {th.updated_at && th.updated_by_name
          ? t("th.changed", { name: th.updated_by_name, date: formatDateTime(th.updated_at, lang) }) : t("th.unchanged")}
      </p>
      {th.fields.length === 0 && <p className="reviewer-pending">{t("th.noRules")}</p>}
      <ul className="list">
        {th.fields.map((f) => (
          <li key={f.key} className="card stack">
            <Reviewed text={f.label} as="strong" />
            <p className={f.default_value === null ? "reviewer-pending" : "muted"}>
              {f.default_value === null ? t("th.defaultPending") : t("th.default", { value: `${formatNumber(f.default_value, lang)} ${f.unit}` })}
            </p>
            <div className="field">
              <label htmlFor={`th-${f.key}`}>{t("th.override", { unit: f.unit })}</label>
              <input id={`th-${f.key}`} inputMode="decimal" autoComplete="off" value={draft[f.key] ?? ""}
                     aria-invalid={bad.includes(f.key)} aria-describedby={`th-${f.key}-hint${bad.includes(f.key) ? ` th-${f.key}-err` : ""}`}
                     onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))} />
              <span id={`th-${f.key}-hint`} className="hint">{t("th.hint")}</span>
              {bad.includes(f.key) && <span id={`th-${f.key}-err`} className="error-note" role="alert">{t("th.bad")}</span>}
            </div>
          </li>
        ))}
      </ul>
      <ErrorNote error={error} />
      {saved !== null && <p className="ok-note" role="status">{t("th.saved", { v: formatNumber(saved, lang) })}</p>}
      <div className="actions">
        {th.fields.length > 0 && <button type="submit" className="btn-primary" disabled={busy}>{t("th.save")}</button>}
        {error instanceof ApiError && error.code === "version_conflict" && (
          <button type="button" onClick={() => { setError(null); data.reload(); }}>{t("th.reload")}</button>
        )}
      </div>
    </form>
  );
}

function DocImage({ api, id, n }: { api: Client; id: string; n: number }) {
  const { t, lang } = useI18n();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    api.request<Blob>("GET", `/documents/${id}/images/${n}`, { binary: true })
      .then((b) => { if (typeof URL.createObjectURL === "function") setSrc((url = URL.createObjectURL(b))); }, () => setSrc(null));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [api, id, n]);
  return src ? <img loading="lazy" decoding="async" src={src} alt={t("verify.imageAlt", { n: formatNumber(n, lang) })} /> : <Loading />;
}

/** A source document, view only: the photos, never the unverified extraction (that is the patient's alone). */
export function DoctorDocument() {
  const { docId = "" } = useParams();
  const { t } = useI18n();
  const { api } = useSession();
  const doc = useLoad(() => api.request<DocumentView>("GET", `/documents/${docId}`), [docId]);
  if (!doc.data) return doc.loading ? <Loading /> : <ErrorNote error={doc.error} />;
  return (
    <section className="paper" aria-labelledby="dview">
      <h2 id="dview">{t("dview.title")} · {t(`doc.${doc.data.doc_type}` as Key)}</h2>
      {doc.data.images.map((img) => <DocImage key={img.n} api={api} id={doc.data!.id} n={img.n} />)}
    </section>
  );
}
