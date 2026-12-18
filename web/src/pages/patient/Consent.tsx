import { Ban, CheckCircle2, QrCode, ShieldOff } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { ApiError } from "../../api/client";
import type { AccessEntry, Consent, Me, QrConsentRequest } from "../../api/types";
import { ConfirmDialog, ErrorNote, Loading, Section } from "../../components/ui";
import { formatDate, formatDateTime, formatNumber, localDigits, toAsciiDigits, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { useLoad, useSession } from "../../session";

const CLOSED = ["expired", "revoked", "declined"];

/** Which part of the record an audit entry touched, from its action (the server writes the route, e.g.
 * "GET /patients/{patient_id}/timeline"); null when it is not a part of the record. */
const PARTS: Array<[RegExp, Key]> = [[/summary/, "history.part.summary"], [/timeline/, "history.part.timeline"],
  [/search/, "history.part.search"], [/safety/, "history.part.safety"], [/vital-thresholds/, "history.part.thresholds"],
  [/document/, "history.part.documents"]];
const partOf = (action: string): Key | null => PARTS.find(([re]) => re.test(action))?.[1] ?? null;

/** What an entry did. Every audit entry that succeeded has result "allow", also a request and an ended access, and neither of those
 * let anyone see the record. */
const outcomeOf = (h: AccessEntry): "allow" | "deny" | "asked" | "ended" | "sent" =>
  h.result !== "allow" ? "deny"
    : /^(consent\.create|caregiver\.request)$/.test(h.action) ? "asked"
    : /^consent\.(end|expire|revoke|suspend)$/.test(h.action) ? "ended"
    : h.action === "cloud_ai.send" ? "sent" : "allow";

/** Repeated entries in a row (same person, same part, same answer, same day) become one line with a count. */
function fold(entries: AccessEntry[]) {
  const lines: Array<{ entry: AccessEntry; count: number }> = [];
  for (const e of entries) {
    const last = lines[lines.length - 1];
    if (last && last.entry.actor_id === e.actor_id && outcomeOf(last.entry) === outcomeOf(e) && partOf(last.entry.action) === partOf(e.action)
        && last.entry.at.slice(0, 10) === e.at.slice(0, 10)) last.count += 1;
    else lines.push({ entry: e, count: 1 });
  }
  return lines;
}

/** A doctor's QR request (GAP, F6), opened from the QR link or the typed short code. The patient sees who asks and for what, and
 * answers here, in their own signed-in app. Any closed, used, foreign or unknown request reads the same. */
export function QrConsentPage() {
  const { ref = "" } = useParams();
  const { t, lang } = useI18n();
  const { api } = useSession();
  const req = useLoad(() => api.request<QrConsentRequest>("GET", `/consents/qr/${encodeURIComponent(ref)}`), [ref]);
  const [answer, setAnswer] = useState<QrConsentRequest | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const shown = answer ?? req.data;

  async function act(verb: "approve" | "decline") {
    setBusy(true);
    setError(null);
    try {
      setAnswer(await api.request<QrConsentRequest>("POST", `/consents/qr/${encodeURIComponent(ref)}/${verb}`));
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const closed = (e: unknown) => e instanceof ApiError && e.code === "not_found";
  const back = <Link className="btn" to="/patient/consent">{t("pqr.toConsent")}</Link>;
  if (req.loading) return <><h1>{t("pqr.title")}</h1><Loading /></>;
  if (!shown || closed(error) || (!answer && shown.status !== "pending")) {
    return <><h1>{t("pqr.title")}</h1>{closed(req.error) || shown ? <p className="notice">{t("pqr.closed")}</p> : <ErrorNote error={req.error} />}{back}</>;
  }
  const what = shown.categories.map((k) => t(`cat.${k}` as Key)).join(", ");
  return (
    <>
      <h1>{t("pqr.title")}</h1>
      <section className="card stack" aria-labelledby="qr-asks">
        <h2 id="qr-asks">{t("pqr.asks", { name: shown.doctor_name })}</h2>
        <p>{t("consent.sees", { what })}</p>
        <p className="muted">{t("pqr.hours", { hours: formatNumber(shown.access_hours, lang) })}</p>
        {shown.status === "pending" ? (
          <>
            <p className="notice">{t("pqr.only")}</p>
            <ErrorNote error={error} />
            <div className="actions">
              <button type="button" className="btn-primary" disabled={busy} onClick={() => act("approve")}>
                <CheckCircle2 size={18} aria-hidden="true" />{t("consent.approve")}
              </button>
              <button type="button" disabled={busy} onClick={() => act("decline")}><Ban size={18} aria-hidden="true" />{t("consent.decline")}</button>
            </div>
          </>
        ) : (
          <>
            <p className="ok-note" role="status">{t(shown.status === "active" ? "pqr.approved" : "pqr.declined")}</p>
            {back}
          </>
        )}
      </section>
    </>
  );
}

/** The short-code way in, for a phone that cannot scan the doctor's QR. */
function QrCodeEntry() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const open = (e: FormEvent) => {
    e.preventDefault();
    const ref = toAsciiDigits(code).replace(/\s+/g, "").toUpperCase();
    if (ref) navigate(`/patient/consent/qr/${encodeURIComponent(ref)}`);
  };
  return (
    <Section id="qr-entry" title={t("pqr.enterTitle")}>
      <form className="card" onSubmit={open} noValidate>
        <div className="field">
          <label htmlFor="qr-code">{t("pqr.code")}</label>
          <input id="qr-code" className="mono" lang="en" autoComplete="off" autoCapitalize="characters" spellCheck={false}
                 aria-describedby="qr-code-hint" value={code} onChange={(e) => setCode(e.target.value)} />
          <span id="qr-code-hint" className="hint">{t("pqr.codeHint")}</span>
        </div>
        <button type="submit" disabled={!code.trim()}><QrCode size={18} aria-hidden="true" />{t("pqr.open")}</button>
      </form>
    </Section>
  );
}

/** M1/C1 Consent Center: who can see the record, one-tap revoke (confirmed), waiting requests, caregiver approvals, the
 * cloud-AI opt-in (not available: FRD question 5 is open) and the access history from the audit log. */
export function ConsentCenter() {
  const { t, lang } = useI18n();
  const { api, claims } = useSession();
  const consents = useLoad(() => api.request<Consent[]>("GET", "/consents"), []);
  const me = useLoad(() => api.request<Me>("GET", "/me"), []);
  const [cloudOn, setCloudOn] = useState<boolean | null>(null); // the answer to the last change, until /me loads again
  // "who saw your information" is about other people: the patient's own actions (uploads, approvals) are left out
  // not the patient's own actions, nor the app's own safety checks (a check that could not finish is recorded as "deny"): nobody looked
  const history = useLoad(async () => (await api.request<AccessEntry[]>("GET", "/me/access-history"))
    .filter((h) => h.actor_id !== claims?.sub && !h.action.startsWith("safety.check.")), []);
  const [revoking, setRevoking] = useState<Consent[] | null>(null); // every active consent of one doctor
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState<string | null>(null);

  const what = (c: Consent) => c.allowed_categories.map((k) => t(`cat.${k}` as Key)).join(", ");
  const name = (c: Consent) => c.grantee_name ?? t("history.someone");
  const all = consents.data ?? [];
  // one card per doctor: a doctor who asked twice has two active consents, shown together and stopped together
  const byDoctor = new Map<string, Consent[]>();
  for (const c of all) if (c.purpose === "TIMELINE" && c.status === "active") byDoctor.set(c.grantee_id, [...(byDoctor.get(c.grantee_id) ?? []), c]);
  const doctors = [...byDoctor.values()];
  const pendingDoctors = all.filter((c) => c.purpose === "TIMELINE" && c.status === "pending");
  const caregivers = all.filter((c) => c.purpose === "CAREGIVER" && (c.status === "pending" || c.status === "active"));
  const past = all.filter((c) => CLOSED.includes(c.status));

  async function act(path: string | string[], message: string | null = null) {
    setError(null);
    setDone(null);
    try {
      for (const p of Array.isArray(path) ? path : [path]) await api.request("POST", p);
      setDone(message);
      consents.reload();
      history.reload();
    } catch (e) {
      setError(e);
    }
  }

  const revokeButton = (c: Consent[]) => (
    <button type="button" className="btn-danger" onClick={() => setRevoking(c)}><ShieldOff size={18} aria-hidden="true" />{t("consent.revoke")}</button>
  );

  return (
    <>
      <h1>{t("consent.title")}</h1>
      <ErrorNote error={error ?? consents.error} />
      {done && <p className="ok-note" role="status">{done}</p>}
      {consents.loading && <Loading />}

      <QrCodeEntry />

      <Section id="doctors" title={t("consent.doctors")}>
        {!consents.loading && doctors.length === 0 && <p className="muted">{t("consent.noDoctors")}</p>}
        <ul className="list">
          {doctors.map((group) => {
            const c = group[0];
            const parts = [...new Set(group.flatMap((g) => g.allowed_categories))];
            const ends = group.map((g) => g.expires_at).filter((e): e is string => !!e).sort().at(-1);
            return (
              <li key={c.grantee_id} className="card">
                <p><strong>{name(c)}</strong></p>
                <p className="muted">{t("consent.sees", { what: what({ ...c, allowed_categories: parts }) })}</p>
                {ends && <p className="muted">{t("consent.expires", { date: formatDate(ends, lang) })}</p>}
                {revokeButton(group)}
              </li>
            );
          })}
        </ul>
      </Section>

      {pendingDoctors.length > 0 && (
        <Section id="pending" title={t("consent.pending")}>
          <ul className="list">
            {pendingDoctors.map((c) => <li key={c.id} className="card notice">{t(c.method === "qr" ? "consent.pendingDoctorQr" : "consent.pendingDoctor", { name: name(c) })}</li>)}
          </ul>
        </Section>
      )}

      {caregivers.length > 0 && (
        <Section id="caregivers" title={t("consent.caregivers")}>
          <ul className="list">
            {caregivers.map((c) => (
              <li key={c.id} className="card">
                <p>{t("consent.caregiverAsk", { name: name(c), tail: localDigits(c.grantee_phone_tail ?? "", lang),
                  days: formatNumber(c.requested_days ?? 0, lang), what: what(c) })}</p>
                {c.status === "pending" ? (
                  <div className="actions">
                    <button type="button" className="btn-primary" onClick={() => act(`/caregiver-authorizations/${c.id}/approve`)}>
                      <CheckCircle2 size={18} aria-hidden="true" />{t("consent.approve")}
                    </button>
                    <button type="button" onClick={() => act(`/caregiver-authorizations/${c.id}/decline`)}><Ban size={18} aria-hidden="true" />{t("consent.decline")}</button>
                  </div>
                ) : (
                  <>
                    {c.expires_at && <p className="muted">{t("consent.expires", { date: formatDate(c.expires_at, lang) })}</p>}
                    {revokeButton([c])}
                  </>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section id="cloud" title={t("cloud.title")}>
        <label className="switch">
          <input type="checkbox" role="switch" checked={cloudOn ?? me.data?.cloud_ai_opt_in ?? false}
                 disabled={!me.data?.cloud_ai_available && !me.data?.cloud_ai_opt_in} aria-describedby="cloud-note"
                 onChange={async (e) => {
                   const on = e.target.checked;
                   setError(null);
                   try {
                     setCloudOn((await api.request<Me>("PUT", "/me/cloud-ai", { body: { opt_in: on } })).cloud_ai_opt_in);
                   } catch (err) {
                     setError(err);
                   }
                 }} />
          {t("cloud.title")}
        </label>
        <p id="cloud-note" className="muted">{t(me.data?.cloud_ai_available ? "cloud.note" : "cloud.off")}</p>
      </Section>

      <Section id="history" title={t("history.title")}>
        {history.loading ? <Loading /> : <ErrorNote error={history.error} />}
        {history.data?.length === 0 && <p className="muted">{t("history.empty")}</p>}
        <ul className="list">
          {history.data && fold(history.data).map(({ entry: h, count }, i) => {
            const outcome = outcomeOf(h);
            const part = partOf(h.action);
            return (
            <li key={`${h.at}-${i}`} className="card row">
              <span><strong>{outcome === "sent" ? t("history.cloudAi") : h.actor_name ?? (h.actor_id ? t("history.someone") : "SwasthyoID")}</strong><br />
                {(part || count > 1) && <>{[part && t(part), count > 1 && t("history.times", { n: formatNumber(count, lang) })].filter(Boolean).join(" · ")}<br /></>}
                <span className="muted">{formatDateTime(h.at, lang)}</span></span>
              <span className={`chip ${outcome === "allow" ? "chip-verified" : outcome === "deny" ? "chip-extraction_failed" : ""}`}>
                {outcome === "allow" && <CheckCircle2 size={14} aria-hidden="true" />}
                {outcome === "deny" && <Ban size={14} aria-hidden="true" />}
                {t(`history.${outcome}`)}
              </span>
            </li>
            );
          })}
        </ul>
      </Section>

      {past.length > 0 && (
        <details className="section">
          <summary>{t("consent.past")}</summary>
          <ul className="list">
            {past.map((c) => <li key={c.id} className="muted">{name(c)} · {t(`consent.status.${c.status}` as Key)}</li>)}
          </ul>
        </details>
      )}

      <ConfirmDialog open={!!revoking} title={revoking ? t("consent.revokeAsk", { name: name(revoking[0]) }) : ""}
                     confirmLabel={t("consent.revokeYes")} onCancel={() => setRevoking(null)}
                     onConfirm={() => { const group = revoking!; setRevoking(null); act(group.map((c) => `/consents/${c.id}/revoke`), t("consent.revoked")); }} />
    </>
  );
}
