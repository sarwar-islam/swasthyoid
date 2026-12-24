import { AlertTriangle, ChevronLeft, ChevronRight, EyeOff, HelpCircle, MinusCircle, Pencil, Plus, RotateCw, Search, Trash2,
  Undo2, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Client } from "../../api/client";
import type { AttributeStatus, DocumentView, ExtractionResponse, Reading, ReadingAttribute, ReadingItem, ReadingStatus } from "../../api/types";
import { ConfirmDialog, ErrorNote } from "../../components/ui";
import { formatNumber, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { useSession } from "../../session";
import { PageImage } from "./Document";

/** Known categories in page order; anything else the AI found is kept and shown under "other" (capture/reading_categories). */
const CATEGORIES = ["date", "doctor", "facility", "patient", "symptom", "diagnosis", "medication", "investigation", "advice",
  "follow_up", "allergy", "other"] as const;
const MEDICATION_ATTRIBUTES = ["dose", "quantity", "frequency", "duration", "route", "timing", "food_instruction", "special_instruction"];
const ITEM_STATUSES: ReadingStatus[] = ["present", "illegible", "ambiguous", "conflicting"];
const ATTRIBUTE_STATUSES: AttributeStatus[] = ["present", "not_mentioned", "illegible", "ambiguous", "conflicting", "not_applicable"];
const UNCLEAR: AttributeStatus[] = ["illegible", "ambiguous", "conflicting"];
const NOT_WRITTEN: ReadingAttribute = { original_text: null, normalized: null, status: "not_mentioned" };
const group = (category: string) => ((CATEGORIES as readonly string[]).includes(category) ? category : "other");
const attributesOf = (item: ReadingItem) => (item.category === "medication"
  ? [...MEDICATION_ATTRIBUTES, ...Object.keys(item.attributes).filter((a) => !MEDICATION_ATTRIBUTES.includes(a))]
  : Object.keys(item.attributes));
const unclear = (item: ReadingItem) => UNCLEAR.includes(item.status) || Object.values(item.attributes).some((a) => UNCLEAR.includes(a.status));

/** ticks: the number attributes the patient matched with the paper; a medicine is checked only when all of them are. */
type Row = ReadingItem & { checked: boolean; ticks: string[] };
const NUMBER_ATTRIBUTES = ["dose", "quantity", "frequency", "duration"];
/** A medicine's attributes written with a digit (any script). A misread digit looks right, so each is matched on its own. */
const numbersOf = (item: ReadingItem) => (item.category === "medication"
  ? NUMBER_ATTRIBUTES.filter((a) => /\p{Nd}/u.test(item.attributes[a]?.original_text ?? "")) : []);
const unmatched = (row: Row) => numbersOf(row).filter((a) => !row.ticks.includes(a));
/** How many places of an item two readers read differently and the patient has not settled yet. */
const conflicts = (item: ReadingItem) => [item, ...Object.values(item.attributes)].filter((v) => v.second !== undefined).length;
/** The row after an edit: a number that changed must be matched again, and an unmatched number unchecks the medicine. */
function settle(next: Row, before: Row): Row {
  const row = { ...next, ticks: next.ticks.filter((a) => next.attributes[a]?.original_text === before.attributes[a]?.original_text) };
  return { ...row, checked: row.checked && unmatched(row).length === 0 && conflicts(row) === 0 };
}
type Filter = "all" | "medication" | "review";
type Focus = { id: string; page: number; box: number[] | null; name: string };

const ICONS: Partial<Record<AttributeStatus, typeof MinusCircle>> = {
  not_mentioned: MinusCircle, not_applicable: MinusCircle, illegible: EyeOff, ambiguous: HelpCircle, conflicting: AlertTriangle };

/** A status in words and an icon, never colour alone; "not mentioned" is muted and never reads as "no" (rule 3). */
function StatusBadge({ status }: { status: AttributeStatus }) {
  const { t } = useI18n();
  const Icon = ICONS[status];
  if (!Icon) return null; // present: nothing to flag
  return <span className={`badge st-${UNCLEAR.includes(status) ? "unclear" : "muted"}`}><Icon size={14} aria-hidden="true" />{t(`reading.st.${status}` as Key)}</span>;
}

/** Rule 1: an item ticked by the patient is "checked by you", never "approved". */
function ItemBadge({ row }: { row: Row }) {
  const { t } = useI18n();
  const kind = row.checked ? "checked" : unclear(row) ? "unclear" : "review";
  return <span className={`badge item-${kind}`}>{t(`reading.b.${kind}` as Key)}</span>;
}

/** Two readers read a place differently: both texts, side by side and equal, and the patient says which one is on the paper. */
function Choose({ of, ours, second, onPick }: { of: string; ours: string | null; second: string | null; onPick: (text: string | null) => void }) {
  const { t } = useI18n();
  return (
    <div className="choose" role="group" aria-label={t("reading.two.of", { name: of })}>
      <p className="hint">{t("reading.two.ask")}</p>
      {[ours, second].map((text, i) => <button key={i} type="button" onClick={() => onPick(text)}>{text ?? t("reading.two.nothing")}</button>)}
    </div>
  );
}

/** The written words of one item, attribute by attribute: a compact card body, not a form. With onTicks, each number of a
 * medicine has its own "same on the paper" tick; with onPick, a place two readers read differently is settled here. */
function ItemFacts({ item, ticks = [], onTicks, onPick }: { item: ReadingItem; ticks?: string[]; onTicks?: (ticks: string[]) => void;
  onPick?: (next: ReadingItem, attribute?: string) => void }) {
  const { t } = useI18n();
  const attributes = attributesOf(item);
  const numbers = onTicks ? numbersOf(item) : [];
  return (
    <>
      <p className="item-text"><span className="muted">{t("reading.text")}: </span>{item.original_text || "—"} <StatusBadge status={item.status} /></p>
      {onPick && item.second === null && (
        <div className="choose">
          <p className="hint">{t("reading.two.one")}</p>
          <button type="button" onClick={() => onPick({ ...item, status: "present", second: undefined })}>{t("reading.two.there")}</button>
        </div>
      )}
      {onPick && item.second && (
        <Choose of={t("reading.label")} ours={item.label || item.original_text} second={item.second} onPick={(name) => onPick({ ...item, label: name,
          original_text: item.label ? item.original_text.replace(item.label, name!) : name!, normalized: null, status: "present", second: undefined })} />
      )}
      {attributes.length > 0 && (
        <dl className="item-attrs">
          {attributes.map((a) => {
            const v = item.attributes[a] ?? NOT_WRITTEN;
            return (
              <div key={a}>
                <dt>{t(`reading.attr.${a}` as Key)}</dt>
                <dd>
                  {v.original_text && <span className={numbers.includes(a) ? "item-number" : undefined}>{v.original_text} </span>}<StatusBadge status={v.status} />
                  {onPick && v.second !== undefined && (
                    <Choose of={t(`reading.attr.${a}` as Key)} ours={v.original_text} second={v.second} onPick={(text) => onPick({ ...item,
                      attributes: { ...item.attributes, [a]: text ? { original_text: text, normalized: null, status: "present" } : NOT_WRITTEN } }, a)} />
                  )}
                  {onTicks && numbers.includes(a) && v.second === undefined && (
                    <label className="check">
                      <input type="checkbox" checked={ticks.includes(a)}
                             aria-label={`${t("reading.numberSame")}: ${t(`reading.attr.${a}` as Key)} ${v.original_text}`}
                             onChange={(e) => onTicks(e.target.checked ? [...ticks, a] : ticks.filter((x) => x !== a))} />
                      {t("reading.numberSame")}
                    </label>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </>
  );
}

function AttributeInput({ id, name, value, onChange }: { id: string; name: string; value: ReadingAttribute; onChange: (a: ReadingAttribute) => void }) {
  const { t } = useI18n();
  return (
    <div className="field">
      <label htmlFor={id}>{t(`reading.attr.${name}` as Key)}</label>
      {/* typing text makes it written; clearing it makes it "not mentioned" (never a guessed value) */}
      <input id={id} value={value.original_text ?? ""} onChange={(e) => onChange({ original_text: e.target.value || null, normalized: null,
        status: e.target.value ? (value.second !== undefined || value.status === "not_mentioned" || value.status === "not_applicable" ? "present" : value.status) : "not_mentioned" })} />
      <select aria-label={t("reading.statusOf", { name: t(`reading.attr.${name}` as Key) })} value={value.status}
              onChange={(e) => onChange({ ...value, status: e.target.value as AttributeStatus, second: undefined })}>
        {ATTRIBUTE_STATUSES.map((s) => <option key={s} value={s}>{t(`reading.st.${s}` as Key)}</option>)}
      </select>
    </div>
  );
}

function ItemEditor({ row, onChange }: { row: Row; onChange: (r: Row) => void }) {
  const { t } = useI18n();
  const id = `item-${row.id}`;
  return (
    <div className="item-editor">
      <div className="field">
        <label htmlFor={`${id}-label`}>{t("reading.label")}</label>
        <input id={`${id}-label`} value={row.label ?? ""} onChange={(e) => onChange({ ...row, label: e.target.value || null,
          ...(row.second !== undefined ? { status: "present" as const, second: undefined } : {}) })} />
      </div>
      <div className="field">
        <label htmlFor={`${id}-text`}>{t("reading.text")}</label>
        <textarea id={`${id}-text`} rows={2} value={row.original_text} aria-describedby={row.category === "date" ? `${id}-note` : undefined}
                  onChange={(e) => onChange({ ...row, original_text: e.target.value, normalized: null })} />
        {row.category === "date" && <span id={`${id}-note`} className="hint">{t("reading.dateNote")}</span>}
      </div>
      <div className="field">
        <label htmlFor={`${id}-status`}>{t("reading.status")}</label>
        <select id={`${id}-status`} value={row.status} onChange={(e) => onChange({ ...row, status: e.target.value as ReadingStatus })}>
          {ITEM_STATUSES.map((s) => <option key={s} value={s}>{t(`reading.st.${s}` as Key)}</option>)}
        </select>
      </div>
      {attributesOf(row).map((a) => (
        <AttributeInput key={a} id={`${id}-${a}`} name={a} value={row.attributes[a] ?? NOT_WRITTEN}
                        onChange={(v) => onChange({ ...row, attributes: { ...row.attributes, [a]: v } })} />
      ))}
    </div>
  );
}

/** The original, untouched: one page at a time, zoom, rotate, and the selected item's page (or box, when the AI gave one)
 * highlighted. Collapsible on small screens, where it stays in view above the facts being matched with it (base.css). */
export function Viewer({ api, doc, focus }: { api: Client; doc: DocumentView; focus: Focus | null }) {
  const { t, lang } = useI18n();
  const total = doc.images.length;
  const [own, setOwn] = useState(1);
  const [seen, setSeen] = useState(focus);
  const [zoom, setZoom] = useState(1);
  const [turn, setTurn] = useState(0);
  const [open, setOpen] = useState(true);
  if (focus !== seen) { // a newly selected item shows its own page
    setSeen(focus);
    if (focus) setOwn(focus.page);
  }
  const page = Math.min(Math.max(own, 1), total);
  const here = focus && focus.page === page ? focus : null;
  const box = here?.box && here.box[2] > here.box[0] && here.box[3] > here.box[1] ? here.box : null;
  const img = doc.images[page - 1];
  const frame = useRef<HTMLDivElement>(null);
  // the frame can be smaller than the page: bring the marked place to its middle, on a newly selected item or a loaded page
  const showBox = () => {
    const marked = frame.current?.querySelector(".viewer-box")?.getBoundingClientRect();
    if (!frame.current || !marked) return;
    const around = frame.current.getBoundingClientRect();
    frame.current.scrollTop += marked.top + marked.height / 2 - around.top - around.height / 2;
    frame.current.scrollLeft += marked.left + marked.width / 2 - around.left - around.width / 2;
  };
  useEffect(showBox, [focus?.id]); // not on every tick in the same card: the patient may have moved the photo
  return (
    <section className={`paper viewer${open ? "" : " collapsed"}`} aria-labelledby="paper-title">
      <div className="row">
        <h2 id="paper-title">{t("verify.image")}</h2>
        <button type="button" className="viewer-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          {t(open ? "reading.v.hide" : "reading.v.show")}
        </button>
      </div>
      <div className="viewer-body">
        <div className="viewer-tools" role="group" aria-label={t("reading.v.tools")}>
          {total > 1 && <>
            <button type="button" disabled={page <= 1} onClick={() => setOwn(page - 1)} aria-label={t("reading.v.prev")}><ChevronLeft size={18} aria-hidden="true" /></button>
            <span>{t("reading.v.page", { n: formatNumber(page, lang), total: formatNumber(total, lang) })}</span>
            <button type="button" disabled={page >= total} onClick={() => setOwn(page + 1)} aria-label={t("reading.v.next")}><ChevronRight size={18} aria-hidden="true" /></button>
          </>}
          <button type="button" disabled={zoom <= 1} onClick={() => setZoom(zoom - 0.5)} aria-label={t("reading.v.zoomOut")}><ZoomOut size={18} aria-hidden="true" /></button>
          <button type="button" disabled={zoom >= 3} onClick={() => setZoom(zoom + 0.5)} aria-label={t("reading.v.zoomIn")}><ZoomIn size={18} aria-hidden="true" /></button>
          <button type="button" onClick={() => setTurn((turn + 90) % 360)} aria-label={t("reading.v.rotate")}><RotateCw size={18} aria-hidden="true" /></button>
        </div>
        {here && <p className="hint" role="status">{t("reading.v.highlight", { name: here.name })}</p>}
        <div className="viewer-frame" ref={frame} onLoadCapture={showBox}>
          {img && (
            <div className={`viewer-page${here ? " focused" : ""}`} data-page={page} style={{ width: `${zoom * 100}%`, transform: `rotate(${turn}deg)` }}>
              <PageImage key={img.n} api={api} id={doc.id} n={img.n} />
              {box && <div className="viewer-box" aria-hidden="true" style={{ left: `${box[0] * 100}%`, top: `${box[1] * 100}%`,
                width: `${(box[2] - box[0]) * 100}%`, height: `${(box[3] - box[1]) * 100}%` }} />}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** Who read the paper, and what became of the second reader: a failure is said, never hidden behind the first reading. */
function ReadBy({ provider, second }: { provider: string; second: Reading["second"] }) {
  const { t, lang } = useI18n();
  const why = second?.state !== "failed" ? null : /429/.test(second.reason) ? "limit" : /40[0134]/.test(second.reason) ? "refused"
    : /slow|timeout/i.test(second.reason) ? "slow" : "other";
  return (
    <p className="notice" role="note">
      {why ? t("reading.by.failed", { why: t(`reading.why.${why}` as Key) })
        : second?.state === "compared" ? (second.differences ? t("reading.by.differ", { n: formatNumber(second.differences, lang) }) : t("reading.by.agree"))
        : t(provider === "on_server" ? "reading.by.own" : "reading.by.cloud")}
    </p>
  );
}

/** The page's text as it was read, before it was put into items. The percentage is the OCR's certainty about the letters only. */
function ReadLines({ lines, model }: { lines: NonNullable<Reading["lines"]>; model: string }) {
  const { t, lang } = useI18n();
  return (
    <details className="read-lines">
      <summary>{t("reading.lines", { n: formatNumber(lines.length, lang) })}</summary>
      <p className="hint">{t("reading.linesNote")}</p>
      <ul>
        {lines.map((l, i) => (
          <li key={i}><span>{l.text}</span> <span className="muted">{l.confidence === null ? t("reading.linesUnknown")
            : t("reading.linesSure", { n: formatNumber(Math.round(l.confidence * 100), lang) })}</span></li>
        ))}
      </ul>
      {model.includes("orus-ocr") && (
        <p className="hint">{t("reading.credit")} <a href="https://huggingface.co/mhabrar/Orus-OCR-V0" target="_blank" rel="noreferrer">Orus-OCR 0.1</a>
          {" · "}<a href="https://huggingface.co/datalab-to/indra-ocr" target="_blank" rel="noreferrer">Indra OCR</a></p>
      )}
    </details>
  );
}

/** M3 for a dynamic AI reading (DECISIONS Q5a, docs/PRESCRIPTION_READING_PLAN.md 7): the original on one side; the AI's
 * summary (a review aid, never a record) and compact cards of only the items the AI found on the other. The patient edits,
 * deletes or adds items, ticks each as checked against the photo, and confirms; nothing reaches the record before, and the
 * check is the patient's, not a doctor's approval. */
export function ReadingCheck({ doc, data, onDone }: { doc: DocumentView; data: ExtractionResponse; onDone: () => void }) {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const reading = data.reading!;
  const ai = new Map(reading.reading.items.map((i) => [i.id, i]));
  const [rows, setRows] = useState<Row[]>(() => (data.reading_review?.items ?? reading.reading.items)
    .map((i) => ({ ...i, checked: !!data.reading_review, ticks: data.reading_review ? numbersOf(i) : [] })));
  const [past, setPast] = useState<Row[][]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<string>("medication");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const left = rows.filter((r) => !r.checked).length;
  const summary = reading.reading.summary && (lang === "bn" ? reading.reading.summary.bn || reading.reading.summary.en
    : reading.reading.summary.en || reading.reading.summary.bn);
  const first = (cat: string) => rows.find((r) => r.category === cat)?.original_text;
  // the document's date: exactly one date item, never one picked by the code (docs/PRESCRIPTION_READING_PLAN.md 7.4)
  const dates = rows.filter((r) => r.category === "date").length;
  const dateProblem = doc.doc_type !== "other" && dates !== 1 ? (dates > 1 ? "many" : "none") : null;
  const header = [dates === 1 ? first("date") : null, first("doctor"), first("facility")].filter(Boolean);

  const commit = (next: Row[]) => { setPast((p) => [...p, rows]); setRows(next); }; // one undoable step
  const undo = () => { setRows(past[past.length - 1]); setPast(past.slice(0, -1)); setEditing(null); };

  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      onDone();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  const items = () => rows.map(({ checked, ticks, ...item }) => item); // eslint-disable-line @typescript-eslint/no-unused-vars
  const confirm = () => act(async () => {
    await api.request("PUT", `/documents/${doc.id}/review`, { body: { reading: { items: items() } } });
    await api.request("POST", `/documents/${doc.id}/confirm`);
  });
  const add = () => {
    const id = `new-${rows.length + past.length + 1}`;
    commit([...rows, { id, category: kind, label: null, original_text: "", normalized: null, status: "present",
      source: { page: 1, box: null }, attributes: {}, checked: false, ticks: [] }]);
    setEditing(id);
  };
  const q = query.trim().toLocaleLowerCase();
  const shown = (r: Row) => (filter === "all" || (filter === "medication" ? r.category === "medication" : !r.checked || unclear(r)))
    && (!q || [r.label, r.original_text, ...Object.values(r.attributes).map((a) => a.original_text)].some((s) => s?.toLocaleLowerCase().includes(q)));
  const visible = rows.map((r, i) => [r, i] as const).filter(([r]) => shown(r));

  return (
    <div className="verify">
      <Viewer api={api} doc={doc} focus={focus} />
      <section aria-labelledby="check-title">
        <h2 id="check-title">{t("reading.title")}</h2>
        {header.length > 0 && <p className="reading-header">{header.join(" · ")} <span className="muted">({t("reading.header")})</span></p>}
        <p className="muted">{t("reading.intro")}</p>
        {(reading.reading.lines || reading.reading.second) && <ReadBy provider={reading.provider} second={reading.reading.second} />}
        {summary && (
          <div className="card summary-card" role="note" aria-labelledby="summary-title">
            <h3 id="summary-title">{t("reading.summary")}</h3>
            <p>{summary}</p>
            <p className="muted">{t("reading.summaryMeta", { v: formatNumber(reading.version, lang) })}</p>
          </div>
        )}
        {reading.reading.lines && <ReadLines lines={reading.reading.lines} model={reading.model} />}
        {rows.length === 0 && <p className="notice" role="note">{t("reading.empty")}</p>}
        {dateProblem && <p className="error-note" role="note" id="date-problem">
          {dateProblem === "many" ? t("reading.manyDates", { n: formatNumber(dates, lang) }) : t("reading.noDate")}</p>}
        {rows.length > 0 && (
          <div className="reading-tools">
            <div role="group" aria-label={t("reading.f.label")} className="filter">
              {(["all", "medication", "review"] as const).map((f) => (
                <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>{t(`reading.f.${f}` as Key)}</button>
              ))}
            </div>
            <div className="search">
              <Search size={16} aria-hidden="true" />
              <input type="search" aria-label={t("reading.search")} value={query} placeholder={t("reading.search")} onChange={(e) => setQuery(e.target.value)} />
            </div>
          </div>
        )}
        <form onSubmit={(e) => { e.preventDefault(); confirm(); }} noValidate>
          {rows.length > 0 && visible.length === 0 && <p className="muted">{t("reading.noMatch")}</p>}
          {CATEGORIES.map((cat) => {
            const here = visible.filter(([r]) => group(r.category) === cat);
            return here.length > 0 && (
              <section key={cat} aria-labelledby={`cat-${cat}`} className="item-group">
                <h3 id={`cat-${cat}`}><span className={`tag tag-${cat}`}>{t(`reading.cat.${cat}` as Key)}</span></h3>
                {here.map(([r, i]) => {
                  const before = ai.get(r.id);
                  const name = r.label || t(`reading.cat.${group(r.category)}` as Key);
                  const replace = (next: Row) => rows.map((x, j) => (j === i ? settle(next, r) : x));
                  const missing = unmatched(r).length, open = conflicts(r);
                  const pick = (item: ReadingItem, a?: string) => { // choosing a number against the paper also matches it
                    const next = settle({ ...item, checked: r.checked, ticks: r.ticks }, r);
                    commit(rows.map((x, j) => (j === i ? { ...next, ticks: a ? [...new Set([...next.ticks, a])] : next.ticks } : x)));
                  };
                  const show = () => setFocus({ id: r.id, page: r.source.page, box: r.source.box, name });
                  return (
                    // tap-to-verify: a click anywhere on the card shows its page; the "see page" button is the keyboard way
                    <article key={r.id} className={`card item-card${focus?.id === r.id ? " selected" : ""}`} aria-labelledby={`h-${r.id}`} onClick={show}>
                      <div className="row">
                        <h4 id={`h-${r.id}`}>{name}</h4>
                        <ItemBadge row={r} />
                      </div>
                      {editing === r.id
                        ? <ItemEditor row={r} onChange={(next) => setRows(replace(next))} />
                        : <ItemFacts item={r} ticks={r.ticks} onTicks={(ticks) => commit(replace({ ...r, ticks }))} onPick={pick} />}
                      {!before ? <p className="hint">{t("reading.aiAdded")}</p>
                        : before.original_text !== r.original_text && <p className="hint">{t("reading.aiRead", { text: before.original_text })}</p>}
                      <div className="actions">
                        <button type="button" onClick={show}>{t("reading.page", { n: formatNumber(r.source.page, lang) })}</button>
                        <button type="button" aria-expanded={editing === r.id} onClick={() => {
                          if (editing !== r.id) setPast((p) => [...p, rows]); // the whole edit is one undo step
                          setEditing(editing === r.id ? null : r.id);
                        }}><Pencil size={16} aria-hidden="true" />{t(editing === r.id ? "reading.done" : "reading.edit")}</button>
                        <button type="button" onClick={() => commit(rows.filter((_, j) => j !== i))}>
                          <Trash2 size={16} aria-hidden="true" />{t("reading.remove")}
                        </button>
                      </div>
                      {(open > 0 || missing > 0) && <p className="hint" id={`left-${r.id}`}>
                        {open > 0 ? t("reading.two.left", { n: formatNumber(open, lang) }) : t("reading.numbersLeft", { n: formatNumber(missing, lang) })}</p>}
                      <label className="check">
                        <input type="checkbox" checked={r.checked} disabled={open > 0 || missing > 0} aria-describedby={open > 0 || missing > 0 ? `left-${r.id}` : undefined}
                               onChange={(e) => commit(replace({ ...r, checked: e.target.checked }))} />
                        {t("reading.checked")}
                      </label>
                    </article>
                  );
                })}
              </section>
            );
          })}
          <ErrorNote error={error} />
          <div className="row add-row">
            <label htmlFor="add-kind">{t("reading.addKind")}</label>
            <select id="add-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{t(`reading.cat.${c}` as Key)}</option>)}
            </select>
          </div>
          <p className="hint">{t("reading.notApproval")}</p>
          {/* one compact sticky row: add, undo, what is left, confirm (icon-only add and undo on small screens) */}
          <div className="action-bar">
            {left > 0 && <span className="hint left" role="status">{t("reading.left", { n: formatNumber(left, lang) })}</span>}
            <button type="button" onClick={add} aria-label={t("reading.add")}><Plus size={18} aria-hidden="true" /><span className="wide-only">{t("reading.add")}</span></button>
            <button type="button" disabled={past.length === 0} onClick={undo} aria-label={t("reading.undo")}><Undo2 size={18} aria-hidden="true" /><span className="wide-only">{t("reading.undo")}</span></button>
            <button type="submit" className="btn-primary" disabled={busy || left > 0 || !!dateProblem}
                    aria-describedby={dateProblem ? "date-problem" : undefined}>{t("verify.confirm")}</button>
          </div>
          <div className="actions">
            <button type="button" disabled={busy} onClick={() => setAsking(true)}>{t("verify.reject")}</button>
          </div>
        </form>
        <ConfirmDialog open={asking} title={t("verify.rejectAsk")} confirmLabel={t("verify.rejectYes")}
                       onConfirm={() => { setAsking(false); act(() => api.request("POST", `/documents/${doc.id}/reject`)); }}
                       onCancel={() => setAsking(false)} />
      </section>
    </div>
  );
}

/** The verified state: what the patient checked, read-only, with rule 1 said in words. */
export function VerifiedReading({ items }: { items: ReadingItem[] }) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="checked-title">
      <h2 id="checked-title">{t("reading.verifiedTitle")}</h2>
      <p className="muted">{t("reading.verifiedNote")}</p>
      {CATEGORIES.map((cat) => {
        const here = items.filter((i) => group(i.category) === cat);
        return here.length > 0 && (
          <section key={cat} aria-labelledby={`vcat-${cat}`} className="item-group">
            <h3 id={`vcat-${cat}`}><span className={`tag tag-${cat}`}>{t(`reading.cat.${cat}` as Key)}</span></h3>
            {here.map((i) => (
              <article key={i.id} className="card item-card" aria-labelledby={`v-${i.id}`}>
                <h4 id={`v-${i.id}`}>{i.label || t(`reading.cat.${cat}` as Key)}</h4>
                <ItemFacts item={i} />
              </article>
            ))}
          </section>
        );
      })}
    </section>
  );
}
