import { useState, type FormEvent } from "react";
import { ApiError } from "../../api/client";
import type { Me, TokenPair } from "../../api/types";
import { ErrorNote, Loading } from "../../components/ui";
import { toAsciiDigits, useI18n } from "../../i18n/i18n";
import { useLoad, useSession } from "../../session";
import { weakPassword } from "./Login";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/; // the server's typing check (api/m1.py EMAIL_PATTERN)

/** The patient's password and email. Both need the current password again; a new email is used only after the code sent to
 * it comes back, and the old one stays until then. Changing the password signs out every other device (api/m1.py). */
export function Account() {
  const { t } = useI18n();
  const { api } = useSession();
  const me = useLoad(() => api.request<Me>("GET", "/me"), []);
  return (
    <>
      <h1>{t("account.title")}</h1>
      <p className="muted">{t("account.intro")}</p>
      {me.loading ? <Loading lines={2} /> : <ErrorNote error={me.error} onRetry={me.reload} />}
      {me.data && (me.data.has_password
        ? <><PasswordForm phone={me.data.phone_tail} /><EmailForm me={me.data} reload={me.reload} /></>
        : <p className="card">{t("err.password_not_set")}</p>)}
    </>
  );
}

/** A wrong current password gets its own words: the sign-in page's text speaks of the number. */
function Problem({ error }: { error: unknown }) {
  const { t } = useI18n();
  return error instanceof ApiError && error.code === "invalid_password"
    ? <p className="error-note" role="alert">{t("account.wrongCurrent")}</p> : <ErrorNote error={error} />;
}

function PasswordForm({ phone }: { phone: string }) {
  const { t } = useI18n();
  const { api, signIn } = useSession();
  const [current, setCurrent] = useState("");
  const [fresh, setFresh] = useState("");
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setDone(false);
    // the server refuses its own number too; here only the last four digits are known, so the server's check is the real one
    if (weakPassword(fresh, phone)) return setError(new ApiError(422, "weak_password", ""));
    setBusy(true);
    try {
      signIn(await api.request<TokenPair>("POST", "/me/password", { body: { current_password: current, new_password: fresh } }));
      setCurrent("");
      setFresh("");
      setDone(true);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  const type = shown ? "text" : "password";
  return (
    <form className="card" onSubmit={submit} aria-labelledby="pw-title">
      <h2 id="pw-title">{t("account.password")}</h2>
      <div className="field">
        <label htmlFor="pw-current">{t("account.current")}</label>
        <input id="pw-current" type={type} autoComplete="current-password" required maxLength={128} value={current}
               onChange={(e) => setCurrent(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="pw-new">{t("login.newPassword")}</label>
        <input id="pw-new" type={type} autoComplete="new-password" required maxLength={128} value={fresh}
               aria-describedby="pw-hint" onChange={(e) => setFresh(e.target.value)} />
        <span id="pw-hint" className="hint">{t("login.passwordHint")}</span>
      </div>
      <label className="check"><input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} /> {t("login.showPassword")}</label>
      <p className="muted">{t("account.signsOut")}</p>
      <Problem error={error} />
      {done && <p className="ok-note" role="status">{t("account.passwordDone")}</p>}
      <div className="actions"><button className="btn-primary" disabled={busy}>{t("account.savePassword")}</button></div>
    </form>
  );
}

function EmailForm({ me, reload }: { me: Me; reload: () => void }) {
  const { t } = useI18n();
  const { api } = useSession();
  const [current, setCurrent] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const run = (work: () => Promise<void>) => async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setDone(false);
    setBusy(true);
    try {
      await work();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  const ask = run(async () => {
    if (!EMAIL.test(email.trim())) throw new ApiError(422, "invalid_email", "");
    await api.request("POST", "/me/email", { body: { current_password: current, new_email: email.trim() } });
    setCurrent("");
    setSent(true);
    reload();
  });
  const confirm = run(async () => {
    await api.request("POST", "/me/email/confirm", { body: { code: toAsciiDigits(code.trim()) } });
    setCode("");
    setEmail("");
    setSent(false);
    setDone(true);
    reload();
  });
  return (
    <section className="card" aria-labelledby="email-title">
      <h2 id="email-title">{t("account.email")}</h2>
      <p>{me.email ? <>{t("account.emailNow")} <bdi className="mono" lang="en">{me.email}</bdi></> : t("account.noEmail")}</p>
      {me.email_pending && !done && <p className="muted">{t("account.pending", { email: me.email_pending })}</p>}
      {done && <p className="ok-note" role="status">{t("account.emailDone")}</p>}
      {!sent ? (
        <form onSubmit={ask}>
          <div className="field">
            <label htmlFor="email-new">{t("account.newEmail")}</label>
            <input id="email-new" type="email" autoComplete="email" required maxLength={254} value={email}
                   onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="email-current">{t("account.current")}</label>
            <input id="email-current" type="password" autoComplete="current-password" required maxLength={128} value={current}
                   onChange={(e) => setCurrent(e.target.value)} />
          </div>
          <Problem error={error} />
          <div className="actions"><button className="btn-primary" disabled={busy}>{t("account.sendCode")}</button></div>
        </form>
      ) : (
        <form onSubmit={confirm}>
          <p>{t("account.codeSent", { email: email.trim() })}</p>
          <div className="field">
            <label htmlFor="email-code">{t("login.code")}</label>
            <input id="email-code" inputMode="numeric" autoComplete="one-time-code" required maxLength={6} value={code}
                   aria-describedby="email-code-hint" onChange={(e) => setCode(e.target.value)} />
            <span id="email-code-hint" className="hint">{t("account.codeHint")}</span>
          </div>
          <Problem error={error} />
          <div className="actions">
            <button className="btn-primary" disabled={busy}>{t("account.confirm")}</button>
            <button type="button" onClick={() => { setSent(false); setError(null); }}>{t("account.otherEmail")}</button>
          </div>
        </form>
      )}
    </section>
  );
}
