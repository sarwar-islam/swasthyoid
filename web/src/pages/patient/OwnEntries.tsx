import { PenLine, Phone } from "lucide-react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router";
import type { EventType, TimelineEvent, VaccinationEntry } from "../../api/types";
import { ErrorNote, Loading, ProvenanceBadge, Section } from "../../components/ui";
import { formatEventDate, formatNumber, localDigits, toAsciiDigits, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { useLoad, useSession } from "../../session";
import { DOB_MIN, dobMax, isoFromDayFirst } from "./Login";
import { byDate, currentOf, HISTORY_KINDS, kindKey } from "./Timeline";

/** "17/08/2021", "08/2021" or "2021": as much of the date as the card or the memory gives. null: not a date from 1900 to today. */
export function readDate(text: string): Pick<VaccinationEntry, "date" | "date_precision"> | null {
  const typed = toAsciiDigits(text.trim());
  const missing = ["", "01/", "01/01/"][[/^\d{1,2}[/.-]\d{1,2}[/.-]\d{4}$/, /^\d{1,2}[/.-]\d{4}$/, /^\d{4}$/].findIndex((shape) => shape.test(typed))];
  const date = missing === undefined ? null : isoFromDayFirst(missing + typed);
  if (!date || date < DOB_MIN || date > dobMax()) return null;
  return { date, date_precision: missing === "" ? "day" : missing === "01/" ? "month" : "year" };
}
const typedDate = (e: Pick<TimelineEvent, "date" | "date_precision">) => e.date.split("-").slice(0, { day: 3, month: 2, year: 1 }[e.date_precision]).reverse().join("/");

/** One thing asked: `key` is the server's field name ("date" is the event's own date). With `options` it is picked, else typed. */
interface Field { key: string; label: Key; max?: number; hint?: Key; missing?: Key; options?: Array<[value: string, label: Key | number]> }
interface Kind { type: EventType; path: string; words: "vac" | "sym" | "own"; named: string; fields: Field[]; children?: ReactNode }

/** What the patient writes in their own record, always shown as their own word. Append-only: a correction needs a reason and keeps the
 * earlier version. Nothing here says what an entry means or what to do about it (api/entries.py). */
function OwnEntries({ type, path, words, named, fields, children }: Kind) {
  const { t, lang } = useI18n();
  const { api, claims } = useSession();
  const events = useLoad(() => api.request<TimelineEvent[]>("GET", `/patients/${claims?.sub}/timeline?type=${type}`), [claims?.sub, type]);
  const blank = (): Record<string, string> => ({ ...Object.fromEntries(fields.map((f) => [f.key, ""])), reason: "",
    ...(type === "symptom" ? { date: typedDate({ date: dobMax(), date_precision: "day" }) } : {}) }); // a diary is mostly about today
  const [draft, setDraft] = useState(blank);
  const [correcting, setCorrecting] = useState<TimelineEvent | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  // kept until the entry is saved, so a resend after a lost answer does not add it twice
  const [key, setKey] = useState(() => crypto.randomUUID());

  const start = (e: TimelineEvent | null) => {
    setCorrecting(e);
    setDraft(e ? { ...Object.fromEntries(fields.map((f) => [f.key, f.key === "date" ? typedDate(e) : f.key === "severity" ? (e.payload.severity ?? "").split("/")[0]
      : e.payload[f.key] ?? ""])), reason: "" } : blank());
    setBad(null);
    setError(null);
    setSaved(false);
    setKey(crypto.randomUUID());
    if (e) form.current?.scrollIntoView?.({ block: "start" });
  };
  const asked: Field[] = correcting ? [...fields, { key: "reason", label: "vitals.reason", max: 500, missing: "err.reason_required" }] : fields;
  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setSaved(false);
    setError(null);
    const wrong = asked.find((f) => f.missing && (f.key === "date" ? !readDate(draft.date) : !draft[f.key].trim()));
    setBad(wrong?.key ?? null);
    if (wrong) return;
    const body = Object.assign({}, ...asked.map(({ key: k }) => (k === "date" ? readDate(draft.date) : { [k]: k === "severity" && draft[k] ? Number(draft[k]) : draft[k].trim() || null })));
    setBusy(true);
    try {
      await api.request("POST", correcting ? `${path}/${correcting.event_id}/correct` : path, { body, idempotencyKey: key });
      start(null);
      setSaved(true);
      events.reload();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const change = (id: string, value: string) => { setDraft({ ...draft, [id]: value }); setKey(crypto.randomUUID()); };
  const field = ({ key: id, label, max, hint, missing, options }: Field) => {
    const more = { "aria-describedby": [hint && `own-${id}-hint`, bad === id && `own-${id}-bad`].filter(Boolean).join(" ") || undefined };
    const under = <>
      {hint && <span id={`own-${id}-hint`} className="hint">{t(hint)}</span>}
      {bad === id && <p id={`own-${id}-bad`} className="error-note" role="alert">{t(missing!)}</p>}
    </>;
    return options ? (
      <fieldset key={id} className="segmented" {...more}>
        <legend>{t(label)}</legend>
        {options.map(([value, name]) => (
          <label key={value}><input type="radio" name={`own-${id}`} value={value} checked={draft[id] === value} onChange={() => change(id, value)} />
            {typeof name === "number" ? formatNumber(name, lang) : t(name)}</label>
        ))}
        {under}
      </fieldset>
    ) : (
      <div key={id} className="field">
        <label htmlFor={`own-${id}`}>{t(label)}</label>
        <input id={`own-${id}`} value={draft[id]} maxLength={max} autoComplete="off" aria-invalid={bad === id} {...more} onChange={(e) => change(id, e.target.value)} />
        {under}
      </div>
    );
  };
  const current = currentOf(events.data ?? []).sort((a, b) => byDate(b, a));
  const details = (e: TimelineEvent) => fields.filter((f) => f.key !== named && f.key !== "history_kind" && e.payload[f.key]).map(({ key: k }) => (
    <span key={k}> · {(k === "severity" || k === "since_text") && `${t(`f.${k}`)}: `}<bdi>{e.payload[k]}</bdi></span>));
  return (
    <>
      <h1>{t(`${words}.title`)}</h1>
      <p className="notice">{t(`${words}.intro`)}</p>
      {children}
      {saved && <p className="ok-note" role="status">{t(`${words}.saved`)}</p>}
      <form ref={form} onSubmit={submit} className="card section" noValidate aria-label={t(correcting ? `${words}.correct` : `${words}.add`)}>
        {correcting && (
          <div className="row"><p className="notice">{t("vac.correcting")}</p>
            <button type="button" onClick={() => start(null)}>{t("vitals.cancelCorrect")}</button></div>
        )}
        {asked.map(field)}
        <ErrorNote error={error} />
        <button type="submit" className="btn-primary" disabled={busy}>{t("vitals.save")}</button>
      </form>
      <Section id={`${words}-list`} title={t(`${words}.list`)}>
        {events.loading ? <Loading /> : <ErrorNote error={events.error} onRetry={events.reload} />}
        {!events.loading && !events.error && current.length === 0 && <p className="muted">{t(`${words}.none`)}</p>}
        <ul className="list">
          {current.map((e) => (
            <li key={e.event_id} className="card event patient_reported">
              <div className="row"><strong><bdi>{e.payload[named]}</bdi></strong><ProvenanceBadge value="patient_reported" /></div>
              <p>{e.payload.history_kind && `${t(kindKey(e))} · `}{type === "own_history" ? t("own.told", { date: formatEventDate(e, lang) }) : formatEventDate(e, lang)}{details(e)}</p>
              {e.version > 1 && <p className="muted">{t("tl.corrected", { n: localDigits(String(e.version), lang) })}</p>}
              <button type="button" onClick={() => start(e)} aria-label={t("vac.correctOne", { name: e.payload[named] })}>
                <PenLine size={18} aria-hidden="true" />{t("vitals.correct")}</button>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}

/** Which vaccine is due, and when, is a clinical rule and is not here. */
export const Vaccinations = () => <OwnEntries type="vaccination" path="/vaccinations" words="vac" named="name_as_written" fields={[
  { key: "name_as_written", label: "vac.name", max: 200, hint: "vac.nameHint", missing: "vac.nameMissing" },
  { key: "date", label: "vac.date", max: 10, hint: "vac.dateHint", missing: "vac.dateBad" },
  { key: "dose_label", label: "vac.dose", max: 100, hint: "vac.doseHint" },
  { key: "facility_name", label: "vac.place", max: 200 },
]} />;

/** How the patient feels, day by day, in their own words and their own number. Nobody watches it, and it says so. */
export function Symptoms() {
  const { t } = useI18n();
  return (
    <OwnEntries type="symptom" path="/symptoms" words="sym" named="symptom_text" fields={[
      { key: "symptom_text", label: "sym.what", max: 300, hint: "sym.whatHint", missing: "sym.whatMissing" },
      { key: "severity", label: "sym.severity", hint: "sym.severityHint",
        options: [["", "sym.severityNone"], ...Array.from({ length: 11 }, (_, n): [string, number] => [String(n), n])] },
      { key: "date", label: "sym.date", max: 10, hint: "vac.dateHint", missing: "vac.dateBad" },
    ]}>
      <div className="card">
        <p>{t("sym.notWatched")}</p>
        <div className="actions"><a className="btn btn-emergency" href="tel:999"><Phone size={18} aria-hidden="true" />{t("emergency.call")}</a>
          <Link className="btn" to="/patient/help">{t("more.help")}</Link></div>
      </div>
    </OwnEntries>
  );
}

/** What the patient knows about their own health with no paper to photograph. An allergy told here is not a verified one: the doctor
 * sees it as told, and no safety check uses it (safety/engine.py NOT_RUN), which the page says. */
export function OwnHistory() {
  const { t } = useI18n();
  return (
    <OwnEntries type="own_history" path="/own-history" words="own" named="history_text" fields={[
      { key: "history_kind", label: "own.kind", missing: "own.kindMissing", options: HISTORY_KINDS.map((k) => [k, `own.k.${k}` as Key]) },
      { key: "history_text", label: "own.what", max: 300, hint: "own.whatHint", missing: "own.whatMissing" },
      { key: "since_text", label: "f.since_text", max: 100, hint: "own.sinceHint" },
    ]}>
      <p className="notice">{t("own.notChecked")}</p>
    </OwnEntries>
  );
}
