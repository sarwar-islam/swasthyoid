import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Circle, Eraser, FileCheck2, Loader, RefreshCw, RotateCw, Undo2,
  ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ApiError, type Client } from "../../api/client";
import type { DocStatus, DocType, DocumentView, ExtractionResponse, Reading, ReadingItem, ReviewResponse } from "../../api/types";
import { ConfirmDialog, CopyButton, ErrorNote, Loading } from "../../components/ui";
import { formatDate, formatNumber, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { useSession } from "../../session";

type Focus = { id: string; page: number; box: number[] | null; name: string };

function PageImage({ api, id, n }: { api: Client; id: string; n: number }) {
  const { t, lang } = useI18n();
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let url: string | null = null;
    api.request<Blob>("GET", `/documents/${id}/images/${n}`, { binary: true }).then((blob) => {
      if (typeof URL.createObjectURL === "function") setSrc((url = URL.createObjectURL(blob)));
    }, () => setSrc(null));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [api, id, n]);
  return src ? <img loading="lazy" decoding="async" src={src} alt={t("verify.imageAlt", { n: formatNumber(n, lang) })} /> : <Loading />;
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

/** Where the reading is, from the document's real status: "done" is said only when text was really read. */
export function ReadingSteps({ status, empty }: { status: DocStatus; empty: boolean }) {
  const { t } = useI18n();
  const failed = status === "extraction_failed" || (status === "needs_review" && empty);
  const at = failed || status === "needs_review" ? 3 : status === "extracting" ? 2 : 1; // the page opens once the upload is done
  return (
    <ol className="read-steps" aria-label={t("reading.steps")}>
      {(["uploading", "processing", "extracting", failed ? "failed" : "completed"] as const).map((step, n) => {
        const state = step === "failed" ? "failed" : n < at || (step === "completed" && n === at) ? "done" : n === at ? "now" : "next";
        const Icon = { failed: AlertTriangle, done: CheckCircle2, now: Loader, next: Circle }[state];
        return <li key={step} className={state} aria-current={n === at ? "step" : undefined}><Icon size={18} aria-hidden="true" />{t(`reading.step.${step}`)}
          {state !== "failed" && <span className="sr-only"> {t(`reading.step.${state}`)}</span>}</li>;
      })}
    </ol>
  );
}

// the two marks of capture/reading_text.py, in either language
const UNCLEAR = /\s*\[(?:অস্পষ্ট|Unclear)\]/i;
const DIFFERS = /\[(?:মেলেনি|Differs): ([^|\]]*) \| ([^\]]*)\]/i;
const NOTHING = /^(?:কিছু লেখা নেই|nothing written)$/;
const NUMBER = /^\s*[0-9০-৯]{1,2}[.)।]\s+/;
const marked = (line: string) => UNCLEAR.test(line) || DIFFERS.test(line);
/** The medicine (or other entry) a "- dose" line stands under. */
const above = (lines: string[], n: number) => {
  let at = n;
  while (at > 0 && lines[at].startsWith("- ")) at -= 1;
  return lines[at].replace(UNCLEAR, "").replace(NUMBER, "").trim();
};
/** The lines without line n; a first line takes its own "- ..." lines along, so they never end up under another medicine. */
const without = (lines: string[], n: number) => {
  let end = n + 1;
  if (!lines[n].startsWith("- ")) while (end < lines.length && lines[end].startsWith("- ")) end += 1;
  return [...lines.slice(0, n), ...lines.slice(end)];
};

