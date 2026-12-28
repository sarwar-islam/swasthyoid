import type { BothLanguages, CardContent } from "../../api/types";
import { SourceLine } from "../../components/ui";
import { formatNumber, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";

const blank = (): BothLanguages => ({ en: "", bn: "" });
export const EMPTY_CARD: CardContent = { schema: 1, title: blank(), steps: [blank()], source: { name: "", date: "", url: null } };
const full = (v: BothLanguages) => !!v.en.trim() && !!v.bn.trim();
export const cardComplete = (c: CardContent) => full(c.title) && c.steps.length > 0 && c.steps.every(full) && !!c.source.name.trim() && !!c.source.date;

/** The clinician's own words for one first-aid card, in both languages, and where they are from. Nothing is suggested or filled in. */
export function CardFields({ value, onChange }: { value: CardContent; onChange: (card: CardContent) => void }) {
  const { t, lang } = useI18n();
  const { title, steps, source } = value;
  const step = (i: number, change: Partial<BothLanguages>) => onChange({ ...value, steps: steps.map((s, k) => (k === i ? { ...s, ...change } : s)) });
  const input = (id: string, label: Key, text: string, set: (text: string) => void, more: { type?: string; lang?: string; max?: string } = {}) => (
    <div className="field">
      <label htmlFor={id}>{t(label)}</label>
      <input id={id} value={text} maxLength={500} onChange={(e) => set(e.target.value)} {...more} />
    </div>
  );
  return (
    <>
      {input("card-title-bn", "card.titleBn", title.bn, (bn) => onChange({ ...value, title: { ...title, bn } }), { lang: "bn" })}
      {input("card-title-en", "card.titleEn", title.en, (en) => onChange({ ...value, title: { ...title, en } }), { lang: "en" })}
      {steps.map((s, i) => (
        <fieldset key={i} className="card">
          <legend>{t("card.step", { n: formatNumber(i + 1, lang) })}</legend>
          {input(`card-step-${i}-bn`, "card.bn", s.bn, (bn) => step(i, { bn }), { lang: "bn" })}
          {input(`card-step-${i}-en`, "card.en", s.en, (en) => step(i, { en }), { lang: "en" })}
          {steps.length > 1 && <button type="button" onClick={() => onChange({ ...value, steps: steps.filter((_, k) => k !== i) })}>{t("card.removeStep", { n: formatNumber(i + 1, lang) })}</button>}
        </fieldset>
      ))}
      <button type="button" disabled={steps.length >= 30} onClick={() => onChange({ ...value, steps: [...steps, blank()] })}>{t("card.addStep")}</button>
      {input("card-source", "card.sourceName", source.name, (name) => onChange({ ...value, source: { ...source, name } }))}
      {input("card-date", "card.sourceDate", source.date, (date) => onChange({ ...value, source: { ...source, date } }), { type: "date" })}
      {input("card-url", "card.sourceUrl", source.url ?? "", (url) => onChange({ ...value, source: { ...source, url: url.trim() || null } }), { type: "url" })}
    </>
  );
}

/** Both languages side by side, as the approving clinician must read them. */
export function CardPreview({ card }: { card: CardContent }) {
  return (
    <>
      {(["bn", "en"] as const).map((l) => (
        <div key={l} lang={l}><strong>{card.title[l]}</strong><ol>{card.steps.map((s, i) => <li key={i}>{s[l]}</li>)}</ol></div>
      ))}
      <SourceLine source={card.source} />
    </>
  );
}
