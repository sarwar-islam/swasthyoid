import { PenLine } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import type { TimelineEvent, VaccinationEntry } from "../../api/types";
import { ErrorNote, Loading, ProvenanceBadge, Section } from "../../components/ui";
import { formatEventDate, localDigits, toAsciiDigits, useI18n } from "../../i18n/i18n";
import { useLoad, useSession } from "../../session";
import { DOB_MIN, dobMax, isoFromDayFirst } from "./Login";

/** "17/08/2021", "08/2021" or "2021": as much of the date as the card or the memory gives. null: not a date from 1900 to today. */
export function readDate(text: string): Pick<VaccinationEntry, "date" | "date_precision"> | null {
  const typed = toAsciiDigits(text.trim());
  const missing = ["", "01/", "01/01/"][[/^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$/, /^\d{1,2}[/.-]\d{4}$/, /^\d{4}$/].findIndex((shape) => shape.test(typed))];
  const date = missing === undefined ? null : isoFromDayFirst(missing + typed);
  if (!date || date < DOB_MIN || date > dobMax()) return null;
  return { date, date_precision: missing === "" ? "day" : missing === "01/" ? "month" : "year" };
}
const typedDate = (e: TimelineEvent) => e.date.split("-").slice(0, { day: 3, month: 2, year: 1 }[e.date_precision]).reverse().join("/");
const EMPTY = { name: "", dose: "", place: "", date: "", reason: "" };

/** The vaccinations the patient says they had, always shown as their own word. Append-only: a correction needs a reason and keeps the
 * earlier version. Which vaccine is due, and when, is a clinical rule and is not here (api/entries.py). */
export function Vaccinations() {
  const { t, lang } = useI18n();
  const { api, claims } = useSession();
  const events = useLoad(() => api.request<TimelineEvent[]>("GET", `/patients/${claims?.sub}/timeline?type=vaccination`), [claims?.sub]);
  const [draft, setDraft] = useState(EMPTY);
  const [correcting, setCorrecting] = useState<TimelineEvent | null>(null);
  const [bad, setBad] = useState<"name" | "date" | "reason" | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  // kept until the entry is saved, so a resend after a lost answer does not add it twice
  const [key, setKey] = useState(() => crypto.randomUUID());

  const start = (e: TimelineEvent | null) => {
    setCorrecting(e);
    setDraft(e ? { name: e.payload.name_as_written, dose: e.payload.dose_label ?? "", place: e.payload.facility_name ?? "", date: typedDate(e), reason: "" } : EMPTY);
    setBad(null);
    setError(null);
    setSaved(false);
    setKey(crypto.randomUUID());
    if (e) form.current?.scrollIntoView?.({ block: "start" });
  };
  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setSaved(false);
    setError(null);
    const when = readDate(draft.date);
    const wrong = !draft.name.trim() ? "name" : !when ? "date" : correcting && !draft.reason.trim() ? "reason" : null;
    setBad(wrong);
    if (wrong || !when) return;
    const body: VaccinationEntry = { name_as_written: draft.name.trim(), dose_label: draft.dose.trim() || null,
      facility_name: draft.place.trim() || null, ...when, ...(correcting ? { reason: draft.reason.trim() } : {}) };
    setBusy(true);
    try {
      await api.request("POST", correcting ? `/vaccinations/${correcting.event_id}/correct` : "/vaccinations", { body, idempotencyKey: key });
      start(null);
      setSaved(true);
      events.reload();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const field = (id: keyof typeof EMPTY, label: string, max: number, hint?: string, problem?: string) => (
    <div className="field">
      <label htmlFor={`vac-${id}`}>{label}</label>
      <input id={`vac-${id}`} value={draft[id]} maxLength={max} autoComplete="off" aria-invalid={bad === id}
             aria-describedby={[hint && `vac-${id}-hint`, bad === id && `vac-${id}-bad`].filter(Boolean).join(" ") || undefined}
             onChange={(e) => { setDraft({ ...draft, [id]: e.target.value }); setKey(crypto.randomUUID()); }} />
      {hint && <span id={`vac-${id}-hint`} className="hint">{hint}</span>}
      {bad === id && <p id={`vac-${id}-bad`} className="error-note" role="alert">{problem}</p>}
    </div>
  );
  const all = events.data ?? [];
  const current = all.filter((e) => !all.some((x) => x.supersedes === e.event_id)).sort((a, b) => b.date.localeCompare(a.date));
  return (
    <>
      <h1>{t("vac.title")}</h1>
      <p className="notice">{t("vac.intro")}</p>
      {saved && <p className="ok-note" role="status">{t("vac.saved")}</p>}
      <form ref={form} onSubmit={submit} className="card section" noValidate aria-label={t(correcting ? "vac.correct" : "vac.add")}>
        {correcting && (
          <div className="row"><p className="notice">{t("vac.correcting")}</p>
            <button type="button" onClick={() => start(null)}>{t("vitals.cancelCorrect")}</button></div>
        )}
        {field("name", t("vac.name"), 200, t("vac.nameHint"), t("vac.nameMissing"))}
        {field("date", t("vac.date"), 10, t("vac.dateHint"), t("vac.dateBad"))}
        {field("dose", t("vac.dose"), 100, t("vac.doseHint"))}
        {field("place", t("vac.place"), 200)}
        {correcting && field("reason", t("vitals.reason"), 500, undefined, t("err.reason_required"))}
        <ErrorNote error={error} />
        <button type="submit" className="btn-primary" disabled={busy}>{t("vitals.save")}</button>
      </form>
      <Section id="vac-list" title={t("vac.list")}>
        {events.loading ? <Loading /> : <ErrorNote error={events.error} onRetry={events.reload} />}
        {!events.loading && !events.error && current.length === 0 && <p className="muted">{t("vac.none")}</p>}
        <ul className="list">
          {current.map((e) => (
            <li key={e.event_id} className="card event patient_reported">
              <div className="row"><strong><bdi>{e.payload.name_as_written}</bdi></strong><ProvenanceBadge value="patient_reported" /></div>
              <p>{formatEventDate(e, lang)}{[e.payload.dose_label, e.payload.facility_name].filter(Boolean).map((v) => <span key={v}> · <bdi>{v}</bdi></span>)}</p>
              {e.version > 1 && <p className="muted">{t("tl.corrected", { n: localDigits(String(e.version), lang) })}</p>}
              <button type="button" onClick={() => start(e)} aria-label={t("vac.correctOne", { name: e.payload.name_as_written })}>
                <PenLine size={18} aria-hidden="true" />{t("vitals.correct")}</button>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
