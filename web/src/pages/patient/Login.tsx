import { HeartPulse } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { ApiError } from "../../api/client";
import { apiMode } from "../../api";
import { MOCK_ADMIN_PHONE, MOCK_CODE, MOCK_DOCTOR_PHONE, MOCK_PHONE, MOCK_REVIEWER_PHONE, MOCK_VERIFIER_PHONE } from "../../api/mockConstants";
import type { PatientProfile, TokenPair } from "../../api/types";
import { LanguageToggle, ThemeSelect } from "../../components/Controls";
import { SkipLink } from "../../shells/Shells";
import { ErrorNote } from "../../components/ui";
import { localDigits, toAsciiDigits, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { accountOf, useSession } from "../../session";

type Step = "phone" | "code" | "profile";

// the server's code lifetime (identity/otp.py CODE_TTL); the server alone decides, this only tells the user how long is left
const CODE_TTL_S = 5 * 60;

/** "01700000101" -> "•••••••0101": enough to recognise the number on a shared screen. */
export const maskPhone = (phone: string): string => {
  const digits = toAsciiDigits(phone).replace(/\D/g, "");
  return digits.length > 4 ? "•".repeat(digits.length - 4) + digits.slice(-4) : digits;
};

type Portal = "patient" | "doctor" | "verifier" | "console";
const PORTALS: Portal[] = ["patient", "doctor", "verifier", "console"];
/** The portal a role works in (the console holds two roles). */
const portalOf = (role: string) => (role === "clinical_reviewer" || role === "admin" ? "console" : role);

// the same bounds as the server (api/m1.py): a typing check, from 1900 to today in Bangladesh (UTC+6)
const DOB_MIN = "1900-01-01";
const dobMax = () => new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);

/** M1: phone OTP sign-in for the patient app, or for staff (`account: "staff"`): the doctor portal, the verifier/CHW app and the
 * reviewer/admin console. A new user's first verify answers 409 registration_required; the code is spent, so the profile is
 * collected and a NEW code is sent with it (the backend's contract). New doctors and verifiers give only a name: registration
 * starts unverified (a doctor then submits the BMDC credential; an admin approves). Console accounts are never self-registered.
 * `signup` (the /register pages) asks for the details and the number first, so one code is enough; a number that already has an
 * account is simply signed in. Whoever is signed in already is sent to their page, or told so when this is another portal or a
 * sign-up (one phone, several people). */
