import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { ApiError } from "../../api/client";
import type { DeletionDue, DeletionTerms } from "../../api/types";
import { ErrorNote } from "../../components/ui";
import { formatDate, formatNumber, useI18n } from "../../i18n/i18n";
import { forget } from "../../offline";
import { dropPush } from "../../push";
import { useLoad, useSession } from "../../session";
import { Problem } from "./Account";

/** Whose record goes: a guardian deletes the record of the person they look after, never their own account with it. */
function useWords() {
  const { t } = useI18n();
  const { claims } = useSession();
  return (key: "title" | "intro" | "nowBody" | "afterBody" | "kept" | "exportFirst" | "sure" | "waiting" | "cancel", vars?: Record<string, string>) =>
    t(`${claims?.guardian ? "fam." : ""}del.${key}` as const, vars);
}

/** On the home and account pages while the account waits to be deleted: the day, and the way back. */
export function DeletionNotice({ due, onCancelled }: { due: string; onCancelled: () => void }) {
  const { t, lang } = useI18n();
  const words = useWords();
  const { api } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.request("POST", "/me/deletion/cancel");
      onCancelled();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };
  return (
    <section className="card section" aria-labelledby="deletion-title">
      <h2 id="deletion-title">{words("waiting", { date: formatDate(due, lang) })}</h2>
      <p>{t("del.waitingBody")}</p>
      <ErrorNote error={error} />
      <div className="actions">
        <button type="button" className="btn-primary" disabled={busy} onClick={cancel}>{words("cancel")}</button>
        <Link className="btn" to="/patient/more">{t("more.export")}</Link>
      </div>
    </section>
  );
}

/** Asking for the deletion (server: erasure.py): what goes, what ends today, the file first, then the password. */
export function DeleteAccount({ onAsked }: { onAsked: () => void }) {
  const { t, lang } = useI18n();
  const words = useWords();
  const { api, claims } = useSession();
  const terms = useLoad(() => api.request<DeletionTerms>("GET", "/me/deletion"), []);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.request<DeletionDue>("POST", "/me/deletion", { body: { current_password: password } });
      if (!claims?.guardian) {
        dropPush();
        forget(); // the offline copy on this device
      }
      onAsked();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };
  const days = terms.data ? formatNumber(terms.data.days, lang) : "";
  return (
    <section className="card section" aria-labelledby="delete-title">
      <h2 id="delete-title">{words("title")}</h2>
      {!open ? <><p className="muted">{words("intro")}</p>
        <button type="button" disabled={!terms.data} onClick={() => setOpen(true)}>{t("del.open")}</button>
        <ErrorNote error={terms.error} onRetry={terms.reload} /></> : (
        <form onSubmit={submit}>
          <h3>{t("del.now")}</h3>
          <p>{words("nowBody")}</p>
          <h3>{t("del.after", { days })}</h3>
          <p>{words("afterBody")}</p>
          <p>{words("kept")}</p>
          <p>{words("exportFirst")} <Link to="/patient/more">{t("more.export")}</Link></p>
          <div className="field">
            <label htmlFor="delete-password">{t(claims?.guardian ? "fam.password" : "account.current")}</label>
            <input id="delete-password" type="password" autoComplete="current-password" required maxLength={128} value={password}
                   onChange={(e) => setPassword(e.target.value)} />
          </div>
          <label className="check"><input type="checkbox" required checked={sure} onChange={(e) => setSure(e.target.checked)} /> {words("sure", { days })}</label>
          <Problem error={error} />
          {error instanceof ApiError && error.code === "has_dependents" && <p><Link to="/patient/family">{t("fam.title")}</Link></p>}
          <div className="actions">
            <button className="btn-danger" disabled={busy}>{t("del.do")}</button>
            <button type="button" onClick={() => { setOpen(false); setPassword(""); setSure(false); setError(null); }}>{t("req.cancel")}</button>
          </div>
        </form>
      )}
    </section>
  );
}
