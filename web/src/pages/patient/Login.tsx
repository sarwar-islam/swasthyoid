import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { ApiError } from "../../api/client";
import { apiMode } from "../../api";
import { MOCK_ADMIN_PHONE, MOCK_CODE, MOCK_DOCTOR_PHONE, MOCK_PASSWORD, MOCK_PHONE, MOCK_REVIEWER_PHONE, MOCK_VERIFIER_PHONE } from "../../api/mockConstants";
import type { PatientProfile, TokenPair } from "../../api/types";
import { LanguageToggle, ThemeSelect } from "../../components/Controls";
import { BoatMark } from "../../components/River";
import { SkipLink } from "../../shells/Shells";
import { ErrorNote } from "../../components/ui";
import { localDigits, toAsciiDigits, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { accountOf, homeOf, portalOf, useSession } from "../../session";

type Step = "phone" | "code" | "profile" | "reset";

// the server's code lifetime (identity/otp.py CODE_TTL); the server alone decides, this only tells the user how long is left
const CODE_TTL_S = 5 * 60;
const RESEND_AFTER_S = 60; // audit M-06: a UI pause only; the server's limit (5 codes in 15 minutes) is the real one

/** The same check as the server (identity/passwords.py acceptable), so the form says it at once; the server decides. */
export const weakPassword = (password: string, phone: string): boolean => {
  const p = password.normalize("NFKC");
  const { length } = [...p];
  return length < 8 || length > 128 || new Set(p).size < 4 || "01234567890123456789".includes(p)
    || p.replace(/^\+?(88)?/, "") === toAsciiDigits(phone).replace(/[\s-]/g, "").replace(/^\+?88/, "");
};
const PASSWORD_ERRORS = ["weak_password", "invalid_password", "too_many_passwords"];
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/; // the server's typing check (api/m1.py SignUpProfile)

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
 * password; sign in with the number and the password; no code. A patient's forgotten password is replaced with a code sent to
 * the email given at sign-up, a staff member's by an admin. A new doctor or verifier gives only a name and starts unverified (a
 * doctor then submits the BMDC credential; an admin approves). Console accounts are never self-registered. Whoever is signed in
 * already is sent to their page, or told so when this is another portal or a sign-up (one phone, several people). */