export function Login({ portal, signup = false }: { portal: Portal; signup?: boolean }) {
  const staff = portal !== "patient";
  const { t, lang } = useI18n();
  const { api, deviceId, signIn, signOut, expired, claims, restore } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [step, setStep] = useState<Step>(signup ? "profile" : "phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [profile, setProfile] = useState<PatientProfile | null>(null);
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
  useEffect(() => restore(staff ? "staff" : "patient"), [restore, staff]); // signed in already: no need to ask again
  const creating = signup || step === "profile" || profile !== null;
  const title = t(creating ? `login.signup.${portal}` as Key : "login.title");
  useEffect(() => {
    document.title = `${title} · ${t(`portal.${portal}`)} · SwasthyoID`;
    return () => { document.title = "SwasthyoID"; };
  }, [title, portal, t]);
  const left = Math.max(0, CODE_TTL_S - Math.floor((now - sentAt) / 1000));
  const clock = localDigits(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`, lang);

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
    await api.request("POST", "/auth/otp/request", { body: { phone: toAsciiDigits(phone.trim()), device_id: deviceId } });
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

  const onPhone = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      await sendCode();
      setStep("code");
    });
  };

  const onCode = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      try {
        const tokens = await api.request<TokenPair>("POST", "/auth/otp/verify", { body: {
          phone: toAsciiDigits(phone.trim()), code: toAsciiDigits(code.trim()), device_id: deviceId,
          ...(staff ? { account: "staff", ...(profile ? { staff: { role: portal, name: profile.name } } : {}) }
            : { account: "patient", ...(profile ? { profile } : {}) }) } });
        setEntered(true);
        signIn(tokens); // the render below then leaves this page
      } catch (e) {
        if (e instanceof ApiError && e.code === "registration_required") {
          setCode("");
          if (portal === "console") { // reviewers and admins are created by an admin, never here
            setStep("phone");
            throw new ApiError(403, "console_no_signup", "");
          }
          setStep("profile");
          return;
        }
        throw e;
      }
    });
  };

  const onProfile = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (!staff && (draft.dob < DOB_MIN || draft.dob > dobMax())) throw new ApiError(422, "invalid_dob", "");
      setProfile({ ...draft, name: draft.name.trim(), language: lang });
      await sendCode();
      setStep("code");
    });
  };

  const here = claims && accountOf(claims.role) === (staff ? "staff" : "patient") ? portalOf(claims.role) : null;
  if (here === portal && (!signup || entered)) {
    const from = (location.state as { from?: unknown } | null)?.from;
    // back to the page asked for, only inside this portal
    return <Navigate to={typeof from === "string" && from.startsWith(`/${portal}/`) ? from : `/${portal}`} replace />;
  }

  const errorCode = error instanceof ApiError ? error.code : "";
  const phoneField = (
    <div className="field">
      <label htmlFor="phone">{t("login.phone")}</label>
      <input id="phone" type="tel" inputMode="tel" autoComplete="tel" required value={phone}
             aria-describedby={error && errorCode !== "invalid_dob" ? "phone-error phone-hint" : "phone-hint"}
             aria-invalid={errorCode === "invalid_phone"} onChange={(e) => setPhone(e.target.value)} />
      <span id="phone-hint" className="hint">{t("login.phoneHint")}</span>
      {Boolean(error) && errorCode !== "invalid_dob" && <div id="phone-error"><ErrorNote error={error} />
        {errorCode === "invalid_phone" && <p className="hint">{t("login.fixPhone")}</p>}</div>}
    </div>
  );
  const steps: [Step, Key][] = [creating ? ["profile", "login.step.details"] : ["phone", "login.step.phone"], ["code", "login.step.code"]];

  return (
    <div className="shell" data-portal={staff ? "staff" : "patient"}>
      <SkipLink />
      <header className="topbar">
        <Link to="/" className="brand"><HeartPulse size={22} aria-hidden="true" />{t("app.name")} <small>{t(`portal.${portal}`)}</small></Link>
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
              setStep(signup ? "profile" : "phone"); setPhone(""); setCode(""); setProfile(null); setEntered(false); signOut();
            }}>{t("login.otherNumber")}</button>
          </div>
        </> : <>
        <ol className="auth-steps" aria-label={t("login.steps")}>
          {steps.map(([key, label], i) => (
            <li key={key} aria-current={step === key ? "step" : undefined}><span aria-hidden="true">{localDigits(String(i + 1), lang)}</span>{t(label)}</li>))}
        </ol>
        {expired && <p className="notice" role="status">{t("login.expired")}</p>}
        {step !== "code" && <p>{t(creating ? `login.signupIntro.${portal}` as Key : "login.intro")}</p>}
        {apiMode === "mock" && <p className="notice">{t("common.mockMode", { code: localDigits(MOCK_CODE, lang) })}<br />
          <span lang="en" className="mono">{{ patient: MOCK_PHONE, doctor: MOCK_DOCTOR_PHONE, verifier: MOCK_VERIFIER_PHONE,
            console: `${MOCK_REVIEWER_PHONE} (reviewer) · ${MOCK_ADMIN_PHONE} (admin)` }[portal]}</span></p>}

        {step === "phone" && (
          <form onSubmit={onPhone} noValidate>
            {phoneField}
            <button type="submit" className="btn-primary" aria-busy={busy} disabled={busy || !phone.trim()}>{t("login.send")}</button>
          </form>
        )}

        {step === "code" && (
          <form onSubmit={onCode} noValidate>
            <p>{t("login.sentTo")} <bdi className="mono" lang="en">{maskPhone(phone)}</bdi></p>
            {resent && <p className="notice" role="status">{t("login.resent")}</p>}
            {left > 0
              ? <p className="muted" aria-live="off">{t("login.expiresIn", { time: clock })}</p>
              : <p className="notice" role="status">{t("login.codeExpired")}</p>}
            <div className="field">
              <label htmlFor="code">{t("login.code")}</label>
              {/* paste allowed and autofill from SMS (WCAG 3.3.8, accessible authentication) */}
              <input id="code" inputMode="numeric" autoComplete="one-time-code" required value={code} autoFocus
                     aria-describedby={error ? "code-error code-hint" : "code-hint"} aria-invalid={errorCode === "invalid_code"}
                     onChange={(e) => setCode(e.target.value)} />
              <span id="code-hint" className="hint">{t("login.codeHint")}</span>
              {Boolean(error) && <div id="code-error"><ErrorNote error={error} />
                {errorCode === "invalid_code" && <p className="hint">{t("login.fixCode")}</p>}</div>}
            </div>
            <div className="actions">
              <button type="submit" className="btn-primary" aria-busy={busy} disabled={busy || !code.trim() || left === 0}>{t(creating ? "login.create" : "login.verify")}</button>
              <button type="button" disabled={busy} onClick={onResend}>{t("login.resend")}</button>
              <button type="button" onClick={() => { setStep(signup ? "profile" : "phone"); setCode(""); setProfile(null); setResent(false); setError(null); }}>{t("login.changePhone")}</button>
            </div>
          </form>
        )}

        {step === "profile" && (
          <form onSubmit={onProfile} noValidate>
            {!signup && <p className="notice">{t("login.newHere")}</p>}
            {!signup && errorCode !== "invalid_dob" && <ErrorNote error={error} />}
            <div className="field">
              <label htmlFor="name">{t("login.name")}</label>
              <input id="name" autoComplete="name" required maxLength={120} value={draft.name} autoFocus={!signup} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </div>
            {!staff && <>
            <div className="field">
              <label htmlFor="dob">{t("login.dob")}</label>
              <input id="dob" type="date" autoComplete="bday" required min={DOB_MIN} max={dobMax()} value={draft.dob}
                     aria-invalid={errorCode === "invalid_dob"} aria-describedby={errorCode === "invalid_dob" ? "dob-error" : undefined}
                     onChange={(e) => setDraft({ ...draft, dob: e.target.value })} />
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
            {signup && phoneField}
            <button type="submit" className="btn-primary" aria-busy={busy}
                    disabled={busy || !draft.name.trim() || (!staff && (!draft.dob || !draft.sex)) || (signup && !phone.trim())}>
              {t(signup ? "login.send" : "login.register")}</button>
          </form>
        )}
        {portal !== "console" && (signup || !creating) && <p className="auth-switch">{t(signup ? "login.haveAccount" : "login.noAccount")}{" "}
          <Link to={`/${portal}/${signup ? "login" : "register"}`} state={location.state}>{t(signup ? "login.title" : `login.signup.${portal}` as Key)}</Link></p>}
        </>}
        </div>

        <details className="auth-help">
          <summary>{t("login.help")}</summary>
          <ul>{(["login.help.wait", "login.help.number", "login.help.newest", "login.help.secret"] as const).map((k) => <li key={k}>{t(k)}</li>)}</ul>
        </details>
        <nav className="auth-portals" aria-label={t("login.portals")}>
          <span className="muted">{t("login.portals")}</span>
          {PORTALS.filter((p) => p !== portal).map((p) => <Link key={p} to={`/${p}/login`}>{t(`portal.${p}`)}</Link>)}
        </nav>
      </main>
    </div>
  );
}
