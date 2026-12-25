import { MessageCircleQuestionMark, Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import type { DocumentView, EventType, TimelineEvent, VitalType } from "../../api/types";
import { byChw, ErrorNote, Loading, markOf, ProvenanceBadge, RowLink } from "../../components/ui";
import { formatEventDate, formatNumber, toAsciiDigits, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { useLoad, useSession } from "../../session";
import { byDate, currentOf, LOOK, titleOf } from "./Timeline";

/** The everyday words for each part of the record. Words only: nothing here is about health. */
const TOPICS: Array<{ words: string[]; type: EventType; vital?: VitalType }> = [
  { words: ["প্রেশার", "রক্তচাপ", "pressure", "bp"], type: "vital_reading", vital: "bp" },
  { words: ["সুগার", "শর্করা", "ডায়াবেটিস", "sugar", "glucose"], type: "vital_reading", vital: "glucose" },
  { words: ["নাড়ি", "হৃদস্পন্দন", "হার্ট রেট", "pulse", "heart rate"], type: "vital_reading", vital: "pulse" },
  { words: ["ওজন", "weight"], type: "vital_reading", vital: "weight" },
  { words: ["ওষুধ", "ঔষধ", "medicine", "medication", "tablet", "drug"], type: "medication" },
  { words: ["পরীক্ষা", "রিপোর্ট", "টেস্ট", "test", "report", "lab"], type: "lab_result" },
  { words: ["অ্যালার্জি", "এলার্জি", "allerg"], type: "allergy" },
  { words: ["টিকা", "vaccin"], type: "vaccination" },
  { words: ["ডাক্তার", "প্রেসক্রিপশন", "doctor", "prescription"], type: "prescription" },
  { words: ["রোগনির্ণয়", "diagnos"], type: "diagnosis" },
  { words: ["ফলো-আপ", "আবার দেখা", "follow-up", "follow up", "next visit"], type: "follow_up" },
  { words: ["ভর্তি", "admi"], type: "admission" },
  { words: ["ছাড়পত্র", "discharge"], type: "discharge" },
];
const NAMES = ["name_as_written", "test_name", "allergy_text", "diagnosis_text", "prescriber_name", "facility_name"];
const plain = (s: string) => toAsciiDigits(s.normalize("NFC")).toLowerCase();

/** The entries a question is about, newest first: those whose own name is in it, else everything of the kind it names. */
export function answerFrom(question: string, events: TimelineEvent[]): TimelineEvent[] {
  const q = plain(question);
  const words = q.split(/[\s,?!।;:"'()]+/);
  const says = (w: string) => (/^[a-z]{1,3}$/.test(w) ? words.includes(w) : q.includes(w));
  const topics = TOPICS.filter((x) => x.words.some((w) => says(plain(w))));
  const about = (e: TimelineEvent) => topics.some((x) => x.type === e.event_type && (!x.vital || x.vital === e.payload.vital_type));
  // a name's words of four letters or more; "Dr." and "250 mg" name nothing
  const named = (e: TimelineEvent) => NAMES.some((k) => plain(e.payload[k] ?? "").split(/[\s,.()]+/).some((w) => w.length > 3 && !/^\d/.test(w) && q.includes(w)));
  const all = currentOf(events).sort((a, b) => byDate(b, a));
  const byName = all.filter(named);
  const both = byName.filter(about);
  return both.length ? both : byName.length ? byName : all.filter(about);
}

const SHOWN = 5;
const EXAMPLES: Key[] = ["ask.ex.bp", "ask.ex.meds", "ask.ex.allergy"];

/** "Ask your record": finds the patient's own entries a question is about and shows them as written, each with its source. No language
 * model: nothing is worded, interpreted or advised here, and the question never leaves the phone. */
export function Ask() {
  const { t, lang } = useI18n();
  const { api, claims } = useSession();
  const events = useLoad(() => api.request<TimelineEvent[]>("GET", `/patients/${claims?.sub}/timeline`), [claims?.sub]);
  const docs = useLoad(() => api.request<DocumentView[]>("GET", `/patients/${claims?.sub}/documents`), [claims?.sub]);
  const [draft, setDraft] = useState("");
  const [asked, setAsked] = useState("");
  const found = asked && events.data ? answerFrom(asked, events.data) : [];
  const unread = docs.data?.filter((d) => d.status !== "verified" && d.status !== "rejected").length ?? 0;
  const submit = (e: FormEvent) => { e.preventDefault(); setAsked(draft.trim()); };
  return (
    <>
      <h1>{t("ask.title")}</h1>
      <p className="notice">{t("ask.intro")}</p>
      <form onSubmit={submit} role="search" className="card" noValidate>
        <div className="field">
          <label htmlFor="ask">{t("ask.label")}</label>
          <input id="ask" type="search" maxLength={200} value={draft} onChange={(e) => setDraft(e.target.value)} />
        </div>
        <button type="submit" className="btn-primary" disabled={!draft.trim()}><Search size={18} aria-hidden="true" />{t("ask.go")}</button>
        <p className="muted">{t("ask.examples")}</p>
        <div className="actions">{EXAMPLES.map((k) => <button key={k} type="button" onClick={() => { setDraft(t(k)); setAsked(t(k)); }}>{t(k)}</button>)}</div>
      </form>
      <ErrorNote error={events.error} onRetry={events.reload} />
      {asked && events.loading && <Loading lines={2} />}
      {asked && events.data && (
        <section className="section" aria-labelledby="ask-found">
          <h2 id="ask-found">{t("ask.found")}</h2>
          <p role="status">{found.length ? t("ask.count", { n: formatNumber(found.length, lang) }) : t("ask.nothing")}</p>
          <ul className="rows">
            {found.slice(0, SHOWN).map((e) => (
              <li key={e.event_id}>
                <RowLink to={`/patient/timeline#event-${e.event_id}`} icon={LOOK[e.event_type]} title={<bdi>{titleOf(e) ?? e.payload.prescriber_name ?? t(`tl.${e.event_type}` as Key)}</bdi>}>
                  <span className="muted">{t(e.payload.vital_type ? `vitals.${e.payload.vital_type}` as Key : `tl.${e.event_type}` as Key)} · {formatEventDate(e, lang)}</span>
                  {(["dose_instruction", "duration", "result", "unit"] as const).filter((k) => e.payload[k] && !(k === "unit" && !e.payload.result))
                    .map((k) => <span key={k}><br />{t(`f.${k}`)}: <bdi>{e.payload[k]}</bdi></span>)}
                  <br /><ProvenanceBadge value={markOf(e)} chw={byChw(e)} />
                </RowLink>
              </li>
            ))}
          </ul>
          {found.length > SHOWN && <p><Link to="/patient/timeline">{t("ask.more")}</Link></p>}
          {unread > 0 && <p className="notice"><MessageCircleQuestionMark size={18} aria-hidden="true" /> {t("ask.unread", { n: formatNumber(unread, lang) })} <Link to="/patient/records">{t("records.title")}</Link></p>}
          <p className="notice">{t("ask.consult")} <Link to="/patient/help">{t("more.help")}</Link></p>
        </section>
      )}
    </>
  );
}
