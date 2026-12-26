import { MessageCircleQuestionMark, Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import type { AiAnswer, DocumentView, EventType, HistoryKind, Me, TimelineEvent, VitalType } from "../../api/types";
import { byChw, ErrorNote, Loading, markOf, ProvenanceBadge, RowLink, useErrorText } from "../../components/ui";
import { Dictate } from "../../components/Voice";
import { formatDate, formatEventDate, formatNumber, toAsciiDigits, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { useLoad, useSession } from "../../session";
import { byDate, currentOf, kindKey, LOOK, titleOf } from "./Timeline";

/** The everyday words for each part of the record. Words only: nothing here is about health. */
const TOPICS: Array<{ words: string[]; type: EventType; vital?: VitalType; kind?: HistoryKind }> = [
  { words: ["প্রেশার", "রক্তচাপ", "pressure", "bp"], type: "vital_reading", vital: "bp" },
  { words: ["সুগার", "শর্করা", "ডায়াবেটিস", "sugar", "glucose"], type: "vital_reading", vital: "glucose" },
  { words: ["নাড়ি", "হৃদস্পন্দন", "হার্ট রেট", "pulse", "heart rate"], type: "vital_reading", vital: "pulse" },
  { words: ["ওজন", "weight"], type: "vital_reading", vital: "weight" },
  { words: ["ওষুধ", "ঔষধ", "medicine", "medication", "tablet", "drug"], type: "medication" },
  { words: ["ওষুধ", "ঔষধ", "medicine", "medication"], type: "own_history", kind: "medicine" },
  { words: ["পরীক্ষা", "রিপোর্ট", "টেস্ট", "test", "report", "lab"], type: "lab_result" },
  { words: ["অ্যালার্জি", "এলার্জি", "allerg"], type: "allergy" },
  { words: ["অ্যালার্জি", "এলার্জি", "allerg"], type: "own_history", kind: "allergy" },
  { words: ["টিকা", "vaccin"], type: "vaccination" },
  { words: ["উপসর্গ", "লক্ষণ", "symptom"], type: "symptom" },
  { words: ["অপারেশন", "operation", "surgery"], type: "own_history", kind: "operation" },
  { words: ["পরিবার", "বংশ", "family"], type: "own_history", kind: "family" },
  { words: ["দীর্ঘদিনের রোগ", "long-term"], type: "own_history", kind: "condition" },
  { words: ["ডাক্তার", "প্রেসক্রিপশন", "doctor", "prescription"], type: "prescription" },
  { words: ["রোগনির্ণয়", "diagnos"], type: "diagnosis" },
  { words: ["ফলো-আপ", "আবার দেখা", "follow-up", "follow up", "next visit"], type: "follow_up" },
  { words: ["ভর্তি", "admi"], type: "admission" },
  { words: ["ছাড়পত্র", "discharge"], type: "discharge" },
];
const NAMES = ["name_as_written", "test_name", "allergy_text", "diagnosis_text", "symptom_text", "history_text", "prescriber_name", "facility_name"];
const plain = (s: string) => toAsciiDigits(s.normalize("NFC")).toLowerCase();

/** The entries a question is about, newest first: those whose own name is in it, else everything of the kind it names. */
export function answerFrom(question: string, events: TimelineEvent[]): TimelineEvent[] {
  const q = plain(question);
  const words = q.split(/[\s,?!।;:"'()]+/);
  const says = (w: string) => (/^[a-z]{1,3}$/.test(w) ? words.includes(w) : q.includes(w));
  const topics = TOPICS.filter((x) => x.words.some((w) => says(plain(w))));
  const about = (e: TimelineEvent) => topics.some((x) => x.type === e.event_type && (!x.vital || x.vital === e.payload.vital_type)
    && (!x.kind || x.kind === e.payload.history_kind));
  // a name's words of four letters or more; "Dr." and "250 mg" name nothing
  const named = (e: TimelineEvent) => NAMES.some((k) => plain(e.payload[k] ?? "").split(/[\s,.()]+/).some((w) => w.length > 3 && !/^\d/.test(w) && q.includes(w)));
  const all = currentOf(events).sort((a, b) => byDate(b, a));
  const byName = all.filter(named);
  const both = byName.filter(about);
  return both.length ? both : byName.length ? byName : all.filter(about);
}

const SHOWN = 5;
const EXAMPLES: Key[] = ["ask.ex.bp", "ask.ex.meds", "ask.ex.allergy"];
const AI_WAIT_MS = 60_000; // the server gives the AI 45 seconds

/** An entry as written: what it is, its date, how to take it or its result, and who checked it. */
export function EntryLines({ event: e }: { event: TimelineEvent }) {
  const { t, lang } = useI18n();
  return (
    <>
      <span className="muted">{t(e.payload.vital_type ? `vitals.${e.payload.vital_type}` as Key : kindKey(e))} · {formatEventDate(e, lang)}</span>
      {(["dose_instruction", "duration", "result", "unit", "severity", "since_text"] as const).filter((k) => e.payload[k] && !(k === "unit" && !e.payload.result))
        .map((k) => <span key={k}><br />{t(`f.${k}`)}: <bdi>{e.payload[k]}</bdi></span>)}
      <br /><ProvenanceBadge value={markOf(e)} chw={byChw(e)} />
    </>
  );
}
export const useEntryTitle = () => {
  const { t } = useI18n();
  return (e: TimelineEvent) => titleOf(e) ?? e.payload.prescriber_name ?? t(`tl.${e.event_type}` as Key);
};

/** One question and what came back: `ai` is null when no AI was asked, or the reason it gave no answer. */
interface Turn { id: number; question: string; ai: AiAnswer | "waiting" | { error: unknown } | null }

/** The AI's sentence: its own words as text, and each value from the record in its place. */
function Sentence({ parts, events }: { parts: NonNullable<AiAnswer["parts"]>; events: TimelineEvent[] }) {
  const { t, lang } = useI18n();
  const shown = (p: Exclude<NonNullable<AiAnswer["parts"]>[number], string>) => {
    const event = events.find((e) => e.event_id === p.event_id);
    return p.field === "date" && event ? formatEventDate(event, lang) : p.field.endsWith("_date") ? formatDate(p.value, lang)
      : p.field === "vital_type" ? t(`vitals.${p.value}` as Key) : p.field === "context" ? t(`vitals.ctx.${p.value}` as Key) : p.value;
  };
  return <p className="ai-says">{parts.map((p, i) => (typeof p === "string" ? p : <strong key={i}><bdi>{shown(p)}</bdi></strong>))}</p>;
}

/** What is shown under one question. With no usable AI answer it is the search by words, which needs no server. */
function Answer({ turn, events, latest }: { turn: Turn; events: TimelineEvent[]; latest: boolean }) {
  const { t, lang } = useI18n();
  const nameOf = useEntryTitle();
  const text = useErrorText();
  const { ai } = turn;
  if (ai === "waiting") return <><p role="status">{t("ask.wait")}</p><Loading lines={2} /></>;
  const answer = ai && !("error" in ai) ? ai : null;
  if (answer?.kind === "advice") {
    return <p className="notice" role={latest ? "status" : undefined}>{t("ask.advice")} <Link to="/patient/medicines">{t("med.title")}</Link> · <Link to="/patient/lab-tests">{t("lt.title")}</Link></p>;
  }
  const picked = answer?.kind === "record" ? answer.sources.map((id) => events.find((e) => e.event_id === id)).filter((e): e is TimelineEvent => !!e) : null;
  const found = picked ?? answerFrom(turn.question, events);
  return (
    <>
      {ai && "error" in ai && <p className="notice">{text(ai.error)} {t("ask.byWords")}</p>}
      {answer?.parts && <><Sentence parts={answer.parts} events={events} /><p className="muted">{t("ask.by")}</p></>}
      <p role={latest ? "status" : undefined}>{!found.length ? t("ask.nothing") : picked ? t("ask.noWords") : t("ask.count", { n: formatNumber(found.length, lang) })}</p>
      <ul className="rows">
        {found.slice(0, picked ? undefined : SHOWN).map((e) => (
          <li key={e.event_id}>
            <RowLink to={`/patient/timeline#event-${e.event_id}`} icon={LOOK[e.event_type]} title={<bdi>{nameOf(e)}</bdi>}><EntryLines event={e} /></RowLink>
          </li>
        ))}
      </ul>
      {!picked && found.length > SHOWN && <p><Link to="/patient/timeline">{t("ask.more")}</Link></p>}
      {answer && answer.left_out > 0 && <p className="muted">{t("ask.leftOut", { n: formatNumber(answer.left_out, lang) })}</p>}
    </>
  );
}

/** "Ask your record". By default it finds the patient's own entries a question is about by its words, on the phone, with no AI. A patient
 * who turns the AI on may ask freely: the model picks the entries and words a sentence, the server fills in every value and checks the
 * rest (swasthyoid/ask.py). Either way nothing is explained or advised here, and the questions are gone when the page closes. */
export function Ask() {
  const { t, lang } = useI18n();
  const { api, claims } = useSession();
  const events = useLoad(() => api.request<TimelineEvent[]>("GET", `/patients/${claims?.sub}/timeline`), [claims?.sub]);
  const docs = useLoad(() => api.request<DocumentView[]>("GET", `/patients/${claims?.sub}/documents`), [claims?.sub]);
  const me = useLoad(() => api.request<Me>("GET", "/me"), []);
  const [chosen, setChosen] = useState<boolean | null>(null); // the answer to the last change, until /me loads again
  const [switchError, setSwitchError] = useState<unknown>(null);
  const [draft, setDraft] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]); // the newest first
  const unread = docs.data?.filter((d) => d.status !== "verified" && d.status !== "rejected").length ?? 0;
  const aiOn = (chosen ?? me.data?.ai_chat_opt_in ?? false) && Boolean(me.data?.cloud_ai_available);
  const waiting = turns[0]?.ai === "waiting";
  const ask = async (question: string) => {
    if (!question || waiting) return;
    const id = (turns[0]?.id ?? 0) + 1;
    setTurns([{ id, question, ai: aiOn ? "waiting" : null }, ...turns]);
    if (!aiOn) return;
    const previous = turns.slice(0, 3).map((x) => x.question).reverse();
    const ai = await api.request<AiAnswer>("POST", "/me/ask", { body: { question, previous, language: lang }, waitMs: AI_WAIT_MS }).catch((error: unknown) => ({ error }));
    setTurns((all) => all.map((x) => (x.id === id ? { ...x, ai } : x)));
  };
  const submit = (e: FormEvent) => { e.preventDefault(); ask(draft.trim()); };
  const turnAi = async (on: boolean) => {
    setSwitchError(null);
    try {
      setChosen((await api.request<Me>("PUT", "/me/ai-chat", { body: { opt_in: on } })).ai_chat_opt_in);
    } catch (e) {
      setSwitchError(e);
    }
  };
  return (
    <>
      <h1>{t("ask.title")}</h1>
      <p className="notice">{t(aiOn ? "ask.introAi" : "ask.intro")}</p>
      <form onSubmit={submit} role="search" className="card" noValidate>
        <div className="field">
          <label htmlFor="ask">{t("ask.label")}</label>
          <input id="ask" type="search" maxLength={aiOn ? 300 : 200} value={draft} onChange={(e) => setDraft(e.target.value)} />
        </div>
        <div className="actions">
          <button type="submit" className="btn-primary" disabled={!draft.trim() || waiting}><Search size={18} aria-hidden="true" />{t("ask.go")}</button>
          <Dictate onText={(said) => setDraft((d) => `${d} ${said}`.trim())} />
        </div>
        <p className="muted">{t("ask.examples")}</p>
        <div className="actions">{EXAMPLES.map((k) => <button key={k} type="button" disabled={waiting} onClick={() => { setDraft(t(k)); ask(t(k)); }}>{t(k)}</button>)}</div>
      </form>
      <ErrorNote error={events.error} onRetry={events.reload} />
      {turns.length > 0 && events.loading && <Loading lines={2} />}
      {events.data && turns.map((turn, i) => (
        <section key={turn.id} className="section" aria-labelledby={`ask-${turn.id}`}>
          <h2 id={`ask-${turn.id}`}><bdi>{turn.question}</bdi></h2>
          <Answer turn={turn} events={events.data!} latest={i === 0} />
        </section>
      ))}
      {events.data && turns.length > 0 && !waiting && <>
        {unread > 0 && <p className="notice section"><MessageCircleQuestionMark size={18} aria-hidden="true" /> {t("ask.unread", { n: formatNumber(unread, lang) })} <Link to="/patient/records">{t("records.title")}</Link></p>}
        <p className="notice section">{t("ask.consult")} <Link to="/patient/help">{t("more.help")}</Link></p>
      </>}
      {(me.data?.cloud_ai_available || me.data?.ai_chat_opt_in) && (
        <div className="card section">
          <label className="switch">
            <input type="checkbox" role="switch" checked={chosen ?? me.data.ai_chat_opt_in} aria-describedby="ask-ai-note" onChange={(e) => turnAi(e.target.checked)} />
            {t("ask.ai")}
          </label>
          <p id="ask-ai-note" className="muted">{t("ask.aiNote")}</p>
          <ErrorNote error={switchError} />
        </div>
      )}
    </>
  );
}
