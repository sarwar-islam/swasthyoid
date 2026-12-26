import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { ApiError } from "../../api/client";
import { apiMode } from "../../api";
import { MOCK_ADMIN_PHONE, MOCK_DOCTOR_PHONE, MOCK_PASSWORD, MOCK_PHONE, MOCK_REVIEWER_PHONE, MOCK_VERIFIER_PHONE } from "../../api/mockConstants";
import type { PatientProfile, TokenPair } from "../../api/types";
import { LanguageToggle, ThemeSelect } from "../../components/Controls";
import { BoatMark } from "../../components/River";
import { SkipLink } from "../../shells/Shells";
import { ErrorNote } from "../../components/ui";
import { toAsciiDigits, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { OFFLINE_PATH } from "../../offline";
import { accountOf, homeOf, portalOf, useSession } from "../../session";
import { useKeptAt } from "./Offline";

/** The same check as the server (identity/passwords.py acceptable), so the form says it at once; the server decides. */
export const weakPassword = (password: string, phone: string): boolean => {
  const p = password.normalize("NFKC");
  const { length } = [...p];
  return length < 8 || length > 128 || new Set(p).size < 4 || "01234567890123456789".includes(p)
    || p.replace(/^\+?(88)?/, "") === toAsciiDigits(phone).replace(/[\s-]/g, "").replace(/^\+?88/, "");
};
const PASSWORD_ERRORS = ["weak_password", "invalid_password", "too_many_passwords"];
type Portal = "patient" | "doctor" | "verifier" | "console";
const PORTALS: Portal[] = ["patient", "doctor", "verifier", "console"];
/** The portal a role works in (the console holds two roles). */

// the same bounds as the server (api/m1.py): a typing check, from 1900 to today in Bangladesh (UTC+6)
export const DOB_MIN = "1900-01-01";
// audit M-05: typed day/month/year (Bangla or English digits), so the order never depends on the browser's locale
export function isoFromDayFirst(text: string): string | null {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(toAsciiDigits(text.trim()));
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : null; // 31/02 is not a date
}
export const dobMax = () => new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);

/** M1 sign-in, the same for every account (owner decisions 2026-12-15 and 2026-12-25): sign up with your details, number and a
 * password; sign in with the number and the password; no code. A staff member's forgotten password is replaced by an
 * admin; a patient's by nobody. A new doctor or verifier gives only a name and starts unverified (a
 * doctor then submits the BMDC credential; an admin approves). Console accounts are never self-registered. Whoever is signed in
 * already is sent to their page, or told so when this is another portal or a sign-up (one phone, several people). */
