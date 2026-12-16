import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { ApiError } from "../../api/client";
import type { DocType, DocumentView, Me, PatientProfile } from "../../api/types";
import { CopyButton, ErrorNote, Loading, StatusChip } from "../../components/ui";
import { formatDate, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { useLoad, useSession } from "../../session";
import { DOB_MIN, dobMax, isoFromDayFirst } from "./Login";

/** UX-1: the patient's own details. The phone shows only its last four digits. Name, date of birth, sex and language can be
 * edited; the Health ID and the phone cannot. */
export function Profile() {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const me = useLoad(() => api.request<Me>("GET", "/me"), []);
  const [draft, setDraft] = useState<PatientProfile | null>(null); // the form is open while this is set
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const p = me.data;
  const sex = p && (["F", "M", "O"].includes(p.sex) ? t(`login.sex.${p.sex}` as Key) : p.sex);

  const open = () => {
    if (!p) return;
    const [y, m, d] = p.dob.split("-");
    setDraft({ name: p.name, dob: `${d}/${m}/${y}`, sex: p.sex, language: p.language });
    setSaved(false);
    setError(null);
  };

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const dob = isoFromDayFirst(draft.dob);
    if (!dob || dob < DOB_MIN || dob > dobMax()) {
      setError(new ApiError(422, "invalid_dob", ""));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.request("PUT", "/me/profile", { body: { ...draft, name: draft.name.trim(), dob } });
      setDraft(null);
      setSaved(true);
      me.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1>{t("me.title")}</h1>
      {me.loading ? <Loading lines={2} /> : <ErrorNote error={me.error} onRetry={me.reload} />}
      {saved && <p className="ok-note" role="status">{t("me.saved")}</p>}
      {draft && (
        <form className="card" onSubmit={save} noValidate>
          <ErrorNote error={error} />
          <div className="field">
            <label htmlFor="name">{t("login.name")}</label>
            <input id="name" autoComplete="name" required maxLength={120} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="dob">{t("login.dob")}</label>
            <input id="dob" inputMode="numeric" autoComplete="off" required value={draft.dob} aria-describedby="dob-hint"
                   onChange={(e) => setDraft({ ...draft, dob: e.target.value })} />
            <span id="dob-hint" className="hint">{t("f.dateHint")}</span>
          </div>
          <div className="field">
            <label htmlFor="sex">{t("login.sex")}</label>
            <select id="sex" value={draft.sex} onChange={(e) => setDraft({ ...draft, sex: e.target.value })}>
              {(["F", "M", "O"] as const).map((s) => <option key={s} value={s}>{t(`login.sex.${s}`)}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="language">{t("me.language")}</label>
            <select id="language" value={draft.language} onChange={(e) => setDraft({ ...draft, language: e.target.value as "bn" | "en" })}>
              <option value="bn">বাংলা</option>
              <option value="en">English</option>
            </select>
          </div>
          <div className="actions">
            <button type="submit" className="btn-primary" disabled={busy || !draft.name.trim()}>{t("me.save")}</button>
            <button type="button" onClick={() => setDraft(null)}>{t("me.cancel")}</button>
          </div>
        </form>
      )}
      {p && !draft && (
        <dl className="card profile">
          <dt>{t("me.healthId")}</dt><dd><bdi className="mono" lang="en">{p.health_id}</bdi> <CopyButton value={p.health_id} label="home.copy" /></dd>
          <dt>{t("login.name")}</dt><dd><bdi>{p.name}</bdi></dd>
          <dt>{t("login.dob")}</dt><dd>{formatDate(p.dob, lang)}</dd>
          <dt>{t("login.sex")}</dt><dd>{sex}</dd>
          <dt>{t("me.language")}</dt><dd>{p.language === "bn" ? "বাংলা" : "English"}</dd>
          <dt>{t("login.phone")}</dt><dd><bdi className="mono" lang="en">{"•".repeat(7) + p.phone_tail}</bdi></dd>
          <dt>{t("me.since")}</dt><dd>{formatDate(p.created_at, lang)}</dd>
        </dl>
      )}
      {p && !draft && <button type="button" onClick={open}>{t("me.edit")}</button>}
      <p className="muted">{t("me.readOnly")} <Link to="/patient/account">{t("account.title")}</Link></p>
    </>
  );
}

const DOC_TYPES: DocType[] = ["prescription", "lab_report", "discharge_summary", "other"];

/** UX-1: every document the patient uploaded, filterable by type. Only verified ones reach the timeline; the status says why
 * a document is not there yet. */
export function Records() {
  const { t, lang } = useI18n();
  const { api, claims } = useSession();
  const docs = useLoad(() => api.request<DocumentView[]>("GET", `/patients/${claims?.sub}/documents`), [claims?.sub]);
  const [type, setType] = useState<"all" | DocType>("all");
  const all = docs.data ?? [];
  const shown = all.filter((d) => type === "all" || d.doc_type === type).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    <>
      <h1>{t("records.title")}</h1>
      <p className="muted">{t("records.explain")}</p>
      <fieldset className="segmented chips">
        <legend className="sr-only">{t("tl.type")}</legend>
        {(["all", ...DOC_TYPES] as const).map((f) => (
          <label key={f}>
            <input type="radio" name="doc-type" value={f} checked={type === f} onChange={() => setType(f)} />
            {t(f === "all" ? "tl.all" : `doc.${f}` as Key)}
          </label>
        ))}
      </fieldset>
      {docs.loading ? <Loading lines={3} /> : <ErrorNote error={docs.error} onRetry={docs.reload} />}
      {!docs.loading && !docs.error && all.length === 0 && (
        <p className="muted">{t("capture.noDocs")} <Link to="/patient/capture">{t("nav.capture")}</Link></p>
      )}
      {all.length > 0 && shown.length === 0 && <p className="muted">{t("tl.noMatch")}</p>}
      <ul className="list">
        {shown.map((d) => (
          <li key={d.id}>
            <Link to={`/patient/documents/${d.id}`} className="card row">
              <span><strong>{t(`doc.${d.doc_type}`)}</strong><br /><span className="muted">{formatDate(d.created_at, lang)}</span></span>
              <StatusChip status={d.status} />
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
