import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { RELATIONSHIPS, type Dependent, type HandoverCode, type Me, type NewDependent } from "../../api/types";
import { BirthDate, birthDate, FieldError, focusField } from "../../components/Fields";
import { ErrorNote, Loading, Section } from "../../components/ui";
import { formatDate, formatNumber, formatTime, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { useLoad, useSession } from "../../session";
import { Problem } from "./Account";

/** On every page while a guardian has somebody else's record open: whose it is, as the server says it, and the way back. */
export function CareBar() {
  const { t } = useI18n();
  const { api, claims, careFor } = useSession();
  const navigate = useNavigate();
  const me = useLoad(() => api.request<Me>("GET", "/me"), [claims?.sub]);
  return (
    <div className="care-bar" role="region" aria-label={t("fam.viewing")}>
      <p role="status">{t("fam.viewing")}: <strong>{me.data?.name ?? t(me.error ? "common.error" : "common.loading")}</strong></p>
      <button type="button" onClick={() => { careFor(null); navigate("/patient/family"); }}>{t("fam.back")}</button>
    </div>
  );
}

/** 6.1: people without a phone whose record this patient keeps. Each has a record of their own; opening one changes whose record the
 * whole app shows (session.tsx careFor). */
export function Family() {
  const { t, lang } = useI18n();
  const { api, claims, careFor } = useSession();
  const navigate = useNavigate();
  const people = useLoad(() => api.request<Dependent[]>("GET", "/dependents"), []);
  const [added, setAdded] = useState<string | null>(null);
  const [handing, setHanding] = useState<string | null>(null);
  return (
    <>
      <h1>{t("fam.title")}</h1>
      <p>{t("fam.intro")}</p>
      <p className="notice">{t("fam.phones")}</p>
      {people.loading && !people.data ? <Loading lines={2} /> : <ErrorNote error={people.error} onRetry={people.reload} />}
      <div role="status">{added && <p className="ok-note">{t("fam.added", { name: added })}</p>}</div>
      {people.data?.length === 0 && <p className="muted">{t("fam.none")}</p>}
      <ul className="list">
        {people.data?.map((d) => (
          <li key={d.id} className="card" aria-labelledby={`fam-${d.id}`}>
            <h2 id={`fam-${d.id}`}>{d.name}</h2>
            <p className="muted">{t(`fam.rel.${d.relationship}`)} · {t("login.dob")}: {formatDate(d.dob, lang)}<br />
              {t("fam.hid")}: <span lang="en">{d.health_id}</span></p>
            {d.unread > 0 && <p className="notice">{t("fam.unread", { n: formatNumber(d.unread, lang) })}</p>}
            {d.deletion_due_at && <p className="notice">{t("fam.del.waiting", { date: formatDate(d.deletion_due_at, lang) })}</p>}
            <div className="actions">
              {claims?.sub === d.id ? <p className="ok-note">{t("fam.open")}</p>
                : <button type="button" className="btn-primary" onClick={() => { careFor(d.id); navigate("/patient"); }}>{t("fam.see", { name: d.name })}</button>}
              {handing !== d.id && <button type="button" aria-describedby={`fam-${d.id}`} onClick={() => setHanding(d.id)}>{t("fam.handover")}</button>}
            </div>
            {handing === d.id && <Handover person={d} onClose={() => { setHanding(null); people.reload(); }} />}
          </li>
        ))}
      </ul>
      {people.data && <Section id="fam-add" title={t("fam.addTitle")}><AddPerson onAdded={(name) => { setAdded(name); people.reload(); window.scrollTo(0, 0); }} /></Section>}
    </>
  );
}

type Field = "fam-name" | "dob" | "fam-sex" | "fam-rel" | "fam-sure"; // the ids of the fields, in their order

function AddPerson({ onAdded }: { onAdded: (name: string) => void }) {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const empty = { name: "", dob: "", sex: "", relationship: "" };
  const [draft, setDraft] = useState(empty);
  const [declared, setDeclared] = useState(false);
  const [sent, setSent] = useState(false); // tried once: only then is a missing answer pointed out
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const wrong: Partial<Record<Field, Key>> = {
    ...(!draft.name.trim() && { "fam-name": "fam.nameRequired" }),
    ...(!birthDate(draft.dob) && { dob: "err.invalid_dob" }),
    ...(!draft.sex && { "fam-sex": "err.sex_required" }),
    ...(!draft.relationship && { "fam-rel": "fam.relRequired" }),
    ...(!declared && { "fam-sure": "fam.sureRequired" }),
  };
  const said = (f: Field) => (sent ? wrong[f] : undefined);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setSent(true);
    const first = Object.keys(wrong)[0];
    if (first) return focusField(first);
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { name } = await api.request<Dependent>("POST", "/dependents", { body: {
        ...draft, name: draft.name.trim(), dob: birthDate(draft.dob)!, language: lang, declared: true } as NewDependent });
      setDraft(empty);
      setDeclared(false);
      setSent(false);
      onAdded(name);
    } catch (err) {
      setError(err);
    }
    setBusy(false);
  };
  return (
    <form className="card" onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="fam-name">{t("fam.name")}</label>
        <input id="fam-name" autoComplete="off" required maxLength={120} value={draft.name} aria-invalid={!!said("fam-name")} aria-describedby="fam-name-error"
               onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        <FieldError id="fam-name-error" error={said("fam-name")} />
      </div>
      <BirthDate value={draft.dob} error={said("dob")} onChange={(dob) => setDraft((d) => ({ ...d, dob }))} />
      <div className="field">
        <label htmlFor="fam-sex">{t("login.sex")}</label>
        <select id="fam-sex" required value={draft.sex} aria-invalid={!!said("fam-sex")} aria-describedby="fam-sex-error" onChange={(e) => setDraft({ ...draft, sex: e.target.value })}>
          <option value="" disabled>{t("login.sex.choose")}</option>
          <option value="F">{t("login.sex.F")}</option>
          <option value="M">{t("login.sex.M")}</option>
          <option value="O">{t("login.sex.O")}</option>
        </select>
        <FieldError id="fam-sex-error" error={said("fam-sex")} />
      </div>
      <div className="field">
        <label htmlFor="fam-rel">{t("fam.rel")}</label>
        <select id="fam-rel" required value={draft.relationship} aria-invalid={!!said("fam-rel")} aria-describedby="fam-rel-error"
                onChange={(e) => setDraft({ ...draft, relationship: e.target.value })}>
          <option value="" disabled>{t("login.sex.choose")}</option>
          {RELATIONSHIPS.map((r) => <option key={r} value={r}>{t(`fam.rel.${r}`)}</option>)}
        </select>
        <FieldError id="fam-rel-error" error={said("fam-rel")} />
      </div>
      <div className="field">
        <label className="check"><input id="fam-sure" type="checkbox" required checked={declared} aria-invalid={!!said("fam-sure")} aria-describedby="fam-sure-hint fam-sure-error"
                                        onChange={(e) => setDeclared(e.target.checked)} /> {t("fam.sure")}</label>
        <span id="fam-sure-hint" className="hint">{t("fam.sureHint")}</span>
        <FieldError id="fam-sure-error" error={said("fam-sure")} />
      </div>
      <ErrorNote error={error} />
      <button type="submit" className="btn-primary" aria-busy={busy} disabled={busy}>{t("fam.add")}</button>
    </form>
  );
}

