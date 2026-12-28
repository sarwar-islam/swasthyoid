import type { ComponentType } from "react";
import type { BothLanguages, CardContent, ContentSource, RuleType, ScheduleContent } from "../../api/types";
import { SourceLine } from "../../components/ui";
import { formatNumber, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";

const blank = (): BothLanguages => ({ en: "", bn: "" });
const NO_SOURCE: ContentSource = { name: "", date: "", url: null };
const full = (v: BothLanguages) => !!v.en.trim() && !!v.bn.trim();
const sourced = (s: ContentSource) => !!s.name.trim() && !!s.date;

interface InputProps { id: string; label: Key; text: string; set: (text: string) => void; type?: string; lang?: string; min?: number; max?: number }
function Input({ id, label, text, set, ...more }: InputProps) {
  const { t } = useI18n();
  return (
    <div className="field">
      <label htmlFor={id}>{t(label)}</label>
      <input id={id} value={text} maxLength={500} onChange={(e) => set(e.target.value)} {...more} />
    </div>
  );
}

function SourceFields({ value, onChange }: { value: ContentSource; onChange: (source: ContentSource) => void }) {
  return (
    <>
      <Input id="card-source" label="card.sourceName" text={value.name} set={(name) => onChange({ ...value, name })} />
      <Input id="card-date" label="card.sourceDate" text={value.date} set={(date) => onChange({ ...value, date })} type="date" />
      <Input id="card-url" label="card.sourceUrl" text={value.url ?? ""} set={(url) => onChange({ ...value, url: url.trim() || null })} type="url" />
    </>
  );
}

/** The clinician's own words for one first-aid card, in both languages, and where they are from. Nothing is suggested or filled in. */
function CardFields({ value, onChange }: { value: CardContent; onChange: (card: CardContent) => void }) {
  const { t, lang } = useI18n();
  const { title, steps, source } = value;
  const step = (i: number, change: Partial<BothLanguages>) => onChange({ ...value, steps: steps.map((s, k) => (k === i ? { ...s, ...change } : s)) });
  return (
    <>
      <Input id="card-title-bn" label="card.titleBn" text={title.bn} set={(bn) => onChange({ ...value, title: { ...title, bn } })} lang="bn" />
      <Input id="card-title-en" label="card.titleEn" text={title.en} set={(en) => onChange({ ...value, title: { ...title, en } })} lang="en" />
      {steps.map((s, i) => (
        <fieldset key={i} className="card">
          <legend>{t("card.step", { n: formatNumber(i + 1, lang) })}</legend>
          <Input id={`card-step-${i}-bn`} label="card.bn" text={s.bn} set={(bn) => step(i, { bn })} lang="bn" />
          <Input id={`card-step-${i}-en`} label="card.en" text={s.en} set={(en) => step(i, { en })} lang="en" />
          {steps.length > 1 && <button type="button" onClick={() => onChange({ ...value, steps: steps.filter((_, k) => k !== i) })}>{t("card.removeStep", { n: formatNumber(i + 1, lang) })}</button>}
        </fieldset>
      ))}
      <button type="button" disabled={steps.length >= 30} onClick={() => onChange({ ...value, steps: [...steps, blank()] })}>{t("card.addStep")}</button>
      <SourceFields value={source} onChange={(next) => onChange({ ...value, source: next })} />
    </>
  );
}

/** Both languages side by side, as the approving clinician must read them. */
function CardPreview({ value: card }: { value: CardContent }) {
  return (
    <>
      {(["bn", "en"] as const).map((l) => (
        <div key={l} lang={l}><strong>{card.title[l]}</strong><ol>{card.steps.map((s, i) => <li key={i}>{s[l]}</li>)}</ol></div>
      ))}
      <SourceLine source={card.source} />
    </>
  );
}

const UNITS = ["days", "weeks", "months", "years"] as const;
// the id stays with the dose in later versions: what patients recorded points at it
const newDose = (): ScheduleContent["doses"][number] => ({ id: crypto.randomUUID().slice(0, 8), vaccine: blank(), dose: blank(), age: { unit: "weeks", value: null } });
const goodAge = (n: number | null) => n !== null && Number.isInteger(n) && n >= 0 && n <= 1200;

/** One row for each dose. No vaccine and no age is suggested: the age field starts empty. */
function ScheduleFields({ value, onChange }: { value: ScheduleContent; onChange: (schedule: ScheduleContent) => void }) {
  const { t, lang } = useI18n();
  const { doses, source } = value;
  const set = (i: number, change: Partial<ScheduleContent["doses"][number]>) => onChange({ ...value, doses: doses.map((d, k) => (k === i ? { ...d, ...change } : d)) });
  return (
    <>
      {doses.map((d, i) => (
        <fieldset key={d.id} className="card">
          <legend>{t("vs.row", { n: formatNumber(i + 1, lang) })}</legend>
          <Input id={`vs-${i}-vbn`} label="vs.vaccineBn" text={d.vaccine.bn} set={(bn) => set(i, { vaccine: { ...d.vaccine, bn } })} lang="bn" />
          <Input id={`vs-${i}-ven`} label="vs.vaccineEn" text={d.vaccine.en} set={(en) => set(i, { vaccine: { ...d.vaccine, en } })} lang="en" />
          <Input id={`vs-${i}-dbn`} label="vs.doseBn" text={d.dose.bn} set={(bn) => set(i, { dose: { ...d.dose, bn } })} lang="bn" />
          <Input id={`vs-${i}-den`} label="vs.doseEn" text={d.dose.en} set={(en) => set(i, { dose: { ...d.dose, en } })} lang="en" />
          <Input id={`vs-${i}-age`} label="vs.age" text={d.age.value === null ? "" : String(d.age.value)} type="number" min={0} max={1200}
                 set={(n) => set(i, { age: { ...d.age, value: n === "" ? null : Number(n) } })} />
          <div className="field">
            <label htmlFor={`vs-${i}-unit`}>{t("vs.unit")}</label>
            <select id={`vs-${i}-unit`} value={d.age.unit} onChange={(e) => set(i, { age: { ...d.age, unit: e.target.value as typeof d.age.unit } })}>
              {UNITS.map((u) => <option key={u} value={u}>{t(`vs.unit.${u}`)}</option>)}
            </select>
          </div>
          {doses.length > 1 && <button type="button" onClick={() => onChange({ ...value, doses: doses.filter((_, k) => k !== i) })}>{t("vs.remove", { n: formatNumber(i + 1, lang) })}</button>}
        </fieldset>
      ))}
      <button type="button" disabled={doses.length >= 100} onClick={() => onChange({ ...value, doses: [...doses, newDose()] })}>{t("vs.add")}</button>
      <SourceFields value={source} onChange={(next) => onChange({ ...value, source: next })} />
    </>
  );
}

function SchedulePreview({ value }: { value: ScheduleContent }) {
  const { t, lang } = useI18n();
  return (
    <>
      <ul>{value.doses.map((d) => (
        <li key={d.id}><span lang="bn">{d.vaccine.bn}, {d.dose.bn}</span> / <span lang="en">{d.vaccine.en}, {d.dose.en}</span>: <strong>{formatNumber(d.age.value ?? 0, lang)} {t(`vs.unit.${d.age.unit}`)}</strong></li>
      ))}</ul>
      <SourceLine source={value.source} />
    </>
  );
}

type Definition = Record<string, unknown>;
interface ContentKind<T> { empty: () => T; complete: (value: T) => boolean; Fields: ComponentType<{ value: T; onChange: (value: T) => void }>; Preview: ComponentType<{ value: T }> }
const kind = <T,>(k: ContentKind<T>) => k as unknown as ContentKind<Definition>;

/** What patients read as written: fields instead of JSON, no severity, and it can be withdrawn. Every other type is a rule. */
export const CONTENT: Partial<Record<RuleType, ContentKind<Definition>>> = {
  first_aid: kind<CardContent>({ empty: () => ({ schema: 1, title: blank(), steps: [blank()], source: NO_SOURCE }), Fields: CardFields, Preview: CardPreview,
    complete: (c) => full(c.title) && c.steps.every(full) && sourced(c.source) }),
  vaccine_schedule: kind<ScheduleContent>({ empty: () => ({ schema: 1, doses: [newDose()], source: NO_SOURCE }), Fields: ScheduleFields, Preview: SchedulePreview,
    complete: (s) => s.doses.every((d) => full(d.vaccine) && full(d.dose) && goodAge(d.age.value)) && sourced(s.source) }),
};
