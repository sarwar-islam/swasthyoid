import { Printer } from "lucide-react";
import { Link } from "react-router";
import type { EventType, Me, TimelineEvent, VisitNote } from "../../api/types";
import { AddToCalendar } from "../../components/AddToCalendar";
import { byChw, ErrorNote, Loading, markOf, ProvenanceBadge } from "../../components/ui";
import { formatDate, formatEventDate, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { printPage } from "../../save";
import { useLoad, useSession } from "../../session";
import { byDate, currentOf, kindKey } from "./Timeline";

// the values shown per type: summary/build.py FIELDS (plus diagnosis_text); other payload keys (source, correction reason, ...)
// are internal and stay on the timeline
const FIELDS: Partial<Record<EventType, string[]>> = {
  medication: ["name_as_written", "strength", "form", "dose_instruction", "duration"],
  diagnosis: ["diagnosis_text"],
  allergy: ["allergy_text"],
  lab_result: ["test_name", "result", "unit", "reference_range"],
  follow_up: ["follow_up_date"],
  vital_reading: ["value", "unit", "context"],
  vaccination: ["name_as_written", "dose_label", "facility_name"],
  symptom: ["symptom_text", "severity"],
  own_history: ["history_text", "since_text"],
};
const RECENT = 5;

/** On paper only: whose sheet it is, and when it was printed. */
export function PrintHead({ me }: { me?: Me }) {
  const { t, lang } = useI18n();
  return me && (
    <p className="print-only"><strong><bdi>{me.name}</bdi></strong> · {t("hs.healthId")}: <span className="mono" lang="en">{me.health_id}</span>
      {me.dob && <> · {t("hs.dob")}: {formatDate(me.dob, lang)}</>} · {t("hs.printed")}: {formatDate(new Date().toISOString(), lang)}</p>
  );
}

/** UX-2: the patient's own record at a glance, read only, built from their own timeline (no new data, no interpretation, no
 * safety alerts: those are for the doctor). Every row carries its provenance in words; an empty section says only that
 * nothing is recorded. Printed (or saved as a PDF by the browser), it is the page to hand to a doctor: on paper it starts with who it
 * is about, and leaves out the app around it. */
export function HealthSummary() {
  const { t, lang } = useI18n();
  const { api, claims } = useSession();
  const events = useLoad(() => api.request<TimelineEvent[]>("GET", `/patients/${claims?.sub}/timeline`), [claims?.sub]);
  const me = useLoad(() => api.request<Me>("GET", "/me"), []);
  const note = useLoad(() => api.request<VisitNote>("GET", "/me/visit-note"), []);
  const current = currentOf(events.data ?? []).sort((a, b) => byDate(b, a));
  const verified = (type: EventType) => current.filter((e) => e.event_type === type && e.verification_status === "document_verified");
  const own = (allergies: boolean) => current.filter((e) => e.event_type === "own_history" && (e.payload.history_kind === "allergy") === allergies);
  const today = new Date().toISOString().slice(0, 10);
  const sections: Array<{ id: string; title: Key; rows: TimelineEvent[]; none?: Key }> = [
    { id: "hs-allergy", title: "hs.allergy", rows: [...verified("allergy"), ...own(true)], none: "hs.noAllergy" },
    { id: "hs-meds", title: "hs.meds", rows: verified("medication") },
    { id: "hs-dx", title: "hs.dx", rows: verified("diagnosis") },
    { id: "hs-own", title: "own.title", rows: own(false) },
    { id: "hs-symptoms", title: "hs.symptoms", rows: current.filter((e) => e.event_type === "symptom").slice(0, RECENT) },
    { id: "hs-labs", title: "hs.labs", rows: verified("lab_result").slice(0, RECENT) },
    { id: "hs-vitals", title: "hs.vitals",
      rows: current.filter((e) => e.event_type === "vital_reading" && e.verification_status === "patient_reported").slice(0, RECENT) },
    { id: "hs-vac", title: "vac.title", rows: current.filter((e) => e.event_type === "vaccination"), none: "vac.none" },
    { id: "hs-follow", title: "hs.follow",
      rows: verified("follow_up").filter((e) => (e.payload.follow_up_date ?? e.date) >= today).reverse() },
  ];
  return (
    <>
      <h1>{t("hs.title")}</h1>
      <p className="muted">{t("hs.intro")}</p>
      <PrintHead me={me.data} />
      <ErrorNote error={me.error} onRetry={me.reload} />
      <div className="card no-print">
        <p>{t("hs.printWhy")}</p>
        <div className="actions">
          {/* never a sheet that does not say whose it is, or one with parts still missing */}
          <button type="button" className="btn-primary" disabled={!me.data || !note.data || events.loading || !!events.error} onClick={printPage}>
            <Printer size={18} aria-hidden="true" />{t("hs.print")}</button>
          <Link className="btn" to="/patient/own-history">{t("own.title")}</Link>
          <Link className="btn" to="/patient/check">{t("rc.title")}</Link>
        </div>
      </div>
      <ErrorNote error={note.error} onRetry={note.reload} />
      {note.data?.text && (
        <section className="card section" aria-labelledby="hs-note">
          <h2 id="hs-note">{t("vn.title")}</h2>
          <p className="pre-line"><bdi>{note.data.text}</bdi></p>
          <Link className="no-print" to="/patient/visit-note">{t("vn.edit")}</Link>
        </section>
      )}
      {events.loading ? <Loading lines={3} /> : <ErrorNote error={events.error} onRetry={events.reload} />}
      {!events.loading && !events.error && sections.map(({ id, title, rows, none }) => (
        <section key={id} className="card section" aria-labelledby={id}>
          <h2 id={id}>{t(title)}</h2>
          {rows.length === 0 ? <p className="muted">{t(none ?? "hs.none")}</p> : (
            <ul className="list">
              {rows.map((e) => (
                <li key={e.event_id} className="hs-row">
                  <Link to={`/patient/timeline#event-${e.event_id}`}>
                    <bdi>{(FIELDS[e.event_type] ?? []).map((k) => e.payload[k]).filter(Boolean).join(" · ")}</bdi>
                  </Link>
                  <span className="muted">{e.event_type === "own_history" ? ` · ${t(kindKey(e))} · ${t("own.told", { date: formatEventDate(e, lang) })}` : ` · ${formatEventDate(e, lang)}`}</span>
                  <br />
                  <ProvenanceBadge value={markOf(e)} chw={byChw(e)} />
                  {id === "hs-follow" && <AddToCalendar date={e.payload.follow_up_date ?? e.date} />}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );
}
