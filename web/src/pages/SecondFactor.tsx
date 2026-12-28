import { ShieldCheck } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { apiMode } from "../api";
import { MOCK_CODE } from "../api/mockConstants";
import type { RecoveryCodes, SecondFactorState, TokenPair, TotpSecret } from "../api/types";
import { LanguageToggle, SkipLink, ThemeSelect, usePageTitle } from "../components/Controls";
import { BoatMark } from "../components/River";
import { ErrorNote, Loading } from "../components/ui";
import { formatNumber, toAsciiDigits, useI18n } from "../i18n/i18n";
import { saveFile } from "../save";
import { useLoad, useSession } from "../session";

/** One code box with its button. Letters are allowed: a recovery code has them. */
function CodeForm({ hint, onCode }: { hint?: string; onCode: (code: string) => Promise<void> }) {
  const { t } = useI18n();
  const [code, setCode] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onCode(toAsciiDigits(code.trim()));
    } catch (err) {
      setError(err);
      setBusy(false);
      document.getElementById("second-code")?.focus();
    }
  };
  return (
    <form onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="second-code">{t("2fa.code")}</label>
        <input id="second-code" autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} maxLength={20} required value={code}
               aria-invalid={!!error} aria-describedby={`${hint ? "second-hint " : ""}second-error`} onChange={(e) => setCode(e.target.value)} />
        {hint && <span id="second-hint" className="hint">{hint}</span>}
        <div id="second-error"><ErrorNote error={error} /></div>
      </div>
      {apiMode === "mock" && <p className="hint">{t("login.mock")} <span className="mono">{MOCK_CODE}</span></p>}
      <button type="submit" className="btn-primary" aria-busy={busy} disabled={busy}>{t("2fa.continue")}</button>
    </form>
  );
}