/** The places nobody could read for sure, one by one: the patient says what the paper says, and the text above follows. */
function Unsettled({ text, only, onText, onShow }: { text: string; only: string[]; onText: (text: string) => void; onShow: (words: string) => (() => void) | null }) {
  const { t, lang } = useI18n();
  const lines = text.split("\n");
  const all = lines.map((line, n) => ({ line, n })).filter(({ line }) => marked(line) || only.includes(line));
  const refused = all.filter(({ line }) => only.includes(line)); // what the server asked for comes first, alone
  const rows = refused.length ? refused : all;
  if (!rows.length) return null;
  const put = (n: number, line: string) => onText(lines.map((x, i) => (i === n ? line : x)).join("\n"));
  return (
    <details open className="unsettled">
      <summary>{t(refused.length ? "reading.leftSave" : "reading.left", { n: formatNumber(rows.length, lang) })}</summary>
      <p className="hint">{t("reading.leftHint")}</p>
      <ul>
        {rows.map(({ line, n }) => {
          const two = DIFFERS.exec(line);
          const sub = line.startsWith("- ");
          const shown = line.replace(UNCLEAR, "").replace(sub ? "- " : NUMBER, "").trim();
          const show = onShow(sub ? above(lines, n) : shown);
          return (
            <li key={n} className="choose">
              <p>{sub && <strong>{above(lines, n)}<br /></strong>}{two ? shown.replace(DIFFERS, "").trim() : shown || "?"}</p>
              {two ? [two[1], two[2]].map((side, i) => (
                <button key={i} type="button" onClick={() => (NOTHING.test(side) ? onText(without(lines, n).join("\n")) : put(n, line.replace(DIFFERS, () => side)))}>{side}</button>
              )) : marked(line) && !/[:：]$/.test(shown) && shown && (
                <button type="button" aria-label={`${t("reading.sure")}: ${shown}`} onClick={() => put(n, line.replace(UNCLEAR, ""))}>{t("reading.sure")}</button>
              )}
              <button type="button" aria-label={`${t("reading.removeLine")}: ${shown}`} onClick={() => onText(without(lines, n).join("\n"))}>{t("reading.removeLine")}</button>
              {show && <button type="button" className="btn-link" aria-label={`${t("reading.show")}: ${shown}`} onClick={show}>{t("reading.show")}</button>}
              {!marked(line) && <p className="hint">{t("reading.noOwner")}</p>}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

const DATE_FIELD: Partial<Record<DocType, string>> = { prescription: "prescription_date", lab_report: "report_date", discharge_summary: "discharge_date" };
type Row = { id: string; name: string; label: string; more: string[]; tick: boolean };

/** What confirming would write, as the server understood the text (its `fields`), one line per event. */
function historyRows(fields: ReviewResponse["fields"], t: (key: Key) => string, date: (iso: string) => string): Row[] {
  const rows: Row[] = [];
  for (const [name, value] of Object.entries(fields)) {
    if (Array.isArray(value)) {
      value.forEach((row, i) => {
        const [first, ...rest] = Object.values(row).filter((x): x is string => !!x);
        if (first) rows.push({ id: `${name}-${i}`, name: first, label: t(name === "tests" ? "f.test_name" : "reading.medicine"), more: rest, tick: true });
      });
    } else if (value) {
      const isDate = name.endsWith("_date");
      rows.push({ id: name, name: isDate ? date(value) : value, label: t(`f.${name}` as Key), more: [], tick: isDate || name === "allergy_text" });
    }
  }
  return rows;
}

/** What the patient matches with the paper on its own: the row, and each further line of it with a number in it. One tick per
 * medicine let misread doses pass (docs/PRESCRIPTION_READING_PLAN.md 7.7). */
const ticksOf = (r: Row) => (r.tick ? [r.id, ...r.more.flatMap((x, i) => (/[0-9০-৯]/.test(x) ? [`${r.id}-${i}`] : []))] : []);

/** The last step before the record: exactly what will be written, read-only; it can be saved once every part is matched. */
function History({ doc, check, busy, onBack, onSave, onShow }: { doc: DocumentView; check: ReviewResponse; busy: boolean; onBack: () => void;
  onSave: () => void; onShow: (words: string) => (() => void) | null }) {
  const { t, lang } = useI18n();
  const [ticks, setTicks] = useState<string[]>([]);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView?.(); // its scroll margin keeps it below a phone's fixed photo
  }, []);
  const rows = historyRows(check.fields, t, (iso) => formatDate(iso, lang));
  const left = rows.flatMap(ticksOf).filter((id) => !ticks.includes(id)).length;
  const tick = (id: string, words: string) => (
    <label className="check"><input type="checkbox" checked={ticks.includes(id)} aria-label={`${t("reading.matched")}: ${words}`}
      onChange={(e) => setTicks(e.target.checked ? [...ticks, id] : ticks.filter((x) => x !== id))} />{t("reading.matched")}</label>
  );
  const medicines = check.fields.medications;
  return (
    <section aria-labelledby="history-title" className="history">
      <h3 id="history-title" tabIndex={-1} ref={title}>{t("reading.history")}</h3>
      <p className="muted">{t(rows.length ? "reading.historyHint" : "reading.historyNone")}</p>
      {Array.isArray(medicines) && medicines.length === 0 && <p className="notice" role="note">{t("reading.noMedicine")}</p>}
      <ul className="list">
        {rows.map((r) => {
          const show = onShow(r.name);
          return (
            <li key={r.id} className="card">
              <span className="muted">{r.label}</span>
              <p className="item-number">{r.name}</p>
              <div className="row">
                {r.tick && tick(r.id, r.name)}
                {show && <button type="button" className="btn-link" aria-label={`${t("reading.show")}: ${r.name}`} onClick={show}>{t("reading.show")}</button>}
              </div>
              {r.more.map((x, i) => (
                <div key={i} className="row"><span className="item-number">{x}</span>{ticksOf(r).includes(`${r.id}-${i}`) && tick(`${r.id}-${i}`, `${r.name}, ${x}`)}</div>
              ))}
            </li>
          );
        })}
      </ul>
      <p className="hint">{t("reading.notApproval")}</p>
      <div className="action-bar">
        {left > 0 && <span className="hint left" role="status">{t("reading.ticksLeft", { n: formatNumber(left, lang) })}</span>}
        <button type="button" disabled={busy} onClick={onBack}><Undo2 size={18} aria-hidden="true" />{t("reading.back")}</button>
        <button type="button" className="btn-primary" disabled={busy || left > 0} onClick={onSave}>
          <FileCheck2 size={18} aria-hidden="true" />{t(doc.doc_type === "other" ? "reading.keepOther" : "reading.keep")}</button>
      </div>
    </section>
  );
}

/** M3 as one text (DECISIONS Q5c): everything that was read, already filled in, in one box the patient corrects like a letter.
 * Its short summary is a second view and never replaces it. Nothing is saved until the patient asks, sees exactly what goes
 * into the history and has matched it with the paper; the server refuses an unsure medicine, dose, date or allergy. */
export function ReadingCheck({ doc, data, onFocus, onReread, onDone }: { doc: DocumentView; data: ExtractionResponse; onFocus: (f: Focus) => void;
  onReread: () => void; onDone: () => void }) {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const read = data.text?.[lang] ?? "";
  const [from, setFrom] = useState(read);
  const [text, setText] = useState(read);
  const [view, setView] = useState<"full" | "short">("full");
  const [refused, setRefused] = useState<string[]>([]);
  const [dates, setDates] = useState<number | null>(null); // how many dates the last try had, when it had no usable one
  const [check, setCheck] = useState<ReviewResponse | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<"reject" | "reread" | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  if (read !== from) { // the other language: an untouched text changes with it, an edited one is the patient's own
    if (text === from) setText(read);
    setFrom(read);
  }
  const reading = data.reading?.reading;
  const summary = data.summary && (data.summary[lang] || data.summary.bn || data.summary.en);
  const items: ReadingItem[] = reading?.items ?? [];

  /** Shows the page (and the place, when the reader gave one) of the longest item whose words are in these words. */
  const show = (words: string) => {
    const has = (i: ReadingItem) => Math.max(...[i.label, i.original_text].map((s) => (s && words.includes(s) ? s.length : 0)));
    const item = items.filter(has).sort((a, b) => has(b) - has(a))[0];
    return item ? () => onFocus({ id: item.id, page: item.source.page, box: item.source.box, name: words }) : null;
  };
  const change = (next: string) => { setText(next); setDates(null); setError(null); };

  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      if (e instanceof ApiError && e.code === "unclear_left") setRefused((e.details as { lines: string[] }).lines);
      setError(e);
    } finally {
      setBusy(false);
    }
  }
  const save = () => act(async () => {
    setRefused([]);
    const saved = await api.request<ReviewResponse>("PUT", `/documents/${doc.id}/review`, { body: { text } });
    const field = DATE_FIELD[doc.doc_type];
    if (field && !saved.fields[field]) setDates(saved.reading?.items.filter((i) => i.category === "date").length ?? 0);
    else setCheck(saved);
  });
  const confirm = () => act(async () => { await api.request("POST", `/documents/${doc.id}/confirm`); onDone(); });
  const addDate = () => {
    const line = `${t("reading.cat.date")}: `;
    change(`${line}\n\n${text}`);
    requestAnimationFrame(() => { box.current?.focus(); box.current?.setSelectionRange(line.length, line.length); });
  };

  if (check) return <><ErrorNote error={error} /><History doc={doc} check={check} busy={busy} onBack={() => { setCheck(null); setError(null); }} onSave={confirm} onShow={show} /></>;
  return (
    <>
      {data.extraction?.printed_name_check === "not_the_same" && <p className="error-note" role="note">{t("verify.nameMismatch")}</p>}
      {reading && (reading.lines || reading.second) && <ReadBy provider={data.reading!.provider} second={reading.second} />}
      {summary && (
        <div className="tabs" role="group" aria-label={t("reading.views")}>
          {(["full", "short"] as const).map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{t(`reading.view.${v}`)}</button>)}
        </div>
      )}
      {view === "short" && summary ? (
        <div className="card" role="note" aria-labelledby="summary-title">
          <h3 id="summary-title">{t("reading.summary")}</h3>
          <p className="paper-text">{summary}</p>
          <p className="muted">{t("reading.summaryMeta")}</p>
        </div>
      ) : (
        <>
          <div className="field">
            <label htmlFor="paper-text">{t("reading.text")}</label>
            <span id="paper-text-hint" className="hint">{t(read ? "reading.textHint" : "reading.typeHint")}</span>
            <textarea id="paper-text" ref={box} className="paper-text" rows={14} value={text} spellCheck={false} aria-describedby="paper-text-hint"
                      onChange={(e) => change(e.target.value)} />
          </div>
          <div className="actions">
            <CopyButton value={text} label="reading.copy" />
            <button type="button" disabled={busy || !data.cloud_ai?.can_reread} onClick={() => setAsking("reread")}><RefreshCw size={18} aria-hidden="true" />{t("reading.again")}</button>
            {text !== read && read
              ? <button type="button" onClick={() => { change(read); setRefused([]); }}><Undo2 size={18} aria-hidden="true" />{t("reading.restore")}</button>
              : <button type="button" disabled={!text} onClick={() => { change(""); setRefused([]); }}><Eraser size={18} aria-hidden="true" />{t("reading.clear")}</button>}
          </div>
          {dates !== null && (
            <div className="error-note" role="alert"><AlertTriangle size={18} aria-hidden="true" />
              <span>{dates > 1 ? t("reading.manyDates", { n: formatNumber(dates, lang) }) : t(dates ? "err.invalid_date" : "reading.noDate")}</span>
              {dates === 0 && <button type="button" onClick={addDate}>{t("reading.addDate")}</button>}
            </div>
          )}
          <Unsettled text={text} only={refused} onText={change} onShow={show} />
        </>
      )}
      <ErrorNote error={error} />
      <div className="action-bar">
        <button type="button" className="btn-primary" disabled={busy || !text.trim()} onClick={save}><FileCheck2 size={18} aria-hidden="true" />{t("reading.save")}</button>
      </div>
      {reading?.lines && <ReadLines lines={reading.lines} model={data.reading!.model} />}
      <div className="actions"><button type="button" disabled={busy} onClick={() => setAsking("reject")}>{t("verify.reject")}</button></div>
      <ConfirmDialog open={asking !== null} danger={asking === "reject"} title={t(asking === "reread" ? "reading.againAsk" : "verify.rejectAsk")}
                     confirmLabel={t(asking === "reread" ? "reading.againYes" : "verify.rejectYes")} onCancel={() => setAsking(null)}
                     onConfirm={() => {
                       setAsking(null);
                       if (asking === "reread") onReread();
                       else act(async () => { await api.request("POST", `/documents/${doc.id}/reject`); onDone(); });
                     }} />
    </>
  );
}

/** The verified state: the text the patient checked, read-only, with rule 1 said in words. */
export function CheckedText({ text }: { text: string }) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="checked-title">
      <h2 id="checked-title">{t("reading.verifiedTitle")}</h2>
      <p className="muted">{t("reading.verifiedNote")}</p>
      <div className="card paper-text">{text}</div>
      <div className="actions"><CopyButton value={text} label="reading.copy" /></div>
    </section>
  );
}