/** The guardian's password, then the code the person types on their own phone (Login takeOver). */
function Handover({ person, onClose }: { person: Dependent; onClose: () => void }) {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const [password, setPassword] = useState("");
  const [given, setGiven] = useState<HandoverCode | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      setGiven(await api.request<HandoverCode>("POST", `/dependents/${person.id}/handover`, { body: { current_password: password } }));
    } catch (err) {
      setError(err);
    }
    setPassword("");
    setBusy(false);
  };
  if (given) return (
    <div className="stack" role="status">
      <h3>{t("fam.handoverSteps", { name: person.name })}</h3>
      <ol>
        <li>{t("fam.step.open")} <span lang="en" className="mono">{window.location.host}/patient/take-over</span></li>
        <li>{t("fam.step.id")} <strong lang="en" className="mono">{given.health_id}</strong></li>
        <li>{t("fam.step.code")} <strong lang="en" className="mono">{given.code}</strong></li>
        <li>{t("fam.step.own")}</li>
      </ol>
      <p>{t("fam.codeUntil", { time: formatTime(given.expires_at, lang) })}</p>
      <div className="actions"><button type="button" onClick={onClose}>{t("fam.done")}</button></div>
    </div>
  );
  return (
    <form className="stack" onSubmit={submit}>
      <p>{t("fam.handoverBody")}</p>
      <div className="field">
        <label htmlFor="fam-password">{t("fam.password")}</label>
        <input id="fam-password" type="password" autoComplete="current-password" required maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <Problem error={error} />
      <div className="actions">
        <button type="submit" className="btn-primary" aria-busy={busy} disabled={busy}>{t("fam.handoverGo")}</button>
        <button type="button" onClick={onClose}>{t("req.cancel")}</button>
      </div>
    </form>
  );
}
