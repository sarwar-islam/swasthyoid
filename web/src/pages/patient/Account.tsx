import { useState, type FormEvent } from "react";
import { ApiError } from "../../api/client";
import type { ChangePhoneBody, Me, TokenPair } from "../../api/types";
import { ErrorNote, Loading } from "../../components/ui";
import { localDigits, toAsciiDigits, useI18n } from "../../i18n/i18n";
import { useLoad, useSession } from "../../session";
import { DeleteAccount, DeletionNotice } from "./Deletion";
import { weakPassword } from "./Login";

/** The patient's password, sign-in number and deleting the account. Each needs the current password again. Changing the password signs out every other
 * device (api/m1.py). */
export function Account() {
  const { t } = useI18n();
  const { api, claims } = useSession();
  const me = useLoad(() => api.request<Me>("GET", "/me"), []);
  return (
    <>
      <h1>{t("account.title")}</h1>
      <p className="muted">{t(claims?.guardian ? "fam.accountIntro" : "account.intro")}</p>
      {me.loading ? <Loading lines={2} /> : <ErrorNote error={me.error} onRetry={me.reload} />}
      {me.data && (me.data.has_password
        ? <>
          {me.data.deletion_due_at && <DeletionNotice due={me.data.deletion_due_at} onCancelled={me.reload} />}
          {!claims?.guardian && <><PasswordForm phone={me.data.phone_tail ?? ""} /><PhoneForm tail={me.data.phone_tail ?? ""} reload={me.reload} /></>}
          {!me.data.deletion_due_at && <DeleteAccount onAsked={() => { me.reload(); window.scrollTo(0, 0); }} />}
        </>
        : <p className="card">{t("err.password_not_set")}</p>)}
    </>
  );
}

/** A wrong current password gets its own words: the sign-in page's text speaks of the number. */
export function Problem({ error }: { error: unknown }) {
  const { t } = useI18n();
  return error instanceof ApiError && error.code === "invalid_password"
    ? <p className="error-note" role="alert">{t("account.wrongCurrent")}</p> : <ErrorNote error={error} />;
}

/** Also on the staff account page (components/Sessions.tsx), where the number is not known: `phone` is then empty. */
export function PasswordForm({ phone }: { phone: string }) {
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

/** A new number to sign in with. As at sign-up it is not checked (there is no SMS), so the page says to look at it again. */
function PhoneForm({ tail, reload }: { tail: string; reload: () => void }) {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const [current, setCurrent] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setDone(false);
    setBusy(true);
    try {
      await api.request<Me>("POST", "/me/phone", { body: { current_password: current, new_phone: toAsciiDigits(phone.trim()) } satisfies ChangePhoneBody });
      setCurrent("");
      setPhone("");
      setDone(true);
      reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="card section" onSubmit={submit} aria-labelledby="phone-title">
      <h2 id="phone-title">{t("account.phone")}</h2>
      <p>{t("account.phoneNow", { tail: localDigits(tail, lang) })}</p>
      <div className="field">
        <label htmlFor="phone-new">{t("account.newPhone")}</label>
        <input id="phone-new" type="tel" inputMode="tel" autoComplete="tel" required maxLength={20} value={phone} aria-describedby="phone-hint"
               onChange={(e) => setPhone(e.target.value)} />
        <span id="phone-hint" className="hint">{t("account.phoneHint")}</span>
      </div>
      <div className="field">
        <label htmlFor="phone-current">{t("account.current")}</label>
        <input id="phone-current" type="password" autoComplete="current-password" required maxLength={128} value={current}
               onChange={(e) => setCurrent(e.target.value)} />
      </div>
      <Problem error={error} />
      {done && <p className="ok-note" role="status">{t("account.phoneDone")}</p>}
      <div className="actions"><button className="btn-primary" disabled={busy}>{t("account.savePhone")}</button></div>
    </form>
  );
}
