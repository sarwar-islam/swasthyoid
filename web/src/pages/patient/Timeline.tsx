import type { LucideIcon } from "lucide-react";
import { ArrowDown, ArrowRight, BedDouble, CalendarClock, ChartColumn, ClipboardList, Clock, DoorOpen, EllipsisVertical, FileText,
  FlaskConical, HeartPulse, LayoutGrid, MapPin, NotebookPen, Pill, Search, SlidersHorizontal, Stethoscope, Syringe, TriangleAlert, UserRound } from "lucide-react";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { Link, useLocation } from "react-router";
import type { DocType, DocumentView, EventType, HistoryKind, TimelineEvent } from "../../api/types";
import { BoatMark, Water } from "../../components/River";
import { byChw, ErrorNote, Loading, markOf, ProvenanceBadge, type Mark } from "../../components/ui";
import { hasWord, formatDate, formatEventDate, formatNumber, localDigits, partFromDayFirst, toAsciiDigits, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { useLoad, useSession } from "../../session";

type Filter = "all" | Mark;
// the value that names an entry; an entry without one is named by its type
const TITLE_KEYS = ["name_as_written", "test_name", "diagnosis_text", "allergy_text", "symptom_text", "history_text", "value"];
export const LOOK: Record<EventType, LucideIcon> = {
  medication: Pill, lab_result: FlaskConical, visit: Stethoscope, prescription: FileText, allergy: TriangleAlert, vital_reading: HeartPulse,
  diagnosis: ClipboardList, follow_up: CalendarClock, admission: BedDouble, discharge: DoorOpen, vaccination: Syringe,
  symptom: NotebookPen, own_history: UserRound,
};
const TYPES: EventType[] = ["medication", "lab_result", "visit", "prescription", "allergy", "vital_reading", "follow_up", "admission",
  "discharge", "diagnosis", "vaccination", "symptom", "own_history"];
export const HISTORY_KINDS: HistoryKind[] = ["allergy", "condition", "operation", "medicine", "family"];
/** What an entry is, in words: its type, or for an own history entry what the patient said it is. */
export const kindKey = (e: Pick<TimelineEvent, "event_type" | "payload">) =>
  (HISTORY_KINDS.includes(e.payload.history_kind as HistoryKind) ? `own.k.${e.payload.history_kind}` : `tl.${e.event_type}`) as Key;
const DOC_AS: Partial<Record<DocType, EventType>> = { prescription: "prescription", lab_report: "lab_result", discharge_summary: "discharge" };
/** The part of a date that is known: "2026-11-08", "2026-11" or "2026". */
const known = (d: Pick<TimelineEvent, "date" | "date_precision">) => d.date.slice(0, { day: 10, month: 7, year: 4 }[d.date_precision]);
const ENDS = ["from", "to"] as const;
const FIRST = 4; // the patient's page opens with the newest months that hold at least this many entries

/** The heading an item goes under: its month, or only its year when no more is known. */
const groupOf = (e: Item) => e.date.slice(0, "date_precision" in e && e.date_precision === "year" ? 4 : 7);
/** "2026-11" -> "নভেম্বর ২০২৬" / "November 2026", "2021" -> "২০২১" / "2021": the heading of a group. */
const monthLabel = (group: string, lang: "bn" | "en") =>
  localDigits(formatEventDate({ date: group.length === 4 ? `${group}-01-01` : `${group}-01`, date_precision: group.length === 4 ? "year" : "month" }, lang), lang);

/** Text as searched: Bangla digits as ASCII, case, accents' encoding and extra spaces aside. */
const plain = (s: string) => toAsciiDigits(s.normalize("NFC")).toLowerCase();
type Dated = Pick<TimelineEvent, "date" | "recorded_at" | "event_id">;
type Item = Shown | (Dated & { doc: DocumentView });
/** Newest last: the date, then when it was recorded, then the id, so same-day entries keep one order. */
export const byDate = (a: Dated, b: Dated) =>
  a.date.localeCompare(b.date) || a.recorded_at.localeCompare(b.recorded_at) || a.event_id.localeCompare(b.event_id);
/** The entries as they stand now: a corrected one is there once, in its latest version. */
export const currentOf = (all: TimelineEvent[]) => {
  const superseded = new Set(all.map((e) => e.supersedes));
  return all.filter((e) => !superseded.has(e.event_id));
};

/** The value that names an entry, and the one its unit belongs to (a unit sits beside its number). */
function valuesOf({ payload }: TimelineEvent) {
  const titleKey = TITLE_KEYS.find((k) => payload[k]);
  const unitOf = titleKey === "value" ? "value" : payload.result ? "result" : null;
  return { titleKey, unitOf, withUnit: (k: string) => (k === unitOf && payload.unit ? `${payload[k]} ${payload.unit}` : payload[k]) };
}
/** An entry's name in the record's own words; null when it has none. */
export const titleOf = (e: TimelineEvent) => {
  const { titleKey, withUnit } = valuesOf(e);
  return titleKey ? withUnit(titleKey) : null;
};

/** An entry, or a paper with everything read from it: `paper` is its name, `parts` what stands on it. */
export type Shown = TimelineEvent & { paper?: Key; parts?: TimelineEvent[] };
/** One paper, one card: the entries that came from the same document stand together (they stay separate entries in the record,
 * as reminders and safety checks read them one by one). A document with a single entry is that entry. */
export const papersOf = (events: TimelineEvent[]): Shown[] => {
  const byDoc = new Map<string, TimelineEvent[]>();
  for (const e of events) byDoc.set(e.source_document_id ?? `-${e.event_id}`, [...(byDoc.get(e.source_document_id ?? `-${e.event_id}`) ?? []), e]);
  return [...byDoc.values()].map((all) => {
    if (all.length === 1) return all[0];
    const parts = all.sort((a, b) => a.recorded_at.localeCompare(b.recorded_at)); // as they stand on the paper
    const own = parts.find((e) => e.event_type === "prescription" || e.event_type === "discharge");
    if (own) return { ...own, paper: own.event_type === "prescription" ? "tl.prescription" : "doc.discharge_summary", parts: parts.filter((e) => e !== own) };
    return { ...parts[0], paper: parts.some((e) => e.event_type === "lab_result") ? "doc.lab_report" : "doc.other", parts };
  });
};

/** Today in Bangladesh, as an event date. */
export const dhakaDay = (at: string | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date(at));

/** The date line: "20 December 2026, Sun", with a "Today" mark. A date known only to its month or year shows no more than that. */
function DateLine({ date, precision }: { date: string; precision: string }) {
  const { t, lang } = useI18n();
  const part = (options: Intl.DateTimeFormatOptions) => localDigits(new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB",
    { ...options, timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`)), lang);
  return (
    <p className="tl-date">
      {precision === "day" && date === dhakaDay(new Date()) && <span className="tl-today">{t("tl.today")}</span>}
      {part(precision === "day" ? { day: "numeric", month: "long", year: "numeric" } : precision === "month" ? { month: "long", year: "numeric" } : { year: "numeric" })}
      {precision === "day" && `, ${part({ weekday: "short" })}`}
    </p>
  );
}

/** What an entry says besides its name: the values the paper or the patient gave, as written. */
function useFacts(event: TimelineEvent) {
  const { t, lang } = useI18n();
  const { payload } = event;
  const { titleKey, unitOf, withUnit } = valuesOf(event);
  const rest = Object.keys(payload).filter((k) => k !== titleKey && k !== "facility_name" && k !== "history_kind" && !(k === "unit" && unitOf) && payload[k] !== event.date);
  const named = rest.filter((k) => hasWord(`f.${k}`));
  return {
    internal: rest.filter((k) => !named.includes(k)),
    facts: <>
      {payload.facility_name && <span><MapPin size={16} aria-hidden="true" /> <bdi>{payload.facility_name}</bdi></span>}
      {named.map((k) => <span key={k}>{t(`f.${k}` as Key)}: <bdi>{withUnit(k)}</bdi></span>)}
      {event.event_type === "own_history" && <span>{t("own.dateIsTold")}</span>}
      {event.version > 1 && <span>{t("tl.corrected", { n: formatNumber(event.version, lang) })}</span>}
    </>,
  };
}

/** "What is this medicine / test?", on the patient's own page. */
function WhatIsIt({ event }: { event: TimelineEvent }) {
  const { t } = useI18n();
  const { payload } = event;
  // the name goes in the router state, not the address: a URL ends up in logs and history
  return <>
    {event.event_type === "medication" && payload.name_as_written && (
      <Link className="tl-open" to="/patient/medicines" state={{ query: payload.name_as_written }} aria-describedby={`ev-${event.event_id}`}>{t("med.what")}</Link>)}
    {event.event_type === "lab_result" && payload.test_name && (
      <Link className="tl-open" to="/patient/lab-tests" state={{ query: payload.test_name }} aria-describedby={`ev-${event.event_id}`}>{t("lt.what")}</Link>)}
  </>;
}

function Older({ older }: { older: TimelineEvent[] }) {
  const { t, lang } = useI18n();
  return older.length === 0 ? null : (
    <details className="tl-history">
      <summary>{t("tl.history")}</summary>
      <ul className="list">
        {older.map((o) => (
          <li key={o.event_id} className="muted">
            {formatDate(o.recorded_at, lang)}: <bdi>{Object.values(o.payload).join(", ")}</bdi>
          </li>
        ))}
      </ul>
    </details>
  );
}

const chipsOf = (internal: string[], { payload }: TimelineEvent) =>
  internal.map((k) => <span key={k} className="id-chip">{k}: <bdi>{payload[k]}</bdi></span>);

/** One medicine, test or date of a paper, on the paper's card. */
function PaperPart({ event, older, day, own }: { event: TimelineEvent; older: TimelineEvent[]; day: string; own: boolean }) {
  const { t, lang } = useI18n();
  const Icon = LOOK[event.event_type];
  const title = titleOf(event);
  const { facts, internal } = useFacts(event);
  return (
    <li id={`event-${event.event_id}`} tabIndex={-1} className="tl-part">
      <Icon size={20} aria-hidden="true" />
      <div>
        <h4 id={`ev-${event.event_id}`}>{title ? <bdi>{title}</bdi> : t(kindKey(event))}</h4>
        <p className="tl-meta">
          {title && event.event_type === "allergy" && <span>{t(kindKey(event))}</span>}
          {event.date !== day && <span>{formatEventDate(event, lang)}</span>}
          {facts}
        </p>
        {own && <WhatIsIt event={event} />}
        <Older older={older} />
        {internal.length > 0 && <div className="tl-ids muted">{chipsOf(internal, event)}</div>}
      </div>
    </li>
  );
}

function EventCard({ event, olderOf, docBase, own }: { event: Shown; olderOf: (e: TimelineEvent) => TimelineEvent[]; docBase: string | null; own: boolean }) {
  const { t } = useI18n();
  const Icon = event.paper ? FileText : LOOK[event.event_type];
  const { paper, parts = [] } = event;
  const headless = parts.some((p) => p.event_id === event.event_id); // a lab report has no entry of its own, only its tests
  const id = headless ? `paper-${event.source_document_id}` : event.event_id;
  const category = t(paper ?? kindKey(event));
  const title = paper ? null : titleOf(event);
  const { facts, internal } = useFacts(event);
  const verified = event.verification_status === "document_verified";
  const [open, OpenIcon]: [Key, LucideIcon] = event.event_type === "prescription" ? ["tl.openPrescription", FileText]
    : event.event_type === "lab_result" ? ["tl.openReport", ChartColumn]
    : event.event_type === "admission" || event.event_type === "discharge" ? ["tl.openDischarge", FileText] : ["tl.open", FileText];
  return (
    <article id={headless ? id : `event-${id}`} tabIndex={-1} className={`card event ${markOf(event)}${event.source_document_id ? " sheet" : ""}`} aria-labelledby={`ev-${id}`}>
      <span className="tl-icon" aria-hidden="true"><Icon size={24} /></span>
      <DateLine date={event.date} precision={event.date_precision} />
      {/* the record's own words, as written; nothing is made up when there is none. Values keep their own digits (owner decision 2026-11-17) */}
      <h3 id={`ev-${id}`} className="tl-heading">{title ? <bdi>{title}</bdi> : category}</h3>
      <p className="tl-meta">
        {title && <span>{category}</span>}
        {!headless && facts}
        {verified && !event.source_document_id && <span>{t("tl.sourceUnavailable")}</span>}
      </p>
      <ProvenanceBadge value={markOf(event)} chw={byChw(event)} />
      {parts.length > 0 && (
        <ul className="tl-parts">
          {parts.map((p) => <PaperPart key={p.event_id} event={p} older={olderOf(p)} day={event.date} own={own} />)}
        </ul>
      )}
      <div className="tl-links">
        {event.source_document_id && docBase && (
          <Link className="tl-open" to={`${docBase}/${event.source_document_id}`} aria-describedby={`ev-${id}`}>
            <OpenIcon size={18} aria-hidden="true" />{t(open)}</Link>
        )}
        {own && !paper && <WhatIsIt event={event} />}
      </div>
      {!headless && <Older older={olderOf(event)} />}
      <details className="tl-more">
        <summary><EllipsisVertical size={20} aria-hidden="true" /><span className="sr-only">{t("tl.details")}</span></summary>
        <div className="tl-ids muted">
          {!headless && chipsOf(internal, event)}
          {(headless ? parts : [event, ...parts]).map((e) => <span key={e.event_id} className="id-chip">{t("tl.eventId")} <bdi>{e.event_id}</bdi></span>)}
          {event.source_document_id && <span className="id-chip">{t("tl.docId")} <bdi>{event.source_document_id}</bdi></span>}
        </div>
      </details>
    </article>
  );
}

/** A document the patient sent that is not verified yet: its type and state only, never what was read from it (that is no event). */
function WaitingCard({ doc, date }: { doc: DocumentView; date: string }) {
  const { t } = useI18n();
  const reading = doc.status === "uploaded" || doc.status === "extracting";
  return (
    <article className="card event waiting sheet" aria-labelledby={`doc-${doc.id}`}>
      <BoatMark width={74} className="tl-boat" />
      <DateLine date={date} precision="day" />
      <h3 id={`doc-${doc.id}`} className="tl-heading">{t("tl.newDoc", { type: t(`doc.${doc.doc_type}`) })}</h3>
      <span className="badge badge-waiting"><Clock size={18} aria-hidden="true" />{t("tl.badgeWaiting")}</span>
      <p className="tl-meta">{t(reading ? "tl.docReading" : doc.status === "needs_review" ? "tl.docReview" : "tl.docFailed")}</p>
      {!reading && <Link className="btn btn-primary" to={`/patient/documents/${doc.id}`} aria-describedby={`doc-${doc.id}`}>
        {t("tl.checkNow")}<ArrowRight size={20} aria-hidden="true" /></Link>}
    </article>
  );
}

/** M4: the patient's own timeline. Corrections are new events (invariant 5): a corrected event shows its latest version, with
 * the earlier ones under "correction history". Patient-reported entries are always labelled and can be filtered on their own. */
export function Timeline() {
  const { claims } = useSession();
  return <TimelineView patientId={claims?.sub ?? ""} docBase="/patient/documents" title own />;
}

/** A timeline for any portal. `docBase` null hides source links (the viewer may not see documents). The event named in the URL
 * hash (a summary citation) is scrolled to and focused. `own`: the patient's page also shows their unverified documents as waiting,
 * and opens older months on request; everyone else sees the whole verified timeline at once. A doctor starts with the filters open. */
export function TimelineView({ patientId, docBase, title = false, own = false }:
  { patientId: string; docBase: string | null; title?: boolean; own?: boolean }) {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const events = useLoad(() => api.request<TimelineEvent[]>("GET", `/patients/${patientId}/timeline`), [patientId]);
  const docs = useLoad(() => (own ? api.request<DocumentView[]>("GET", `/patients/${patientId}/documents`) : Promise.resolve([])), [patientId, own]);
  const loading = events.loading || docs.loading;
  const [filter, setFilter] = useState<Filter>("all");
  const [type, setType] = useState<"all" | EventType>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest">("newest");
  const [range, setRange] = useState({ from: "", to: "" });
  const [typing, setTyping] = useState<string | null>(null); // no complaint about a date while it is being typed
  const [more, setMore] = useState(!own && !title);
  const [extra, setExtra] = useState(0);
  const { hash } = useLocation();
  useEffect(() => {
    const target = hash && document.getElementById(hash.slice(1));
    if (target) {
      target.scrollIntoView?.({ block: "center" });
      target.focus();
    }
  }, [hash, loading]);

  const all = events.data ?? [];
  const history = (e: TimelineEvent): TimelineEvent[] => {
    const chain: TimelineEvent[] = [];
    for (let prev = all.find((x) => x.event_id === e.supersedes); prev; prev = all.find((x) => x.event_id === prev!.supersedes)) chain.push(prev);
    return chain;
  };
  const current = currentOf(all);
  const words = plain(search).split(/\s+/).filter(Boolean);
  // every word must be on the card: its type, date or values as written (never internal codes), or start one of its ids.
  // A number must start a number, so "5 December" is not the 15th; 4 characters for an id, as any digit is in some id.
  const found = (said: string[], date: string, refs: string[], date_precision: TimelineEvent["date_precision"] = "day") => {
    const text = plain([...said, formatEventDate({ date, date_precision }, lang), date_precision === "day" ? date : ""].join(" "));
    const ids = refs.map(plain);
    return words.every((w) => (/^\d+$/.test(w) ? new RegExp(`(^|\\D)${w}`).test(text) : text.includes(w))
      || (w.length >= 4 && ids.some((id) => id.startsWith(w))));
  };
  const [from, to] = ENDS.map((k) => partFromDayFirst(range[k])).map((d) => d && known(d));
  // compared as far as both dates are known, so an entry known only to its month is in when a part of that month is
  const inRange = (day: string) => (!from || day.slice(0, from.length) >= from.slice(0, day.length)) && (!to || day.slice(0, to.length) <= to.slice(0, day.length));
  const matches = (e: TimelineEvent) => inRange(known(e)) && (filter === "all" || markOf(e) === filter) && (type === "all" || e.event_type === type)
    && found([t(`tl.${e.event_type}` as Key), ...Object.values(e.payload)], e.date, [e.event_id, e.source_document_id ?? ""], e.date_precision);
  // a paper is shown whole when anything on it is looked for: half a prescription would look like all of it
  const entries = papersOf(current).filter((e) => matches(e) || e.parts?.some(matches));
  const waiting = (docs.data ?? []).filter((d) => d.status !== "verified" && d.status !== "rejected")
    .map((doc) => ({ doc, event_id: doc.id, date: dhakaDay(doc.created_at), recorded_at: doc.created_at }));
  const items: Item[] = [...entries, ...waiting.filter(({ doc, date }) => inRange(date) && filter === "all" && (type === "all" || DOC_AS[doc.doc_type] === type)
    && found([t(`doc.${doc.doc_type}`), t("tl.badgeWaiting")], date, [doc.id]))];
  items.sort((a, b) => (sort === "newest" ? byDate(b, a) : byDate(a, b)));
  const months = [...new Set(items.map(groupOf))];
  const inMonth = (m: string) => items.filter((e) => groupOf(e) === m);
  // looking for something, or arriving at one event: nothing stays folded away
  let open = months.length;
  if (own && !hash && !words.length && filter === "all" && type === "all" && !from && !to) {
    for (let n = 0, i = (open = 0); i < months.length && n < FIRST; i++, open++) n += inMonth(months[i]).length;
    open = Math.min(open + extra, months.length);
  }
  const next = months[open];
  const showNext = () => {
    flushSync(() => setExtra(extra + 1)); // the button is gone after this, so focus moves to the month it opened
    document.getElementById(`m-${next}`)?.focus();
  };
  const said = { all: "tl.all", staff: "prov.staff", patient: "prov.patient", patient_reported: "tl.reported" } as const;
  const inUse = [type !== "all" && t(`tl.${type}` as Key), filter !== "all" && t(said[filter]),
    from && `${t("tl.from")} ${range.from.trim()}`, to && `${t("tl.to")} ${range.to.trim()}`].filter(Boolean);
  const clear = <button type="button" className="btn-link" onClick={() => { setFilter("all"); setType("all"); setSearch(""); setRange({ from: "", to: "" }); }}>{t("tl.clearFilters")}</button>;
  const typeChip = (f: "all" | EventType) => {
    const Icon = f === "all" ? LayoutGrid : LOOK[f];
    return (
      <label key={f}>
        <input type="radio" name="event-type" value={f} checked={type === f} onChange={() => setType(f)} />
        <Icon size={20} aria-hidden="true" />{t(f === "all" ? "tl.all" : `tl.${f}` as Key)}
      </label>
    );
  };

  return (
    <div>
      {title && <h1>{t("tl.heading")}</h1>}
      <div className="tl-find">
        <div className="tl-search">
          <Search size={20} aria-hidden="true" />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("tl.searchHint")} aria-label={t("tl.search")} />
        </div>
        <button type="button" aria-expanded={more} onClick={() => setMore(!more)}><SlidersHorizontal size={20} aria-hidden="true" />{t("tl.more")}</button>
      </div>
      {more && (
        <div className="tl-panel">
          <fieldset className="segmented chips tl-chips">
            <legend>{t("tl.type")}</legend>
            {(["all", ...TYPES] as const).map(typeChip)}
          </fieldset>
          <fieldset className="segmented chips tl-chips">
            <legend>{t("tl.filter")}</legend>
            {(["all", "staff", "patient", "patient_reported"] as const).map((f) => (
              <label key={f}>
                <input type="radio" name="provenance" value={f} checked={filter === f} onChange={() => setFilter(f)} />
                {t(said[f])}
              </label>
            ))}
          </fieldset>
          <div className="tl-range">
            {ENDS.map((k) => {
              const bad = !!range[k].trim() && typing !== k && !partFromDayFirst(range[k]);
              return (
                <div key={k} className="field">
                  <label htmlFor={`tl-${k}`}>{t(`tl.${k}`)}</label>
                  <input id={`tl-${k}`} value={range[k]} maxLength={10} autoComplete="off" aria-invalid={bad} aria-describedby={bad ? `tl-${k}-bad` : "tl-range-hint"}
                    onFocus={() => setTyping(k)} onBlur={() => setTyping(null)} onChange={(e) => setRange({ ...range, [k]: e.target.value })} />
                  {bad && <p id={`tl-${k}-bad`} className="error-note" role="alert">{t("tl.dateBad")}</p>}
                </div>
              );
            })}
            <span id="tl-range-hint" className="hint">{t("tl.rangeHint")}</span>
          </div>
          <div className="field">
            <label htmlFor="tl-sort">{t("tl.sort")}</label>
            <select id="tl-sort" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
              <option value="newest">{t("tl.newest")}</option>
              <option value="oldest">{t("tl.oldest")}</option>
            </select>
          </div>
        </div>
      )}
      {/* a filter in use is always said, also with the panel closed: a short list never looks like the whole record */}
      {!more && inUse.length > 0 && items.length > 0 && <p>{t("tl.filter")}: <strong>{inUse.join(" · ")}</strong> {clear}</p>}
      {loading ? <Loading lines={3} /> : <><ErrorNote error={events.error} onRetry={events.reload} />
        {!events.error && <ErrorNote error={docs.error} onRetry={docs.reload} />}</>}
      {/* empty never means healthy: it only says no records are here yet */}
      {!loading && !events.error && !docs.error && current.length + waiting.length === 0 && <p className="muted">{t("tl.empty")}</p>}
      {!loading && current.length + waiting.length > 0 && items.length === 0 && (
        <p className="muted">{t("tl.noMatch")} {clear}</p>
      )}
      {!loading && months.length > 0 && (
        <div className="tl-river">
          <Water />
          {months.slice(0, open).map((m) => (
            <section key={m} className="tl-month" aria-labelledby={`m-${m}`}>
              <h2 id={`m-${m}`} className="tl-month-title" tabIndex={-1}>{monthLabel(m, lang)}</h2>
              <div className="tl-rail">
                {inMonth(m).map((e) => ("doc" in e ? <WaitingCard key={e.event_id} doc={e.doc} date={e.date} />
                  : <EventCard key={e.event_id} event={e} olderOf={history} docBase={docBase} own={own} />))}
              </div>
            </section>
          ))}
          {next && (
            <section className="tl-month" aria-labelledby="tl-folded">
              <h2 id="tl-folded" className="tl-month-title">{monthLabel(next, lang)}</h2>
              <div className="tl-next">
                <button type="button" onClick={showNext}>{t(sort === "newest" ? "tl.older" : "tl.newer")}<ArrowDown size={20} aria-hidden="true" /></button>
                <p>{t("tl.foldedNote", { n: formatNumber(months.length - open, lang) })}</p>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