export function Login({ portal, signup = false }: { portal: Portal; signup?: boolean }) {
  const staff = portal !== "patient";
  const account = staff ? "staff" : "patient";
  const { t, lang } = useI18n();
  const { api, deviceId, signIn, signOut, expired, claims, restore } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [step, setStep] = useState<Step>(signup ? "profile" : "phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const [email, setEmail] = useState("");
  const [draft, setDraft] = useState<PatientProfile>({ name: "", dob: "", sex: "", language: lang });
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [sentAt, setSentAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [resent, setResent] = useState(false);
  const [entered, setEntered] = useState(false); // this form signed them in, not an earlier session
  useEffect(() => {
    if (step !== "code") return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [step]);
  useEffect(() => restore(account), [restore, account]); // signed in already: no need to ask again
  const resetting = step === "reset" || step === "code"; // a code only replaces a patient's forgotten password
  const title = t(signup ? `login.signup.${portal}` as Key : resetting ? "login.reset" : "login.title");
  useEffect(() => {
    document.title = `${title} · ${t(`portal.${portal}`)} · SwasthyoID`;
    return () => { document.title = "SwasthyoID"; };
  }, [title, portal, t]);
  const left = Math.max(0, CODE_TTL_S - Math.floor((now - sentAt) / 1000));
  const mmss = (s: number) => localDigits(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`, lang);
  const clock = mmss(left);
  const wait = Math.max(0, RESEND_AFTER_S - Math.floor((now - sentAt) / 1000));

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

  const sendCode = async () => {
    await api.request("POST", "/auth/password/forgot", { body: { phone: toAsciiDigits(phone.trim()), device_id: deviceId } });
    setSentAt(Date.now());
    setNow(Date.now());
  };
  // a new code replaces the old one; the server counts requests (5 in 15 minutes) and says so when there are too many
  const onResend = () => run(async () => {
    setResent(false);
    await sendCode();
    setCode("");
    setResent(true);
  });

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

  const onReset = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await sendCode();
      setStep("code");
    });
  };

  const onCode = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      strongEnough();
      enter(await api.request<TokenPair>("POST", "/auth/password/reset", { body: {
        phone: toAsciiDigits(phone.trim()), code: toAsciiDigits(code.trim()), new_password: password, device_id: deviceId } }));
    });
  };

  const onProfile = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const dob = staff ? "" : isoFromDayFirst(draft.dob);
      if (!staff && (!dob || dob < DOB_MIN || dob > dobMax())) throw new ApiError(422, "invalid_dob", "");
      if (email.trim() && !EMAIL.test(email.trim())) throw new ApiError(422, "invalid_email", "");
      strongEnough();
      const name = draft.name.trim();
      enter(await api.request<TokenPair>("POST", "/auth/password/register", { body: {
        phone: toAsciiDigits(phone.trim()), password, device_id: deviceId, account,
        ...(staff ? { staff: { role: portal, name } }
          : { profile: { ...draft, dob: dob!, name, language: lang, ...(email.trim() ? { email: email.trim() } : {}) } }) } }));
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
  const phoneError = Boolean(error) && !["invalid_dob", "invalid_email"].includes(errorCode) && !passwordError;
  const passwordField = (fresh: boolean) => (
    <div className="field">
      <label htmlFor="password">{t(resetting ? "login.newPassword" : "login.password")}</label>
      <input id="password" type={shown ? "text" : "password"} autoComplete={fresh ? "new-password" : "current-password"} required
             maxLength={128} value={password} aria-invalid={passwordError}
             aria-describedby={[passwordError && "password-error", fresh && "password-hint"].filter(Boolean).join(" ") || undefined}
             onChange={(e) => setPassword(e.target.value)} />
      {fresh && <span id="password-hint" className="hint">{t("login.passwordHint")}</span>}
      {passwordError && <div id="password-error"><ErrorNote error={error} /></div>}
      <label className="check"><input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} /> {t("login.showPassword")}</label>
    </div>
  );
  const phoneField = (
    <div className="field">
      <label htmlFor="phone">{t("login.phone")}</label>
      <input id="phone" type="tel" inputMode="tel" autoComplete="username" required value={phone} autoFocus={step === "reset"}
             aria-describedby={phoneError ? "phone-error phone-hint" : "phone-hint"}
             aria-invalid={errorCode === "invalid_phone"} onChange={(e) => setPhone(e.target.value)} />
      <span id="phone-hint" className="hint">{t("login.phoneHint")}</span>
      {phoneError && <div id="phone-error"><ErrorNote error={error} />
        {errorCode === "invalid_phone" && <p className="hint">{t("login.fixPhone")}</p>}</div>}
    </div>
  );
  // sign-up and sign-in are one step each: no list
  const steps: [Step, Key][] = resetting ? [["reset", "login.step.phone"], ["code", "login.step.codeNew"]] : [];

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
              setStep(signup ? "profile" : "phone"); setPhone(""); setPassword(""); setCode(""); setEntered(false); signOut();
            }}>{t("login.otherNumber")}</button>
          </div>
        </> : <>
        {steps.length > 0 && <ol className="auth-steps" aria-label={t("login.steps")}>
          {steps.map(([key, label], i) => (
            <li key={key} aria-current={step === key ? "step" : undefined}><span aria-hidden="true">{localDigits(String(i + 1), lang)}</span>{t(label)}</li>))}
        </ol>}
        {expired && <p className="notice" role="status">{t("login.expired")}</p>}
        {step !== "code" && <p>{t(signup ? `login.signupIntro.${portal}` as Key : resetting ? "login.resetIntro" : "login.intro")}</p>}
        {apiMode === "mock" && <p className="notice">{staff ? t("login.mock") : t("common.mockMode", { code: localDigits(MOCK_CODE, lang) })}<br />
          <span lang="en" className="mono">{{ patient: MOCK_PHONE, doctor: MOCK_DOCTOR_PHONE, verifier: MOCK_VERIFIER_PHONE,
            console: `${MOCK_REVIEWER_PHONE} (reviewer) · ${MOCK_ADMIN_PHONE} (admin)` }[portal]} · {MOCK_PASSWORD}</span></p>}

        {step === "phone" && (
          <form onSubmit={onPhone} noValidate>
            {phoneField}
            {passwordField(false)}
            <button type="submit" className="btn-primary" aria-busy={busy} disabled={busy || !phone.trim() || !password}>{t("login.verify")}</button>
            {!staff && <p className="auth-switch"><button type="button" className="btn-link" disabled={busy}
              onClick={() => { setPassword(""); setError(null); setStep("reset"); }}>{t("login.forgot")}</button></p>}
          </form>
        )}

        {step === "reset" && (
          <form onSubmit={onReset} noValidate>
            {phoneField}
            <div className="actions">
              <button type="submit" className="btn-primary" aria-busy={busy} disabled={busy || !phone.trim()}>{t("login.send")}</button>
              <button type="button" disabled={busy} onClick={() => { setError(null); setStep("phone"); }}>{t("login.backToLogin")}</button>
            </div>
          </form>
        )}

        {step === "code" && (
          <form onSubmit={onCode} noValidate>
            <p>{t("login.whyCode")}</p>
            {resent && <p className="notice" role="status">{t("login.resent")}</p>}
            {left > 0
              ? <p className="muted" aria-live="off">{t("login.expiresIn", { time: clock })}</p>
              : <p className="notice" role="status">{t("login.codeExpired")}</p>}
            <div className="field">
              <label htmlFor="code">{t("login.code")}</label>
              {/* paste allowed (WCAG 3.3.8, accessible authentication) */}
              <input id="code" inputMode="numeric" autoComplete="one-time-code" required value={code} autoFocus
                     aria-describedby={error ? "code-error code-hint" : "code-hint"} aria-invalid={errorCode === "invalid_code"}
                     onChange={(e) => setCode(e.target.value)} />
              <span id="code-hint" className="hint">{t("login.codeHint")}</span>
              {Boolean(error) && !passwordError && <div id="code-error"><ErrorNote error={error} />
                {errorCode === "invalid_code" && <p className="hint">{t("login.fixCode")}</p>}</div>}
            </div>
            {passwordField(true)}
            <div className="actions">
              <button type="submit" className="btn-primary" aria-busy={busy} disabled={busy || !code.trim() || left === 0 || !password}>{t("login.resetDone")}</button>
              <button type="button" disabled={busy || wait > 0} onClick={onResend}>
                {wait > 0 ? t("login.resendIn", { time: mmss(wait) }) : t("login.resend")}
              </button>
              <button type="button" onClick={() => { setStep("reset"); setCode(""); setResent(false); setError(null); }}>{t("login.changePhone")}</button>
            </div>
          </form>
        )}

        {step === "profile" && (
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
            {!staff && <div className="field">
              <label htmlFor="email">{t("login.email")}</label>
              <input id="email" type="email" autoComplete="email" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)}
                     aria-invalid={errorCode === "invalid_email"}
                     aria-describedby={errorCode === "invalid_email" ? "email-error email-hint" : "email-hint"} />
              <span id="email-hint" className="hint">{t("login.emailHint")}</span>
              {errorCode === "invalid_email" && <div id="email-error"><ErrorNote error={error} /></div>}
            </div>}
            {passwordField(true)}
            <button type="submit" className="btn-primary" aria-busy={busy}
                    disabled={busy || !draft.name.trim() || (!staff && (!draft.dob || !draft.sex)) || !password || !phone.trim()}>{t("login.create")}</button>
          </form>
        )}
        {portal !== "console" && <p className="auth-switch">{t(signup ? "login.haveAccount" : "login.noAccount")}{" "}
          <Link to={`/${portal}/${signup ? "login" : "register"}`} state={location.state}>{t(signup ? "login.title" : `login.signup.${portal}` as Key)}</Link></p>}
        </>}
        </div>

        {staff && !signup && <details className="auth-help">
          <summary>{t("login.forgot")}</summary>
          <p>{t("login.forgotStaff")}</p>
        </details>}
        <nav className="auth-portals" aria-label={t("login.portals")}>
          <span className="muted">{t("login.portals")}</span>
          {PORTALS.filter((p) => p !== portal).map((p) => <Link key={p} to={`/${p}/login`}>{t(`portal.${p}`)}</Link>)}
        </nav>
      </main>
    </div>
  );
}
