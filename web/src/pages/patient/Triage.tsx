import { BriefcaseMedical, MapPin, Phone, RotateCcw } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { apiMode } from "../../api";
import { MOCK_RED_FLAG } from "../../api/mockConstants";
import type { FirstAidCard, TriageState } from "../../api/types";
import { ApiError } from "../../api/client";
import { usePageTitle } from "../../components/Controls";
import { EmergencyCard, ErrorNote, Loading, Reviewed, SourceLine } from "../../components/ui";
import { useI18n } from "../../i18n/i18n";
import { useLoad, useSession } from "../../session";

/** M7: the server checks red flags on the first message and on every answer; a match shows the emergency card and stops the
 * questions. If the triage service fails in any way, the emergency card and general advice show (FRD M7 fail-safe), never an
 * empty screen, with a line saying the check could not run. Free text is not kept after the session.
 * `patientId`: a verifier runs it with the present patient in an assisted session (primary care). */
export function Triage({ patientId }: { patientId?: string } = {}) {
  const { t } = useI18n();
  const { api } = useSession();
  const [message, setMessage] = useState("");
  const [state, setState] = useState<TriageState | null>(null);
  const [failed, setFailed] = useState(false);
  const [notBuilt, setNotBuilt] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const base = patientId ? `/patients/${patientId}/triage/sessions` : "/triage/sessions";

  async function step(call: () => Promise<TriageState>) {
    setBusy(true);
    try {
      setState(await call());
    } catch (e) {
      // say so honestly, and still fail safe; a verifier also sees why (an ended session, for one)
      if (e instanceof ApiError && (e.code === "not_built" || patientId)) setNotBuilt(e);
      setFailed(true); // fail safe: any error shows the emergency card
    } finally {
      setBusy(false);
    }
  }

  const start = (e: FormEvent) => {
    e.preventDefault();
    if (message.trim()) step(() => api.request<TriageState>("POST", base, { body: { message: message.trim() } }));
  };
  const answer = (option: string) => step(() => api.request<TriageState>("POST", `${base}/${state!.session_id}/answer`, { body: { answer: option } }));
  const restart = () => { setState(null); setFailed(false); setNotBuilt(null); setMessage(""); };

  const emergency = failed || state?.state === "emergency";
  const unavailable = failed || state?.reason === "unavailable";
  return (
    <>
      <h1>{t(patientId ? "vf.triage" : "triage.title")}</h1>
      {patientId && <p>{t("vf.triageIntro")}</p>}
      <p className="notice">{t("triage.notice")}</p>
      {emergency ? (
        <>
          <ErrorNote error={notBuilt} />
          {unavailable && <p className="error-note" role="status">{t("triage.unavailable")}</p>}
          <EmergencyCard advice={unavailable} />
          <div className="actions">{!patientId && <FirstAidLink />}
            <button type="button" onClick={restart}><RotateCcw size={18} aria-hidden="true" />{t("triage.again")}</button></div>
        </>
      ) : !state ? (
        <form onSubmit={start} className="card section" noValidate>
          {apiMode === "mock" && <p className="muted">{t("triage.demo", { flag: MOCK_RED_FLAG })}</p>}
          <div className="field">
            <label htmlFor="symptom">{t("triage.describe")}</label>
            <textarea id="symptom" rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />
          </div>
          <button type="submit" className="btn-primary" disabled={busy || !message.trim()}>{t("triage.start")}</button>
        </form>
      ) : state.state === "question" && state.question ? (
        <section className="card section" aria-labelledby="question">
          <h2 id="question"><Reviewed text={state.question.text} as="span" /></h2>
          <div className="actions">
            {state.question.options.map((o) => (
              <button key={o.id} type="button" disabled={busy} onClick={() => answer(o.id)}><Reviewed text={o.text} as="span" /></button>
            ))}
          </div>
        </section>
      ) : state.suggestion && (
        <section className="card section" aria-labelledby="suggestion">
          <h2 id="suggestion">{t("triage.suggestion")}</h2>
          <Reviewed text={state.suggestion.department} as="strong" />
          <Reviewed text={state.suggestion.reason} />
          <p className="notice">{t("triage.notice")}</p>
          <button type="button" onClick={restart}><RotateCcw size={18} aria-hidden="true" />{t("triage.again")}</button>
        </section>
      )}
    </>
  );
}

export function EmergencyPage() {
  const { t } = useI18n();
  return (
    <>
      <h1>{t("more.emergency")}</h1>
      <EmergencyCard />
      {/* the government's health line (DGHS); 999 stays first. The map search is a plain link: nothing of the record goes with it */}
      <section className="card section" aria-labelledby="other-help">
        <h2 id="other-help">{t("emergency.other")}</h2>
        <p>{t("emergency.healthLine")}</p>
        <div className="actions"><a className="btn" href="tel:16263"><Phone size={18} aria-hidden="true" />{t("emergency.call16263")}</a></div>
        <p>{t("emergency.nearbyWhat")}</p>
        <div className="actions"><a className="btn" href="https://www.google.com/maps/search/?api=1&query=hospital" target="_blank" rel="noopener noreferrer">
          <MapPin size={18} aria-hidden="true" />{t("emergency.nearby")}</a></div>
      </section>
      <div className="actions"><FirstAidLink /></div>
    </>
  );
}

const useCards = () => {
  const { api } = useSession();
  return useLoad(() => api.request<FirstAidCard[]>("GET", "/first-aid"), []);
};

/** The way to the first-aid cards, only once a clinician has approved one; nothing while it is not known. */
function FirstAidLink() {
  const { t } = useI18n();
  return useCards().data?.length
    ? <Link className="btn" to="/patient/first-aid"><BriefcaseMedical size={18} aria-hidden="true" />{t("emergency.firstAid")}</Link> : null;
}

/** First-aid cards (M7, 6.3): what one clinician wrote and another approved, as the server has it, with its source. 999 stays first. */
export function FirstAid() {
  const { t, lang } = useI18n();
  usePageTitle(t("firstAid.title"));
  const cards = useCards();
  return (
    <>
      <h1>{t("firstAid.title")}</h1>
      <EmergencyCard />
      {cards.loading && !cards.data ? <Loading /> : <ErrorNote error={cards.error} onRetry={cards.reload} />}
      {cards.data?.length === 0 && <p className="notice">{t("firstAid.none")}</p>}
      <div className="list section">
        {cards.data?.map((card) => (
          <article key={card.id} className="card stack" aria-labelledby={card.id}>
            <h2 id={card.id}>{card.title[lang]}</h2>
            <p>{card.about[lang]}</p>
            <ol>{card.steps.map((s, i) => <li key={i}>{s[lang]}</li>)}</ol>
            <SourceLine source={card.source} approvedAt={card.approved_at} />
          </article>
        ))}
      </div>
    </>
  );
}