export function Login({ portal, signup = false }: { portal: Portal; signup?: boolean }) {
  const staff = portal !== "patient";
  const account = staff ? "staff" : "patient";
  const { t, lang } = useI18n();
  const { api, deviceId, signIn, signOut, expired, claims, restore } = useSession();
  const keptAt = useKeptAt();
  const navigate = useNavigate();
  const location = useLocation();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [draft, setDraft] = useState<PatientProfile>({ name: "", dob: "", sex: "", language: lang });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [entered, setEntered] = useState(false); // this form signed them in, not an earlier session
  useEffect(() => restore(account), [restore, account]); // signed in already: no need to ask again
  const title = t(signup ? `login.signup.${portal}` as Key : "login.title");
  useEffect(() => {
    document.title = `${title} · ${t(`portal.${portal}`)} · SwasthyoID`;
    return () => { document.title = "SwasthyoID"; };
  }, [title, portal, t]);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const enter = (tokens: TokenPair) => {
    setEntered(true);
    signIn(tokens); // the render below then leaves this page
  };
  const strongEnough = () => {
    if (weakPassword(password, phone)) throw new ApiError(422, "weak_password", "");
  };

  const onPhone = (e: FormEvent) => {
    e.preventDefault();
    run(async () => enter(await api.request<TokenPair>("POST", "/auth/password/login", { body: {
      phone: toAsciiDigits(phone.trim()), password, device_id: deviceId, account } })));
  };

  const onProfile = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const dob = staff ? "" : isoFromDayFirst(draft.dob);
      if (!staff && (!dob || dob < DOB_MIN || dob > dobMax())) throw new ApiError(422, "invalid_dob", "");
      strongEnough();
      const name = draft.name.trim();
      enter(await api.request<TokenPair>("POST", "/auth/password/register", { body: {
        phone: toAsciiDigits(phone.trim()), password, device_id: deviceId, account,
        ...(staff ? { staff: { role: portal, name } }
          : { profile: { ...draft, dob: dob!, name, language: lang } }) } }));
    });
  };

  const here = claims && accountOf(claims.role) === account ? portalOf(claims.role) : null;
  if (here === portal && (!signup || entered)) {
    const from = (location.state as { from?: unknown } | null)?.from;
    // back to the page asked for, only inside this portal
    return <Navigate to={typeof from === "string" && from.startsWith(`/${portal}/`) ? from : `/${portal}`} replace />;
  }

  const errorCode = error instanceof ApiError ? error.code : "";
  const passwordError = PASSWORD_ERRORS.includes(errorCode);
  const phoneError = Boolean(error) && errorCode !== "invalid_dob" && !passwordError;
  const passwordField = (fresh: boolean) => (
    <div className="field">
      <label htmlFor="password">{t("login.password")}</label>
      <input id="password" type={shown ? "text" : "password"} autoComplete={fresh ? "new-password" : "current-password"} required
             maxLength={128} value={password} aria-invalid={passwordError}
             aria-describedby={[passwordError && "password-error", fresh && "password-hint"].filter(Boolean).join(" ") || undefined}
             onChange={(e) => setPassword(e.target.value)} />
      {fresh && <span id="password-hint" className="hint">{t("login.passwordHint")}{!staff && <> {t("login.passwordKeep")}</>}</span>}
      {passwordError && <div id="password-error"><ErrorNote error={error} /></div>}
      <label className="check"><input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} /> {t("login.showPassword")}</label>
    </div>
  );
  const phoneField = (
    <div className="field">
      <label htmlFor="phone">{t("login.phone")}</label>
      <input id="phone" type="tel" inputMode="tel" autoComplete="username" required value={phone}
             aria-describedby={phoneError ? "phone-error phone-hint" : "phone-hint"}
             aria-invalid={errorCode === "invalid_phone"} onChange={(e) => setPhone(e.target.value)} />
      <span id="phone-hint" className="hint">{t("login.phoneHint")}</span>
      {phoneError && <div id="phone-error"><ErrorNote error={error} />
        {errorCode === "invalid_phone" && <p className="hint">{t("login.fixPhone")}</p>}</div>}
    </div>
  );

  return (
    <div className="shell" data-portal={account}>
      <SkipLink />
      <header className="topbar">
        <Link to={claims ? homeOf(claims.role) : "/"} className="brand"><BoatMark />{t("app.name")} <small>{t(`portal.${portal}`)}</small></Link>
        <div className="controls"><LanguageToggle /><ThemeSelect /></div>
      </header>
      <main id="main" className="content auth" tabIndex={-1}>
        <div className="card">
        <h1>{title}</h1>
        {here ? <>
          <p id="signed-in" className="notice" role="status">{here === portal ? t("login.signedIn")
            : t("login.otherPortal", { as: t(`role.${claims!.role}` as Key), page: t(`portal.${portal}`) })}</p>
          <div className="actions">
            {/* the form is gone, so focus comes here and the message is read with it */}
            <button type="button" className="btn-primary" autoFocus aria-describedby="signed-in" onClick={() => navigate(`/${here}`)}>{t("login.goOwn")}</button>
            <button type="button" onClick={() => {
              setPhone(""); setPassword(""); setEntered(false); signOut();
            }}>{t("login.otherNumber")}</button>
          </div>
        </> : <>
        {expired && <p className="notice" role="status">{t("login.expired")}</p>}
        <p>{t(signup ? `login.signupIntro.${portal}` as Key : "login.intro")}</p>
        {apiMode === "mock" && <p className="notice">{t("login.mock")}<br />
          <span lang="en" className="mono">{{ patient: MOCK_PHONE, doctor: MOCK_DOCTOR_PHONE, verifier: MOCK_VERIFIER_PHONE,
            console: `${MOCK_REVIEWER_PHONE} (reviewer) · ${MOCK_ADMIN_PHONE} (admin)` }[portal]} · {MOCK_PASSWORD}</span></p>}

        {!signup && (
          <form onSubmit={onPhone} noValidate>
            {phoneField}
            {passwordField(false)}
            <button type="submit" className="btn-primary" aria-busy={busy} disabled={busy || !phone.trim() || !password}>{t("login.verify")}</button>
          </form>
        )}

        {signup && (
          <form onSubmit={onProfile} noValidate>
            <div className="field">
              <label htmlFor="name">{t("login.name")}</label>
              <input id="name" autoComplete="name" required maxLength={120} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </div>
            {!staff && <>
            <div className="field">
              <label htmlFor="dob">{t("login.dob")}</label>
              <input id="dob" inputMode="numeric" autoComplete="off" required value={draft.dob}
                     aria-invalid={errorCode === "invalid_dob"} aria-describedby={errorCode === "invalid_dob" ? "dob-hint dob-error" : "dob-hint"}
                     onChange={(e) => setDraft({ ...draft, dob: e.target.value })} />
              <span id="dob-hint" className="hint">{t("f.dateHint")}</span>
              {errorCode === "invalid_dob" && <div id="dob-error"><ErrorNote error={error} /></div>}
            </div>
            <div className="field">
              <label htmlFor="sex">{t("login.sex")}</label>
              <select id="sex" required value={draft.sex} onChange={(e) => setDraft({ ...draft, sex: e.target.value })}>
                <option value="" disabled>{t("login.sex.choose")}</option>
                <option value="F">{t("login.sex.F")}</option>
                <option value="M">{t("login.sex.M")}</option>
                <option value="O">{t("login.sex.O")}</option>
              </select>
            </div>
            </>}
            {phoneField}
            {passwordField(true)}
            <button type="submit" className="btn-primary" aria-busy={busy}
                    disabled={busy || !draft.name.trim() || (!staff && (!draft.dob || !draft.sex)) || !password || !phone.trim()}>{t("login.create")}</button>
          </form>
        )}
        {portal !== "console" && <p className="auth-switch">{t(signup ? "login.haveAccount" : "login.noAccount")}{" "}
          <Link to={`/${portal}/${signup ? "login" : "register"}`} state={location.state}>{t(signup ? "login.title" : `login.signup.${portal}` as Key)}</Link></p>}
        </>}
        </div>

        {!signup && <details className="auth-help">
          <summary>{t("login.forgot")}</summary>
          <p>{t(staff ? "login.forgotStaff" : "login.forgotPatient")}</p>
        </details>}
        {portal === "patient" && keptAt && <p><Link to={OFFLINE_PATH}>{t("off.link")}</Link></p>}
        <nav className="auth-portals" aria-label={t("login.portals")}>
          <span className="muted">{t("login.portals")}</span>
          {PORTALS.filter((p) => p !== portal).map((p) => <Link key={p} to={`/${p}/login`}>{t(`portal.${p}`)}</Link>)}
        </nav>
      </main>
    </div>
  );
}
