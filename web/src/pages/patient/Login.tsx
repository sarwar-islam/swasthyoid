import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { ApiError } from "../../api/client";
import { apiMode } from "../../api";
import { MOCK_ADMIN_PHONE, MOCK_DOCTOR_PHONE, MOCK_PASSWORD, MOCK_PHONE, MOCK_REVIEWER_PHONE, MOCK_VERIFIER_PHONE } from "../../api/mockConstants";
import type { PatientProfile, TakeOverBody, TokenPair } from "../../api/types";
import { LanguageToggle, SkipLink, ThemeSelect, usePageTitle } from "../../components/Controls";
import { BirthDate, birthDate, FieldError, focusField, mobileNumber } from "../../components/Fields";
import { BoatMark } from "../../components/River";
import { ErrorNote } from "../../components/ui";
import { toAsciiDigits, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { OFFLINE_PATH, useKeptAt } from "../../offline";
import { POLICY_VERSION } from "../../policy";
import { accountOf, homeOf, portalOf, useSession } from "../../session";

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
// a press on the button leaves the focus in the field: an error that appears on leaving it would move the button away from the press
const keepField = (e: MouseEvent) => e.preventDefault();
type Field = "healthId" | "code" | "name" | "dob" | "sex" | "phone" | "password" | "agree"; // also the ids of the fields, in their order on the page

/** M1 sign-in, the same for every account (owner decisions 2026-12-15 and 2026-12-25): sign up with your details, number and a
 * password; sign in with the number and the password; no code. A staff member's forgotten password is replaced by an
 * admin; a patient's by nobody. A new doctor or verifier gives only a name and starts unverified (a
 * doctor then submits the BMDC credential; an admin approves). Console accounts are never self-registered. Whoever is signed in
 * already is sent to their page, or told so when this is another portal or a sign-up (one phone, several people). */
/* `takeOver`: the same sign-up for someone whose record a guardian kept (Family.tsx): the Health ID and the guardian's code stand in place of the details. */
export function Login({ portal, signup = false, takeOver = false }: { portal: Portal; signup?: boolean; takeOver?: boolean }) {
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
  const [record, setRecord] = useState({ healthId: "", code: "" });
  const [agreed, setAgreed] = useState(false); // to the privacy policy and the terms; the person ticks it, never the page
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false); // two quick presses arrive before the button is drawn as busy
  const [left, setLeft] = useState<Partial<Record<Field, boolean>>>({}); // fields the person has finished with once
  const [entered, setEntered] = useState(false); // this form signed them in, not an earlier session
  useEffect(() => restore(account), [restore, account]); // signed in already: no need to ask again
  const title = t(takeOver ? "over.title" : signup ? `login.signup.${portal}` as Key : "login.title");
  usePageTitle(`${title} · ${t(`portal.${portal}`)}`);
  // what is wrong with each field now, in the order of the page; said once the field was left or the form was sent
  const wrong: Partial<Record<Field, Key>> = {
    ...(takeOver && !record.healthId.trim() && { healthId: "over.idRequired" }),
    ...(takeOver && !record.code.trim() && { code: "over.codeRequired" }),
    ...(signup && !takeOver && !draft.name.trim() && { name: "err.name_required" }),
    ...(signup && !takeOver && !staff && !birthDate(draft.dob) && { dob: "err.invalid_dob" }),
    ...(signup && !takeOver && !staff && !draft.sex && { sex: "err.sex_required" }),
    ...(!mobileNumber(phone) && { phone: "err.invalid_phone" }),
    ...(!password ? { password: "err.password_required" } : signup && weakPassword(password, phone) && { password: "err.weak_password" }),
    ...(signup && !agreed && { agree: "err.policy_not_accepted" }),
  };
  const said = (field: Field) => left[field] && wrong[field];
  const leave = (field: Field) => () => setLeft((l) => ({ ...l, [field]: true }));

  async function run(action: () => Promise<void>) {
    const first = Object.keys(wrong)[0];
    setLeft({ healthId: true, code: true, name: true, dob: true, sex: true, phone: true, password: true, agree: true });
    if (first) return focusField(first);
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  const enter = (tokens: TokenPair) => {
    setEntered(true);
    signIn(tokens); // the render below then leaves this page
  };

  const onPhone = (e: FormEvent) => {
    e.preventDefault();
    run(async () => enter(await api.request<TokenPair>("POST", "/auth/password/login", { body: {
      phone: mobileNumber(phone), password, device_id: deviceId, account } })));
  };

  const onProfile = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      if (takeOver) return enter(await api.request<TokenPair>("POST", "/auth/password/take-over", { body: {
        phone: mobileNumber(phone)!, password, device_id: deviceId, health_id: record.healthId.trim(), code: toAsciiDigits(record.code.trim()),
        policy_version: POLICY_VERSION } satisfies TakeOverBody }));
      const name = draft.name.trim();
      enter(await api.request<TokenPair>("POST", "/auth/password/register", { body: {
        phone: mobileNumber(phone), password, device_id: deviceId, account, policy_version: POLICY_VERSION,
        ...(staff ? { staff: { role: portal, name } }
          : { profile: { ...draft, dob: birthDate(draft.dob)!, name, language: lang } }) } }));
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
  const codeError = errorCode === "invalid_code";
  const phoneError = Boolean(error) && !passwordError && !codeError;
  const passwordField = (fresh: boolean) => (
    <div className="field">
      <label htmlFor="password">{t("login.password")}</label>
      <input id="password" type={shown ? "text" : "password"} autoComplete={fresh ? "new-password" : "current-password"} required
             maxLength={128} value={password} aria-invalid={passwordError || !!said("password")}
             aria-describedby={["password-error", passwordError && "password-refused", fresh && "password-hint"].filter(Boolean).join(" ")}
             onBlur={leave("password")} onChange={(e) => setPassword(e.target.value)} />
      {fresh && <span id="password-hint" className="hint">{t("login.passwordHint")}{!staff && <> {t("login.passwordKeep")}</>}</span>}
      <FieldError id="password-error" error={said("password")} />
      {passwordError && <div id="password-refused"><ErrorNote error={error} /></div>}
      <label className="check"><input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} /> {t("login.showPassword")}</label>
    </div>
  );
  const phoneField = (
    <div className="field">
      <label htmlFor="phone">{t("login.phone")}</label>
      <input id="phone" type="tel" inputMode="tel" autoComplete="username" required value={phone}
             aria-describedby={`phone-error phone-hint${phoneError ? " phone-refused" : ""}`}
             aria-invalid={errorCode === "invalid_phone" || !!said("phone")} onBlur={leave("phone")} onChange={(e) => setPhone(e.target.value)} />
      <span id="phone-hint" className="hint">{t("login.phoneHint")}</span>
      <FieldError id="phone-error" error={said("phone")} hint="login.fixPhone" />
      {phoneError && <div id="phone-refused"><ErrorNote error={error} /></div>}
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
              setPhone(""); setPassword(""); setEntered(false); setLeft({}); signOut();
            }}>{t("login.otherNumber")}</button>
          </div>
        </> : <>
        {expired && <p className="notice" role="status">{t("login.expired")}</p>}
        <p>{t(takeOver ? "over.intro" : signup ? `login.signupIntro.${portal}` as Key : "login.intro")}</p>
        {apiMode === "mock" && <p className="notice">{t("login.mock")}<br />
          <span lang="en" className="mono">{{ patient: MOCK_PHONE, doctor: MOCK_DOCTOR_PHONE, verifier: MOCK_VERIFIER_PHONE,
            console: `${MOCK_REVIEWER_PHONE} (reviewer) · ${MOCK_ADMIN_PHONE} (admin)` }[portal]} · {MOCK_PASSWORD}</span></p>}

        {!signup && (
          <form onSubmit={onPhone} noValidate>
            {phoneField}
            {passwordField(false)}
            <button type="submit" className="btn-primary" aria-busy={busy} disabled={busy} onMouseDown={keepField}>{t("login.verify")}</button>
          </form>
        )}

        {signup && (
          <form onSubmit={onProfile} noValidate>
            {takeOver ? <>
              <div className="field">
                <label htmlFor="healthId">{t("over.id")}</label>
                <input id="healthId" autoComplete="off" spellCheck={false} required maxLength={40} value={record.healthId} aria-invalid={!!said("healthId") || codeError}
                       aria-describedby="healthId-error" onBlur={leave("healthId")} onChange={(e) => setRecord({ ...record, healthId: e.target.value })} />
                <FieldError id="healthId-error" error={said("healthId")} />
              </div>
              <div className="field">
                <label htmlFor="code">{t("over.code")}</label>
                <input id="code" inputMode="numeric" autoComplete="off" required maxLength={20} value={record.code} aria-invalid={!!said("code") || codeError}
                       aria-describedby="code-error code-hint" onBlur={leave("code")} onChange={(e) => setRecord({ ...record, code: e.target.value })} />
                <span id="code-hint" className="hint">{t("over.codeHint")}</span>
                <FieldError id="code-error" error={said("code")} />
                {codeError && <p className="error-note" role="alert">{t("over.wrong")}</p>}
              </div>
            </> : <>
            <div className="field">
              <label htmlFor="name">{t("login.name")}</label>
              <input id="name" autoComplete="name" required maxLength={120} value={draft.name} aria-invalid={!!said("name")} aria-describedby="name-error"
                     onBlur={leave("name")} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
              <FieldError id="name-error" error={said("name")} />
            </div>
            {!staff && <>
            <BirthDate value={draft.dob} error={said("dob")} onLeave={leave("dob")} onChange={(dob) => setDraft({ ...draft, dob })} />
            <div className="field">
              <label htmlFor="sex">{t("login.sex")}</label>
              <select id="sex" required value={draft.sex} aria-invalid={!!said("sex")} aria-describedby="sex-error" onBlur={leave("sex")}
                      onChange={(e) => setDraft({ ...draft, sex: e.target.value })}>
                <option value="" disabled>{t("login.sex.choose")}</option>
                <option value="F">{t("login.sex.F")}</option>
                <option value="M">{t("login.sex.M")}</option>
                <option value="O">{t("login.sex.O")}</option>
              </select>
              <FieldError id="sex-error" error={said("sex")} />
            </div>
            </>}
            </>}
            {phoneField}
            {passwordField(true)}
            <div className="field">
              <label className="check"><input id="agree" type="checkbox" required checked={agreed} aria-invalid={!!said("agree")} aria-describedby="agree-error"
                                              onChange={(e) => setAgreed(e.target.checked)} /> {t("login.agree")}</label>
              {/* a new tab, so what is typed here is not lost */}
              <p className="check-links"><a href="/privacy" target="_blank" rel="noopener">{t("legal.privacy")}</a> <a href="/terms" target="_blank" rel="noopener">{t("legal.terms")}</a>
                <span className="hint">{t("legal.draft")}</span></p>
              <FieldError id="agree-error" error={said("agree")} />
            </div>
            <button type="submit" className="btn-primary" aria-busy={busy} disabled={busy} onMouseDown={keepField}>{t("login.create")}</button>
          </form>
        )}
        {portal !== "console" && <p className="auth-switch">{t(signup ? "login.haveAccount" : "login.noAccount")}{" "}
          <Link to={`/${portal}/${signup ? "login" : "register"}`} state={location.state}>{t(signup ? "login.title" : `login.signup.${portal}` as Key)}</Link></p>}
        {signup && portal === "patient" && !takeOver && <p className="auth-switch">{t("over.ask")} <Link to="/patient/take-over">{t("over.title")}</Link></p>}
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
