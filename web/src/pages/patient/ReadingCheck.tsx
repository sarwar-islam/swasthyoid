import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import type { AttributeStatus, DocumentView, ExtractionResponse, ReadingAttribute, ReadingItem, ReadingStatus } from "../../api/types";
import { ConfirmDialog, ErrorNote } from "../../components/ui";
import { formatNumber, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { useSession } from "../../session";
import { PageImage } from "./Document";

/** Known categories in page order; anything else the AI found is kept and shown under "other" (capture/reading_categories). */
const CATEGORIES = ["date", "doctor", "facility", "patient", "symptom", "diagnosis", "medication", "investigation", "advice",
  "follow_up", "allergy", "other"] as const;
const MEDICATION_ATTRIBUTES = ["dose", "frequency", "duration", "route", "timing", "food_instruction", "special_instruction"];
const ITEM_STATUSES: ReadingStatus[] = ["present", "illegible", "ambiguous", "conflicting"];
const ATTRIBUTE_STATUSES: AttributeStatus[] = ["present", "not_mentioned", "illegible", "ambiguous", "conflicting", "not_applicable"];
const group = (category: string) => ((CATEGORIES as readonly string[]).includes(category) ? category : "other");

type Row = ReadingItem & { checked: boolean };

function AttributeInput({ id, name, value, onChange }: { id: string; name: string; value: ReadingAttribute; onChange: (a: ReadingAttribute) => void }) {
  const { t } = useI18n();
  return (
    <div className="field">
      <label htmlFor={id}>{t(`reading.attr.${name}` as Key)}</label>
      {/* typing text makes it written; clearing it makes it "not written" (never a guessed value) */}
      <input id={id} value={value.original_text ?? ""} onChange={(e) => onChange({ original_text: e.target.value || null, normalized: null,
        status: e.target.value ? (value.status === "not_mentioned" || value.status === "not_applicable" ? "present" : value.status) : "not_mentioned" })} />
      <select aria-label={t("reading.statusOf", { name: t(`reading.attr.${name}` as Key) })} value={value.status}
              onChange={(e) => onChange({ ...value, status: e.target.value as AttributeStatus })}>
        {ATTRIBUTE_STATUSES.map((s) => <option key={s} value={s}>{t(`reading.st.${s}` as Key)}</option>)}
      </select>
    </div>
  );
}

function ItemEditor({ row, n, pages, onChange, onRemove }:
  { row: Row; n: number; pages: number; onChange: (r: Row) => void; onRemove: () => void }) {
  const { t, lang } = useI18n();
  const id = `item-${n}`;
  const attributes = row.category === "medication"
    ? [...MEDICATION_ATTRIBUTES, ...Object.keys(row.attributes).filter((a) => !MEDICATION_ATTRIBUTES.includes(a))]
    : Object.keys(row.attributes);
  const empty: ReadingAttribute = { original_text: null, normalized: null, status: "not_mentioned" };
  return (
    <fieldset className={row.status === "present" ? undefined : "low"}>
      <legend>{row.label || t(`reading.cat.${group(row.category)}` as Key)}</legend>
      <div className="field">
        <label htmlFor={`${id}-label`}>{t("reading.label")}</label>
        <input id={`${id}-label`} value={row.label ?? ""} onChange={(e) => onChange({ ...row, label: e.target.value || null })} />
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
      {attributes.map((a) => (
        <AttributeInput key={a} id={`${id}-${a}`} name={a} value={row.attributes[a] ?? empty}
                        onChange={(v) => onChange({ ...row, attributes: { ...row.attributes, [a]: v } })} />
      ))}
      {pages > 0 && <a href={`#page-${row.source.page}`}>{t("reading.page", { n: formatNumber(row.source.page, lang) })}</a>}
      <label className="check">
        <input type="checkbox" checked={row.checked} onChange={(e) => onChange({ ...row, checked: e.target.checked })} />
        {t("reading.checked")}
      </label>
      <button type="button" onClick={onRemove}><Trash2 size={18} aria-hidden="true" />{t("reading.remove")}</button>
    </fieldset>
  );
}

/** M3 for a dynamic AI reading (DECISIONS Q5a, docs/PRESCRIPTION_READING_PLAN.md 2.3): the photos on one side; the AI's
 * summary (a review aid, never a record) and only the items the AI found on the other. The patient edits, deletes or adds
 * items and ticks each one as checked; confirm stays off until every item is ticked. Nothing reaches the record before. */
export function ReadingCheck({ doc, data, onDone }: { doc: DocumentView; data: ExtractionResponse; onDone: () => void }) {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const reading = data.reading!.reading;
  const [rows, setRows] = useState<Row[]>(() => (data.reading_review?.items ?? reading.items)
    .map((i) => ({ ...i, checked: !!data.reading_review })));
  const [kind, setKind] = useState<string>("medication");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const left = rows.filter((r) => !r.checked).length;
  const summary = reading.summary && (lang === "bn" ? reading.summary.bn || reading.summary.en : reading.summary.en || reading.summary.bn);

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
  const items = () => rows.map(({ checked, ...item }) => item); // eslint-disable-line @typescript-eslint/no-unused-vars
  const confirm = () => act(async () => {
    await api.request("PUT", `/documents/${doc.id}/review`, { body: { reading: { items: items() } } });
    await api.request("POST", `/documents/${doc.id}/confirm`);
  });
  const add = () => setRows((r) => [...r, { id: `new-${r.length + 1}`, category: kind, label: null, original_text: "", normalized: null,
    status: "present", source: { page: 1, box: null }, attributes: {}, checked: true }]);

  return (
    <div className="verify">
      <section className="paper" aria-labelledby="paper-title">
        <h2 id="paper-title">{t("verify.image")}</h2>
        {doc.images.map((img) => <PageImage key={img.n} api={api} id={doc.id} n={img.n} />)}
      </section>
      <section aria-labelledby="check-title">
        <h2 id="check-title">{t("reading.title")}</h2>
        <p className="muted">{t("reading.intro")}</p>
        {summary && (
          <div className="notice" role="note">
            <h3>{t("reading.summary")}</h3>
            <p>{summary}</p>
            <p className="muted">{t("reading.summaryNote")}</p>
          </div>
        )}
        {rows.length === 0 && <p className="notice" role="note">{t("reading.empty")}</p>}
        <form onSubmit={(e) => { e.preventDefault(); confirm(); }} noValidate>
          {CATEGORIES.map((cat) => {
            const here = rows.map((r, i) => [r, i] as const).filter(([r]) => group(r.category) === cat);
            return here.length > 0 && (
              <section key={cat} aria-labelledby={`cat-${cat}`}>
                <h3 id={`cat-${cat}`}>{t(`reading.cat.${cat}` as Key)}</h3>
                {here.map(([r, i]) => (
                  <ItemEditor key={r.id} row={r} n={i} pages={doc.images.length}
                              onChange={(next) => setRows((all) => all.map((x, j) => (j === i ? next : x)))}
                              onRemove={() => setRows((all) => all.filter((_, j) => j !== i))} />
                ))}
              </section>
            );
          })}
          <div className="row">
            <label htmlFor="add-kind">{t("reading.addKind")}</label>
            <select id="add-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{t(`reading.cat.${c}` as Key)}</option>)}
            </select>
            <button type="button" onClick={add}><Plus size={18} aria-hidden="true" />{t("reading.add")}</button>
          </div>
          <ErrorNote error={error} />
          {left > 0 && <p className="hint" role="status">{t("reading.left", { n: formatNumber(left, lang) })}</p>}
          <div className="actions">
            <button type="submit" className="btn-primary" disabled={busy || left > 0}>{t("verify.confirm")}</button>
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