/** Setting the second step up: the app, the QR (drawn here, never by another site), the first code, then the recovery codes once. */
function SetUp() {
  const { t } = useI18n();
  const { api, signIn } = useSession();
  const [src, setSrc] = useState<string | null>(null);
  const [done, setDone] = useState<RecoveryCodes | null>(null);
  const [kept, setKept] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const asked = useRef<Promise<TotpSecret> | null>(null); // each request makes a new key and ends the one before: ask once, also where React runs effects twice
  const secret = useLoad(() => (asked.current ??= api.request<TotpSecret>("POST", "/auth/2fa/enrol")), []);
  useEffect(() => {
    if (!secret.data) return;
    // dark on light whatever the theme: phone cameras need the contrast
    QRCode.toString(secret.data.uri, { type: "svg", margin: 2, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } })
      .then((svg) => setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`), () => {}); // the key below still works
  }, [secret.data]);
  useEffect(() => { if (done) title.current?.focus(); }, [done]);
  if (done) return (<>
    <h2 ref={title} tabIndex={-1}>{t("2fa.codesTitle")}</h2>
    <p>{t("2fa.codesBody")}</p>
    <ul className="recovery-codes mono" lang="en">{done.recovery_codes.map((c) => <li key={c}>{c}</li>)}</ul>
    <div className="actions">
      <button type="button" onClick={() => saveFile("swasthyoid-recovery-codes.txt", "text/plain", `${done.recovery_codes.join("\n")}\n`)}>{t("2fa.save")}</button>
    </div>
    <label className="check"><input type="checkbox" checked={kept} onChange={(e) => setKept(e.target.checked)} /> {t("2fa.kept")}</label>
    <div className="actions"><button type="button" className="btn-primary" disabled={!kept} onClick={() => signIn(done)}>{t("2fa.continue")}</button></div>
  </>);
  if (!secret.data) return secret.error ? <ErrorNote error={secret.error} onRetry={() => { asked.current = null; secret.reload(); }} /> : <Loading lines={3} />;
  return (<>
    <p>{t("2fa.why")}</p>
    <ol className="stack">
      <li>{t("2fa.step1")}</li>
      <li>{t("2fa.step2")}
        <div className="qr-box">{src && <img src={src} alt={t("2fa.qrAlt")} width={220} height={220} />}</div>
        <p>{t("2fa.samePhone")} <a className="btn" href={secret.data.uri}>{t("2fa.openApp")}</a></p>
        <p>{t("2fa.key")}<br /><span className="mono" lang="en">{secret.data.secret.match(/.{1,4}/g)!.join(" ")}</span></p>
      </li>
      <li>{t("2fa.step3")}</li>
    </ol>
    <CodeForm onCode={async (code) => setDone(await api.request<RecoveryCodes>("POST", "/auth/2fa/confirm", { body: { code } }))} />
  </>);
}

/** Between the password and the staff's pages (session.tsx RequireRole): the code from the app, or setting it up the first time. The
 * server refuses everything else until then. */
export default function SecondFactor({ step }: { step: "enrol" | "verify" }) {
  const { t } = useI18n();
  const { api, signIn, signOut } = useSession();
  const title = t(step === "enrol" ? "2fa.enrolTitle" : "2fa.title");
  usePageTitle(title);
  return (
    <div className="shell" data-portal="staff">
      <SkipLink />
      <header className="topbar">
        <span className="brand"><BoatMark />{t("app.name")}</span>
        <div className="controls"><LanguageToggle /><ThemeSelect /></div>
      </header>
      <main id="main" className="content auth" tabIndex={-1}>
        <div className="card">
          <h1>{title}</h1>
          {step === "enrol" ? <SetUp /> : <>
            <p>{t("2fa.verifyIntro")}</p>
            <CodeForm hint={t("2fa.codeHint")} onCode={async (code) => signIn(await api.request<TokenPair>("POST", "/auth/2fa/verify", { body: { code } }))} />
          </>}
          <p className="auth-switch"><button type="button" className="btn-link" onClick={signOut}>{t("common.signOut")}</button></p>
        </div>
        {step === "verify" && <details className="auth-help"><summary>{t("2fa.lostTitle")}</summary><p>{t("2fa.lost")}</p></details>}
      </main>
    </div>
  );
}

/** On the staff account page: whether it is on, and moving it to another phone (off, with the password, then set up again). */
export function SecondFactorSection() {
  const { t, lang } = useI18n();
  const { api, signIn } = useSession();
  const state = useLoad(() => api.request<SecondFactorState>("GET", "/auth/2fa"), []);
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const off = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      signIn(await api.request<TokenPair>("POST", "/auth/2fa/disable", { body: { current_password: password } }));
      setOpen(false); // where the role needs it, RequireRole now shows the set-up instead of this page
      setPassword("");
      state.reload();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card section" aria-labelledby="second-title">
      <h2 id="second-title"><ShieldCheck size={20} aria-hidden="true" /> {t("2fa.accountTitle")}</h2>
      {!state.data ? state.error ? <ErrorNote error={state.error} onRetry={state.reload} /> : <Loading lines={2} />
        : !state.data.on ? <><p>{t("2fa.off")}</p>{open ? <SetUp /> : <button type="button" onClick={() => setOpen(true)}>{t("2fa.enrolTitle")}</button>}</>
        : <>
          <p>{t("2fa.on", { n: formatNumber(state.data.recovery_left, lang) })}</p>
          {!open ? <button type="button" onClick={() => setOpen(true)}>{t("2fa.move")}</button> : (
            <form className="stack" onSubmit={off} noValidate>
              <p>{t("2fa.moveBody")}</p>
              <div className="field">
                <label htmlFor="second-password">{t("account.current")}</label>
                <input id="second-password" type="password" autoComplete="current-password" maxLength={128} value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              <ErrorNote error={error} />
              <div className="actions">
                <button type="submit" className="btn-danger" disabled={busy || !password}>{t("2fa.moveDo")}</button>
                <button type="button" onClick={() => { setOpen(false); setPassword(""); setError(null); }}>{t("req.cancel")}</button>
              </div>
            </form>
          )}
        </>}
    </section>
  );
}
