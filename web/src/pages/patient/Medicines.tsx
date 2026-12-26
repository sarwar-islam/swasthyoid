import { ExternalLink, Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useLocation } from "react-router";
import type { Medicine, MedicineInfo, MedicineSearch, SameMedicines } from "../../api/types";
import { ErrorNote, Loading } from "../../components/ui";
import { useI18n } from "../../i18n/i18n";
import { useLoad, useSession } from "../../session";

/** What the source says each ingredient is used for. The source's own English words, never rewritten or translated here. */
function About({ medicine }: { medicine: Medicine }) {
  const { t } = useI18n();
  const { api } = useSession();
  const { ingredients, form } = medicine;
  const info = useLoad(() => api.request<{ items: MedicineInfo[] }>("POST", "/medicines/about", { body: { ingredients, form } }), []);
  if (info.loading) return <Loading lines={2} />;
  if (!info.data) return <ErrorNote error={info.error} onRetry={info.reload} />;
  return (
    <div className="stack">
      {info.data.items.some((i) => i.summary) && <p className="muted">{t("med.english")}</p>}
      {info.data.items.map((i) => (
        <section key={i.ingredient} aria-label={i.ingredient}>
          <h4><bdi>{i.ingredient}</bdi></h4>
          {i.antibiotic && <p className="notice"><strong>{t("med.antibiotic")}</strong> {t("med.antibiotic.what")}</p>}
          {i.summary && i.url ? (
            <>
              {i.title?.toLowerCase() !== i.ingredient.toLowerCase() && <p className="muted">{t("med.alsoCalled", { name: i.title ?? "" })}</p>}
              <p lang="en">{i.summary}</p>
              <a href={i.url} target="_blank" rel="noreferrer">{t("med.read")} <ExternalLink size={16} aria-hidden="true" /></a>
            </>
          ) : <p>{t("med.noInfo")}</p>}
        </section>
      ))}
    </div>
  );
}

/** Registered products with the same content. A list of facts: it never says that one may replace another. */
function Brands({ medicine: m }: { medicine: Medicine }) {
  const { t } = useI18n();
  const { api } = useSession();
  const { ingredients, strength, form } = m;
  const found = useLoad(() => api.request<SameMedicines>("POST", "/medicines/brands", { body: { ingredients, strength, form } }), []);
  if (found.loading) return <Loading lines={2} />;
  if (!found.data) return <ErrorNote error={found.error} onRetry={found.reload} />;
  const others = found.data.items.filter((i) => i.name !== m.name || i.company !== m.company);
  return (
    <section aria-label={t("med.brands")} className="stack">
      <p className="notice">{t("med.brands.ask")}</p>
      {others.length ? <ul>{others.map((i) => <li key={`${i.name}|${i.company}`}><bdi>{i.name}</bdi>{i.company && <span className="muted"> · <bdi>{i.company}</bdi></span>}</li>)}</ul>
        : <p>{t("med.brands.none")}</p>}
      {found.data.more && <p className="muted">{t("med.brands.more")}</p>}
    </section>
  );
}

function MedicineCard({ medicine: m, onSame }: { medicine: Medicine; onSame: (ingredient: string) => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [brands, setBrands] = useState(false);
  return (
    <li className="card stack">
      <h3><bdi>{[m.name, m.form, m.strength].filter(Boolean).join(" · ")}</bdi></h3>
      <p>{t("med.ingredient")}: <bdi>{m.ingredients.join(" + ")}</bdi>{m.company && <><br /><span className="muted">{t("med.company")}: <bdi>{m.company}</bdi></span></>}</p>
      {m.ingredients.length > 0 && (
        <div className="actions">
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{t("med.use")}</button>
          {m.strength && m.form && <button type="button" aria-expanded={brands} onClick={() => setBrands(!brands)}>{t("med.brands")}</button>}
          {m.ingredients.length === 1 && <button type="button" onClick={() => onSame(m.ingredients[0])}>{t("med.same")}</button>}
        </div>
      )}
      {open && <About medicine={m} />}
      {brands && <Brands medicine={m} />}
    </li>
  );
}

function Results({ query, onSame }: { query: string; onSame: (ingredient: string) => void }) {
  const { t } = useI18n();
  const { api } = useSession();
  const found = useLoad(() => api.request<MedicineSearch>("POST", "/medicines/search", { body: { query } }), []);
  if (found.loading) return <Loading lines={3} />;
  if (!found.data) return <ErrorNote error={found.error} onRetry={found.reload} />;
  const { items, more } = found.data;
  if (!items.length) return <p role="status">{t("med.none")}</p>;
  return (
    <section className="section stack" aria-labelledby="med-results">
      <h2 id="med-results">{t("med.results")}</h2>
      <p role="status">{t("med.pick")}</p>
      <ul className="list stack">
        {items.map((m) => <MedicineCard key={JSON.stringify(m)} medicine={m} onSame={onSame} />)}
      </ul>
      {more && <p className="muted">{t("med.more")}</p>}
    </section>
  );
}

/** "What is this medicine?": a registered product's facts and what its ingredients are generally used for (swasthyoid/medicines.py).
 * No dose, price or advice; the patient picks the product. Opened from a timeline medicine, it searches for that name at once. */
export function Medicines() {
  const { t } = useI18n();
  const given = String((useLocation().state as { query?: unknown } | null)?.query ?? "").slice(0, 100).trim();
  const [text, setText] = useState(given);
  const [asked, setAsked] = useState({ query: given, round: 0 });
  const ask = (query: string) => { setText(query); setAsked({ query, round: asked.round + 1 }); };
  const submit = (e: FormEvent) => { e.preventDefault(); ask(text.trim()); };
  return (
    <>
      <h1>{t("med.title")}</h1>
      <p className="notice">{t("med.warning")}</p>
      <form className="stack" onSubmit={submit}>
        <div className="field">
          <label htmlFor="med-name">{t("med.label")}</label>
          <input id="med-name" type="search" value={text} onChange={(e) => setText(e.target.value)} required minLength={3} maxLength={100}
            autoComplete="off" aria-describedby="med-hint" />
          <p id="med-hint" className="hint">{t("med.hint")}</p>
        </div>
        <button type="submit" className="btn-primary"><Search size={18} aria-hidden="true" />{t("med.search")}</button>
      </form>
      {asked.query.length >= 3 && <Results key={asked.round} query={asked.query} onSame={ask} />}
      <p className="muted">{t("med.source")}</p>
    </>
  );
}
