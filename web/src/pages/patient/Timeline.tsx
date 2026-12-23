import type { LucideIcon } from "lucide-react";
import { Activity, ArrowDown, ArrowRight, BedDouble, CalendarClock, CalendarDays, ChartColumn, Check, ChevronDown, ClipboardList,
  Clock, DoorOpen, EllipsisVertical, FileText, FlaskConical, HeartPulse, Info, LayoutGrid, MapPin, Pill, Search, SlidersHorizontal, Stethoscope, Syringe,
  TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { Link, useLocation } from "react-router";
import type { DocType, DocumentView, EventType, TimelineEvent } from "../../api/types";
import { byChw, ErrorNote, Loading, markOf, ProvenanceBadge, type Mark } from "../../components/ui";
import { formatDate, formatEventDate, formatNumber, localDigits, toAsciiDigits, useI18n } from "../../i18n/i18n";
import { bn, type Key } from "../../i18n/strings";
import { useLoad, useSession } from "../../session";

type Filter = "all" | Mark;
// the value that names an entry; an entry without one is named by its type
const TITLE_KEYS = ["name_as_written", "test_name", "diagnosis_text", "allergy_text", "value"];
const LOOK: Record<EventType, { icon: LucideIcon; tone: string }> = {
  medication: { icon: Pill, tone: "blue" }, lab_result: { icon: FlaskConical, tone: "green" }, visit: { icon: Stethoscope, tone: "blue" },
  prescription: { icon: FileText, tone: "green" }, allergy: { icon: TriangleAlert, tone: "red" }, vital_reading: { icon: HeartPulse, tone: "purple" },
  diagnosis: { icon: ClipboardList, tone: "blue" }, follow_up: { icon: CalendarClock, tone: "blue" },
  admission: { icon: BedDouble, tone: "blue" }, discharge: { icon: DoorOpen, tone: "green" }, vaccination: { icon: Syringe, tone: "purple" },
};
const MAIN_TYPES: EventType[] = ["medication", "lab_result", "visit", "prescription", "allergy"];
const MORE_TYPES: EventType[] = ["vital_reading", "follow_up", "admission", "discharge", "diagnosis", "vaccination"];
const DOC_AS: Partial<Record<DocType, EventType>> = { prescription: "prescription", lab_report: "lab_result", discharge_summary: "discharge" };
const FIRST = 4; // the patient's page opens with the newest months that hold at least this many entries

/** The heading an item goes under: its month, or only its year when no more is known. */
const groupOf = (e: Item) => e.date.slice(0, "date_precision" in e && e.date_precision === "year" ? 4 : 7);
/** "2026-11" -> "নভেম্বর ২০২৬" / "November 2026", "2021" -> "২০২১" / "2021": the heading of a group. */
const monthLabel = (group: string, lang: "bn" | "en") =>
  localDigits(formatEventDate({ date: group.length === 4 ? `${group}-01-01` : `${group}-01`, date_precision: group.length === 4 ? "year" : "month" }, lang), lang);

/** Text as searched: Bangla digits as ASCII, case, accents' encoding and extra spaces aside. */
const plain = (s: string) => toAsciiDigits(s.normalize("NFC")).toLowerCase();
type Dated = Pick<TimelineEvent, "date" | "recorded_at" | "event_id">;
type Item = TimelineEvent | (Dated & { doc: DocumentView });
/** Newest last: the date, then when it was recorded, then the id, so same-day entries keep one order. */
const byDate = (a: Dated, b: Dated) =>
  a.date.localeCompare(b.date) || a.recorded_at.localeCompare(b.recorded_at) || a.event_id.localeCompare(b.event_id);

/** Today in Bangladesh, as an event date. */
const dhakaDay = (at: string | Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date(at));

/** The date beside the rail: "20 December" over "Sun, 2026", with a "Today" mark. A date known only to its month or year shows no more than that. */
function RailDate({ date, precision }: { date: string; precision: string }) {
  const { t, lang } = useI18n();
  const part = (options: Intl.DateTimeFormatOptions) => localDigits(new Intl.DateTimeFormat(lang === "bn" ? "bn-BD" : "en-GB",
    { ...options, timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`)), lang);
  return (
    <p className="tl-date">
      {precision === "day" && date === dhakaDay(new Date()) && <span className="tl-today">{t("tl.today")}</span>}
      <strong>{part(precision === "day" ? { day: "2-digit", month: "long" } : precision === "month" ? { month: "long" } : { year: "numeric" })}</strong>
      {precision !== "year" && <span className="muted">{precision === "day" && `${part({ weekday: "short" })}, `}{part({ year: "numeric" })}</span>}
    </p>
  );
}

function EventCard({ event, older, docBase, own }: { event: TimelineEvent; older: TimelineEvent[]; docBase: string | null; own: boolean }) {
  const { t, lang } = useI18n();
  const { icon: Icon, tone } = LOOK[event.event_type];
  const { payload } = event;
  const category = t(`tl.${event.event_type}` as Key);
  const titleKey = TITLE_KEYS.find((k) => payload[k]);
  const unitOf = titleKey === "value" ? "value" : payload.result ? "result" : null; // a unit sits beside its number
  const withUnit = (k: string) => (k === unitOf && payload.unit ? `${payload[k]} ${payload.unit}` : payload[k]);
  const rest = Object.keys(payload).filter((k) => k !== titleKey && k !== "facility_name" && !(k === "unit" && unitOf) && payload[k] !== event.date);
  const named = rest.filter((k) => `f.${k}` in bn);
  const internal = rest.filter((k) => !named.includes(k));
  const verified = event.verification_status === "document_verified";
  const [open, OpenIcon]: [Key, LucideIcon] = event.event_type === "prescription" ? ["tl.openPrescription", FileText]
    : event.event_type === "lab_result" ? ["tl.openReport", ChartColumn]
    : event.event_type === "admission" || event.event_type === "discharge" ? ["tl.openDischarge", FileText] : ["tl.open", FileText];
  return (
    <article id={`event-${event.event_id}`} tabIndex={-1} className={`card event ${event.verification_status} tone-${tone}`} aria-labelledby={`ev-${event.event_id}`}>
      <span className="tl-marker" aria-hidden="true">{event.event_type === "medication" && markOf(event) === "staff" && <Check size={14} strokeWidth={3} />}</span>
      <RailDate date={event.date} precision={event.date_precision} />
      <span className="tl-icon" aria-hidden="true"><Icon size={30} /></span>
      <div className="tl-body">
        <ProvenanceBadge value={markOf(event)} chw={byChw(event)} />
        {/* the record's own words, as written; nothing is made up when there is none. Values keep their own digits (owner decision 2026-11-17) */}
        <h3 id={`ev-${event.event_id}`} className="tl-heading">{titleKey ? <bdi>{withUnit(titleKey)}</bdi> : category}</h3>
        <p className="tl-meta muted">
          {titleKey && <span>{category}</span>}
          {payload.facility_name && <span><MapPin size={16} aria-hidden="true" /> <bdi>{payload.facility_name}</bdi></span>}
          {named.map((k) => <span key={k}>{t(`f.${k}` as Key)}: <bdi>{withUnit(k)}</bdi></span>)}
          {event.version > 1 && <span>{t("tl.corrected", { n: formatNumber(event.version, lang) })}</span>}
          {verified && !event.source_document_id && <span>{t("tl.sourceUnavailable")}</span>}
        </p>
        {/* the name goes in the router state, not the address: a URL ends up in logs and history */}
        {own && event.event_type === "medication" && payload.name_as_written && (
          <Link to="/patient/medicines" state={{ query: payload.name_as_written }} aria-describedby={`ev-${event.event_id}`}>{t("med.what")}</Link>)}
      </div>
      {event.source_document_id && docBase && (
        <Link className="tl-open" to={`${docBase}/${event.source_document_id}`} aria-describedby={`ev-${event.event_id}`}>
          <OpenIcon size={18} aria-hidden="true" />{t(open)}<ArrowRight size={18} aria-hidden="true" /></Link>
      )}
      {older.length > 0 && (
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
      )}
      <details className="tl-more">
        <summary><EllipsisVertical size={20} aria-hidden="true" /><span className="sr-only">{t("tl.details")}</span></summary>
        <div className="tl-ids muted">
          {internal.map((k) => <span key={k} className="id-chip">{k}: <bdi>{payload[k]}</bdi></span>)}
          <span className="id-chip">{t("tl.eventId")} <bdi>{event.event_id}</bdi></span>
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
    <article className="card event waiting tone-warn" aria-labelledby={`doc-${doc.id}`}>
      <span className="tl-marker" aria-hidden="true" />
      <RailDate date={date} precision="day" />
      <span className="tl-icon" aria-hidden="true"><FileText size={30} /></span>
      <div className="tl-body">
        <span className="badge badge-waiting"><Clock size={16} aria-hidden="true" />{t("tl.badgeWaiting")}</span>
        <h3 id={`doc-${doc.id}`} className="tl-heading">{t("tl.newDoc", { type: t(`doc.${doc.doc_type}`) })}</h3>
        <p className="tl-meta muted">{t(reading ? "tl.docReading" : doc.status === "needs_review" ? "tl.docReview" : "tl.docFailed")}</p>
      </div>
      {reading ? <span className="tl-open"><Clock size={18} aria-hidden="true" />{t("tl.waiting")}</span>
        : <Link className="tl-open" to={`/patient/documents/${doc.id}`} aria-describedby={`doc-${doc.id}`}>
            <Clock size={18} aria-hidden="true" />{t("tl.checkNow")}<ArrowRight size={18} aria-hidden="true" /></Link>}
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
 * and opens older months on request; everyone else sees the whole verified timeline at once. */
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
  const [more, setMore] = useState(false);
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
  const superseded = new Set(all.map((e) => e.supersedes).filter(Boolean));
  const history = (e: TimelineEvent): TimelineEvent[] => {
    const chain: TimelineEvent[] = [];
    for (let prev = all.find((x) => x.event_id === e.supersedes); prev; prev = all.find((x) => x.event_id === prev!.supersedes)) chain.push(prev);
    return chain;
  };
  const current = all.filter((e) => !superseded.has(e.event_id));
  const words = plain(search).split(/\s+/).filter(Boolean);
  // every word must be on the card: its type, date or values as written (never internal codes), or start one of its ids.
  // A number must start a number, so "5 December" is not the 15th; 4 characters for an id, as any digit is in some id.
  const found = (said: string[], date: string, refs: string[], date_precision: TimelineEvent["date_precision"] = "day") => {
    const text = plain([...said, formatEventDate({ date, date_precision }, lang), date_precision === "day" ? date : ""].join(" "));
    const ids = refs.map(plain);
    return words.every((w) => (/^\d+$/.test(w) ? new RegExp(`(^|\\D)${w}`).test(text) : text.includes(w))
      || (w.length >= 4 && ids.some((id) => id.startsWith(w))));
  };
  const entries = current.filter((e) => (filter === "all" || markOf(e) === filter) && (type === "all" || e.event_type === type)
    && found([t(`tl.${e.event_type}` as Key), ...Object.values(e.payload)], e.date, [e.event_id, e.source_document_id ?? ""], e.date_precision));
  const waiting = (docs.data ?? []).filter((d) => d.status !== "verified" && d.status !== "rejected")
    .map((doc) => ({ doc, event_id: doc.id, date: dhakaDay(doc.created_at), recorded_at: doc.created_at }));
  const items: Item[] = [...entries, ...waiting.filter(({ doc, date }) => filter === "all" && (type === "all" || DOC_AS[doc.doc_type] === type)
    && found([t(`doc.${doc.doc_type}`), t("tl.badgeWaiting")], date, [doc.id]))];
  items.sort((a, b) => (sort === "newest" ? byDate(b, a) : byDate(a, b)));
  const months = [...new Set(items.map(groupOf))];
  const inMonth = (m: string) => items.filter((e) => groupOf(e) === m);
  // looking for something, or arriving at one event: nothing stays folded away
  let open = months.length;
  if (own && !hash && !words.length && filter === "all" && type === "all") {
    for (let n = 0, i = (open = 0); i < months.length && n < FIRST; i++, open++) n += inMonth(months[i]).length;
    open = Math.min(open + extra, months.length);
  }
  const next = months[open];
  const showNext = () => {
    flushSync(() => setExtra(extra + 1)); // the button is gone after this, so focus moves to the month it opened
    document.getElementById(`m-${next}`)?.focus();
  };
  const moreActive = filter !== "all" || (type !== "all" && MORE_TYPES.includes(type)); // a filter in use is never hidden
  const typeChip = (f: "all" | EventType) => {
    const Icon = f === "all" ? LayoutGrid : LOOK[f].icon;
    return (
      <label key={f}>
        <input type="radio" name="event-type" value={f} checked={type === f} onChange={() => setType(f)} />
        <Icon size={20} aria-hidden="true" />{t(f === "all" ? "tl.all" : `tl.${f}` as Key)}
      </label>
    );
  };

  return (
    <div className="tl">
      {title && <h1 className="tl-h1"><Activity size={34} aria-hidden="true" />{t("tl.heading")}</h1>}
      {own && <p className="muted">{t("tl.intro")}</p>}
      <div className="tl-toolbar">
        <div className="tl-search">
          <Search size={22} aria-hidden="true" />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("tl.searchHint")} aria-label={t("tl.search")} />
        </div>
        <div className="tl-sort">
          <SlidersHorizontal size={20} aria-hidden="true" />
          <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label={t("tl.sort")}>
            <option value="newest">{t("tl.newest")}</option>
            <option value="oldest">{t("tl.oldest")}</option>
          </select>
          <ChevronDown size={18} aria-hidden="true" />
        </div>
      </div>
      <fieldset className="segmented chips tl-chips">
        <legend className="sr-only">{t("tl.type")}</legend>
        {(["all", ...MAIN_TYPES] as const).map(typeChip)}
        <button type="button" className="tl-more-btn" aria-expanded={more || moreActive} disabled={moreActive} onClick={() => setMore(!more)}>
          {t("tl.more")}<ChevronDown size={18} aria-hidden="true" /></button>
        {(more || moreActive) && MORE_TYPES.map(typeChip)}
      </fieldset>
      {(more || moreActive) && (
        <fieldset className="segmented chips tl-chips">
          <legend className="sr-only">{t("tl.filter")}</legend>
          {(["all", "staff", "patient", "patient_reported"] as const).map((f) => (
            <label key={f}>
              <input type="radio" name="provenance" value={f} checked={filter === f} onChange={() => setFilter(f)} />
              {t(f === "all" ? "tl.all" : f === "patient_reported" ? "tl.reported" : `prov.${f}`)}
            </label>
          ))}
        </fieldset>
      )}
      {loading ? <Loading lines={3} /> : <><ErrorNote error={events.error} onRetry={events.reload} />
        {!events.error && <ErrorNote error={docs.error} onRetry={docs.reload} />}</>}
      {/* empty never means healthy: it only says no records are here yet */}
      {!loading && !events.error && !docs.error && current.length + waiting.length === 0 && <p className="muted">{t("tl.empty")}</p>}
      {!loading && current.length + waiting.length > 0 && items.length === 0 && (
        <p className="muted">{t("tl.noMatch")} <button type="button" className="btn-link" onClick={() => { setFilter("all"); setType("all"); setSearch(""); }}>
          {t("tl.clearFilters")}</button></p>
      )}
      {!loading && months.slice(0, open).map((m) => (
        <section key={m} className="tl-month" aria-labelledby={`m-${m}`}>
          <h2 id={`m-${m}`} className="tl-month-title" tabIndex={-1}>{monthLabel(m, lang)}</h2>
          <div className="tl-rail">
            {inMonth(m).map((e) => ("doc" in e ? <WaitingCard key={e.event_id} doc={e.doc} date={e.date} />
              : <EventCard key={e.event_id} event={e} older={history(e)} docBase={docBase} own={own} />))}
          </div>
        </section>
      ))}
      {!loading && next && (
        <section className="tl-month">
          <div className="tl-next">
            <h2 className="tl-month-title"><CalendarDays size={24} aria-hidden="true" />{monthLabel(next, lang)}</h2>
            <button type="button" className="tl-next-btn" onClick={showNext}>{t(sort === "newest" ? "tl.older" : "tl.newer")}<ArrowDown size={18} aria-hidden="true" /></button>
          </div>
          <p className="tl-note"><Info size={22} aria-hidden="true" />{t("tl.foldedNote", { n: formatNumber(months.length - open, lang) })}</p>
        </section>
      )}
    </div>
  );
}
