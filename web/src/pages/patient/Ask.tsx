import { FileText, MessageCircleQuestionMark, Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import type { AiAnswer, DocType, DocumentView, EventType, HistoryKind, Me, TimelineEvent, VitalType } from "../../api/types";
import { byChw, ErrorNote, Loading, markOf, ProvenanceBadge, RowLink, useErrorText } from "../../components/ui";
import { Dictate } from "../../components/Voice";
import { formatDate, formatEventDate, formatNumber, toAsciiDigits, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { useLoad, useSession } from "../../session";
import { byDate, currentOf, kindKey, LOOK, titleOf } from "./Timeline";

const MEDICINE = ["ওষুধ", "ঔষধ", "ঔষুধ", "ওষধ", "মেডিসিন", "ট্যাবলেট", "medicin", "medication", "tablet", "drug", "oshud", "osud", "oushod", "ousud"];
const ALLERGY = ["লার্জি", "allerg", "alergy", "elarji"]; // the end that every Bangla spelling of it shares
/** The everyday words for each part of the record, in the spellings people type. Words only: nothing here is about health. `papers`: the
 * kinds of document that such entries are taken from. */
const TOPICS: Array<{ words: string[]; type: EventType; vital?: VitalType; kind?: HistoryKind; papers?: DocType[] }> = [
  { words: ["প্রেশার", "প্রেসার", "রক্তচাপ", "বিপি", "pressure", "presar", "bp"], type: "vital_reading", vital: "bp" },
  { words: ["সুগার", "শর্করা", "গ্লুকোজ", "ডায়াবেটিস", "ডায়বেটিস", "sugar", "glucose", "diabet"], type: "vital_reading", vital: "glucose" },
  { words: ["নাড়ি", "পালস", "হৃদস্পন্দন", "হার্ট রেট", "হার্টবিট", "pulse", "heart rate", "heartbeat"], type: "vital_reading", vital: "pulse" },
  { words: ["ওজন", "weight", "ojon"], type: "vital_reading", vital: "weight" },
  { words: MEDICINE, type: "medication", papers: ["prescription", "discharge_summary"] },
  { words: MEDICINE, type: "own_history", kind: "medicine" },
  { words: ["পরীক্ষা", "রিপোর্ট", "টেস্ট", "test", "report", "lab", "porikkha"], type: "lab_result", papers: ["lab_report"] },
  { words: ALLERGY, type: "allergy" },
  { words: ALLERGY, type: "own_history", kind: "allergy" },
  { words: ["টিকা", "ভ্যাকসিন", "vaccin", "tika"], type: "vaccination" },
  { words: ["উপসর্গ", "লক্ষণ", "symptom"], type: "symptom" },
  { words: ["অপারেশন", "operation", "surgery"], type: "own_history", kind: "operation" },
  { words: ["পরিবার", "বংশ", "family"], type: "own_history", kind: "family" },
  { words: ["দীর্ঘদিনের রোগ", "long-term"], type: "own_history", kind: "condition" },
  { words: ["ডাক্তার", "প্রেসক্রিপশন", "doctor", "prescription", "daktar"], type: "prescription" },
  { words: ["রোগনির্ণয়", "diagnos"], type: "diagnosis" },
  { words: ["ফলো-আপ", "আবার দেখা", "follow-up", "follow up", "next visit"], type: "follow_up" },
  { words: ["ভর্তি", "admi"], type: "admission" },
  { words: ["ছাড়পত্র", "discharge"], type: "discharge" },
];
const NEWEST = ["শেষ", "সর্বশেষ", "সাম্প্রতিক", "নতুন", "লেটেস্ট", "last", "latest", "newest", "recent", "shesh", "sesh"]; // _LAST in swasthyoid/ask.py, less "current"
const NAMES = ["name_as_written", "test_name", "allergy_text", "diagnosis_text", "symptom_text", "history_text", "prescriber_name", "facility_name"];
const plain = (s: string) => toAsciiDigits(s.normalize("NFC")).toLowerCase();
const wordsOf = (question: string) => plain(question).split(/[\s,?!।;:"'()]+/);
const isNewest = (word: string) => NEWEST.some((w) => word.startsWith(plain(w)));

/** The parts of the record a question names. */
function topicsOf(question: string) {
  const words = wordsOf(question).filter((w) => !isNewest(w)); // "latest" is no "test"
  const q = words.join(" ");
  const says = (w: string) => (/^[a-z]{1,3}$/.test(w) ? words.includes(w) : q.includes(w));
  return TOPICS.filter((x) => x.words.some((w) => says(plain(w))));
}

/** The entries a question is about, newest first: those whose own name is in it, else everything of the kind it names. */
export function answerFrom(question: string, events: TimelineEvent[]): TimelineEvent[] {
  const q = plain(question);
  const topics = topicsOf(question);
  const about = (e: TimelineEvent) => topics.some((x) => x.type === e.event_type && (!x.vital || x.vital === e.payload.vital_type)
    && (!x.kind || x.kind === e.payload.history_kind));
  // a name's words of four letters or more; "Dr." and "250 mg" name nothing
  const named = (e: TimelineEvent) => NAMES.some((k) => plain(e.payload[k] ?? "").split(/[\s,.()]+/).some((w) => w.length > 3 && !/^\d/.test(w) && q.includes(w)));
  const all = currentOf(events).sort((a, b) => byDate(b, a));
  const byName = all.filter(named);
  const both = byName.filter(about);
  return both.length ? both : byName.length ? byName : all.filter(about);
}

/** Of those, when the question is for the last one: each kind's newest day. */
export function lastOf(question: string, found: TimelineEvent[]): TimelineEvent[] {
  const kind = (e: TimelineEvent) => [e.event_type, e.payload.vital_type, e.payload.history_kind].join();
  return wordsOf(question).some(isNewest) ? found.filter((e) => e.date === found.find((x) => kind(x) === kind(e))!.date) : found;
}

/** The checked papers of the kind a question is about with no such entry of their own: what is on them was kept only as text. */
export function papersFor(question: string, events: TimelineEvent[], docs: DocumentView[]): DocumentView[] {
  const topics = topicsOf(question);
  return docs.filter((d) => d.status === "verified" && topics.some((x) => x.papers?.includes(d.doc_type)
    && !events.some((e) => e.event_type === x.type && e.source_document_id === d.id)));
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

/** One question and what came back. `ai`: "record" while the record is read again, "waiting" while the AI is asked, then its answer or the
 * reason it gave none; null when no AI was asked. */
interface Turn { id: number; question: string; ai: AiAnswer | "record" | "waiting" | { error: unknown } | null }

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

/** What is shown under one question: at once what its words find in the record, which needs no AI; the AI's sentence and its choice of
 * entries when they come. */
function Answer({ turn, events, docs, latest }: { turn: Turn; events: TimelineEvent[]; docs: DocumentView[]; latest: boolean }) {
  const { t, lang } = useI18n();
  const nameOf = useEntryTitle();
  const text = useErrorText();
  const { ai } = turn;
  const answer = ai && typeof ai === "object" && !("error" in ai) ? ai : null;
  const advice = answer?.kind === "advice";
  const cited = (answer?.sources ?? []).map((id) => events.find((e) => e.event_id === id)).filter((e): e is TimelineEvent => !!e);
  const byWords = answerFrom(turn.question, events);
  const found = cited.length ? cited : lastOf(turn.question, byWords);
  const others = byWords.filter((e) => !found.includes(e)); // the AI's few sentences cannot name every medicine, "the last three" are more than one: none is hidden
  const papers = advice ? [] : papersFor(turn.question, events, docs);
  const role = latest ? "status" : undefined;
  const rows = (entries: TimelineEvent[], most = SHOWN) => (
    <>
      <ul className="rows">
        {entries.slice(0, most).map((e) => (
          <li key={e.event_id}>
            <RowLink to={`/patient/timeline#event-${e.event_id}`} icon={LOOK[e.event_type]} title={<bdi>{nameOf(e)}</bdi>}><EntryLines event={e} /></RowLink>
          </li>
        ))}
      </ul>
      {entries.length > most && <p><Link to="/patient/timeline">{t("ask.more")}</Link></p>}
    </>
  );
  if (ai === "record" || (ai === "waiting" && !found.length && !papers.length)) return <>{ai === "waiting" && <p role="status">{t("ask.wait")}</p>}<Loading lines={2} /></>;
  return (
    <>
      {ai === "waiting" && <p role="status" className="muted">{t("ask.wait")}</p>}
      {advice && <p className="notice" role={role}>{t("ask.advice")} <Link to="/patient/medicines">{t("med.title")}</Link> · <Link to="/patient/lab-tests">{t("lt.title")}</Link></p>}
      {answer?.parts && <><Sentence parts={answer.parts} events={events} /><p className="muted">{t("ask.by")}</p></>}
      {found.length > 0 ? <p role={role}>{advice ? t("ask.found") : cited.length ? t("ask.noWords") : t("ask.count", { n: formatNumber(found.length, lang) })}</p>
        : !advice && !papers.length && <p role={role}>{t("ask.nothing")}</p>}
      {found.length > 0 && rows(found, cited.length || SHOWN)}
      {others.length > 0 && <details><summary>{t("ask.others", { n: formatNumber(others.length, lang) })}</summary>{rows(others)}</details>}
      {papers.length > 0 && (
        <>
          <p role={role}>{t("ask.papers")}</p>
          <ul className="rows">
            {papers.map((d) => (
              <li key={d.id}><RowLink to={`/patient/documents/${d.id}`} icon={FileText} title={t(`doc.${d.doc_type}`)}><span className="muted">{formatDate(d.created_at, lang)}</span></RowLink></li>
            ))}
          </ul>
        </>
      )}
      {answer && answer.left_out > 0 && <p className="muted">{t("ask.leftOut", { n: formatNumber(answer.left_out, lang) })}</p>}
      {ai && typeof ai === "object" && "error" in ai && <p className="muted">{text(ai.error)} {t("ask.byWords")}</p>}
    </>
  );
}

/** "Ask your record". It finds the patient's own entries a question is about by its words, on the phone, with no AI. A patient who turns
 * the AI on may also ask freely: the model picks the entries and words a sentence, the server fills in every value and checks the
 * rest (swasthyoid/ask.py). Either way nothing is explained or advised here, and the questions are gone when the page closes. */
export function Ask() {
  const { t, lang } = useI18n();
  const { api, claims } = useSession();
  const read = () => Promise.all([api.request<TimelineEvent[]>("GET", `/patients/${claims?.sub}/timeline`), api.request<DocumentView[]>("GET", `/patients/${claims?.sub}/documents`)]);
  const loaded = useLoad(read, [claims?.sub]);
  const [newer, setNewer] = useState<typeof loaded.data>(); // as of the last question: a paper may have been saved since this page was opened
  const [events, docs = []] = newer ?? loaded.data ?? [];
  const me = useLoad(() => api.request<Me>("GET", "/me"), []);
  const [chosen, setChosen] = useState<boolean | null>(null); // the answer to the last change, until /me loads again
  const [switchError, setSwitchError] = useState<unknown>(null);
  const [draft, setDraft] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]); // the newest first
  const unread = docs.filter((d) => d.status !== "verified" && d.status !== "rejected").length;
  const aiOn = (chosen ?? me.data?.ai_chat_opt_in ?? false) && Boolean(me.data?.cloud_ai_available);
  const waiting = turns[0]?.ai === "record" || turns[0]?.ai === "waiting";
  const ask = async (question: string) => {
    if (!question || waiting) return;
    const id = (turns[0]?.id ?? 0) + 1;
    const set = (ai: Turn["ai"]) => setTurns((all) => all.map((x) => (x.id === id ? { ...x, ai } : x)));
    setTurns([{ id, question, ai: "record" }, ...turns]);
    await read().then(setNewer, () => undefined); // no connection: what is here already
    if (!aiOn) return set(null);
    set("waiting");
    const previous = turns.slice(0, 3).map((x) => x.question).reverse();
    set(await api.request<AiAnswer>("POST", "/me/ask", { body: { question, previous, language: lang }, waitMs: AI_WAIT_MS }).catch((error: unknown) => ({ error })));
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
      {!events && <ErrorNote error={loaded.error} onRetry={loaded.reload} />}
      {turns.length > 0 && !events && loaded.loading && <Loading lines={2} />}
      {events && turns.map((turn, i) => (
        <section key={turn.id} className="section" aria-labelledby={`ask-${turn.id}`}>
          <h2 id={`ask-${turn.id}`}><bdi>{turn.question}</bdi></h2>
          <Answer turn={turn} events={events} docs={docs} latest={i === 0} />
        </section>
      ))}
      {events && turns.length > 0 && !waiting && <>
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
