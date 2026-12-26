import { WifiOff } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { Link, useLocation } from "react-router";
import type { Client } from "../../api/client";
import type { Appointment, Me, Reminder, TimelineEvent } from "../../api/types";
import { LanguageToggle, ThemeSelect } from "../../components/Controls";
import { BoatMark } from "../../components/River";
import { ConfirmDialog, ErrorNote, Section } from "../../components/ui";
import { formatDateTime, formatNumber, formatSlot, localDigits, toAsciiDigits, useI18n } from "../../i18n/i18n";
import { canKeepOffline, forget, kept, MIN_PIN, OFFLINE_CHANGED, OFFLINE_PATH, openCopy, renew, turnOn, weakPin, type Copy } from "../../offline";
import { useSession } from "../../session";
import { isLive } from "./Appointments";
import { EntryLines, useEntryTitle } from "./Ask";
import { byDate, currentOf } from "./Timeline";

const listen = (event: string, change: () => void) => { window.addEventListener(event, change); return () => window.removeEventListener(event, change); };
/** When the copy on this device was last renewed; null when there is none. */
export const useKeptAt = () => useSyncExternalStore((change) => listen(OFFLINE_CHANGED, change), () => kept()?.at ?? null, () => null);
const useOnline = () => useSyncExternalStore((change) => {
  const off = [listen("online", change), listen("offline", change)];
  return () => off.forEach((f) => f());
}, () => navigator.onLine, () => true);

async function collect(api: Client, owner: string): Promise<Copy> {
  const [me, events, reminders, appointments] = await Promise.all([api.request<Me>("GET", "/me"), api.request<TimelineEvent[]>("GET", `/patients/${owner}/timeline`),
    api.request<Reminder[]>("GET", "/reminders"), api.request<Appointment[]>("GET", "/appointments")]);
  return { name: me.name, events: currentOf(events), reminders: reminders.filter((r) => r.status === "active"), appointments: appointments.filter(isLive) };
}

const RENEW_MS = 5 * 60_000;
/** In the patient's app: renews the copy when the app opens and as the patient moves about in it (never by itself, or an unattended
 * screen would look used to the server), deletes a copy of another account, and says where the copy is when the internet is gone. */
export function OfflineKeeper() {
  const { t } = useI18n();
  const { api, claims } = useSession();
  const { pathname } = useLocation();
  const online = useOnline();
  const at = useKeptAt();
  const last = useRef(0);
  const owner = claims?.sub;
  useEffect(() => {
    const k = kept();
    if (!k || !owner) return;
    if (k.owner !== owner) return forget();
    if (!navigator.onLine || Date.now() - last.current < RENEW_MS) return;
    last.current = Date.now();
    collect(api, owner).then((copy) => renew(owner, copy)).catch(() => { last.current = 0; }); // the old copy stays, with its own date
  }, [api, owner, pathname, online]);
  return online || !at ? null : <p className="notice" role="status"><WifiOff size={18} aria-hidden="true" /> {t("off.gone")} <Link to={OFFLINE_PATH}>{t("off.open")}</Link></p>;
}

/** On the More page: turn the copy on with a PIN, or delete it. */
export function OfflineSetup() {
  const { t, lang } = useI18n();
  const { api, claims } = useSession();
  const at = useKeptAt();
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<"off.weak" | "off.differ" | "off.full" | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [asking, setAsking] = useState(false);
  if (!canKeepOffline()) return null;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const typed = toAsciiDigits(pin);
    const wrong = weakPin(typed) ? "off.weak" : typed !== toAsciiDigits(again) ? "off.differ" : null;
    setProblem(wrong);
    if (wrong) return;
    setBusy(true);
    try {
      const copy = await collect(api, claims!.sub);
      await turnOn(typed, claims!.sub, copy).catch(() => setProblem("off.full"));
      setPin("");
      setAgain("");
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  const field = (id: string, label: "off.pin" | "off.again", value: string, set: (v: string) => void) => (
    <div className="field">
      <label htmlFor={id}>{t(label)}</label>
      <input id={id} type="password" inputMode="numeric" autoComplete="off" maxLength={64} value={value} aria-describedby={problem ? "off-problem" : undefined}
             aria-invalid={problem === "off.weak" || problem === "off.differ"} onChange={(e) => { set(e.target.value); setProblem(null); }} />
    </div>
  );
  return (
    <section className="card section" aria-labelledby="off-title">
      <h2 id="off-title">{t("off.title")}</h2>
      <p className="muted">{t("off.intro")}</p>
      {at ? <>
        <p className="ok-note" role="status">{t("off.on", { at: formatDateTime(at, lang) })}</p>
        <div className="actions"><Link className="btn" to={OFFLINE_PATH}>{t("off.open")}</Link>
          <button type="button" onClick={() => setAsking(true)}>{t("off.delete")}</button></div>
        <ConfirmDialog open={asking} title={t("off.deleteAsk")} confirmLabel={t("off.delete")} onCancel={() => setAsking(false)}
                       onConfirm={() => { setAsking(false); forget(); }}><p>{t("off.deleteBody")}</p></ConfirmDialog>
      </> : (
        <form onSubmit={submit} noValidate>
          <p className="notice">{t("off.warn")}</p>
          {field("off-pin", "off.pin", pin, setPin)}
          {field("off-again", "off.again", again, setAgain)}
          {problem && <p id="off-problem" className="error-note" role="alert">{t(problem, { n: formatNumber(MIN_PIN, lang) })}</p>}
          <ErrorNote error={error} />
          <button type="submit" className="btn-primary" aria-busy={busy} disabled={busy || !pin || !again}>{t("off.turnOn")}</button>
        </form>
      )}
    </section>
  );
}

/** /patient/offline: the copy, opened with the PIN and not with a sign-in, so it works with no internet. To read only. It closes when the
 * phone is put away or another app is opened. */
export function OfflinePage() {
  const { t, lang } = useI18n();
  const at = useKeptAt();
  const nameOf = useEntryTitle();
  const [pin, setPin] = useState("");
  const [copy, setCopy] = useState<Copy | null>(null);
  const [left, setLeft] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const hide = () => { if (document.visibilityState === "hidden") setCopy(null); };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const got = await openCopy(toAsciiDigits(pin)).catch(() => 0); // a damaged copy opens no more
    setBusy(false);
    setPin("");
    if (typeof got === "number") setLeft(got);
    else { setCopy(got); setLeft(null); }
  };
  const live = copy?.appointments.filter(isLive) ?? []; // one that has passed since the copy was made is not upcoming
  return (
    <div className="shell" data-portal="patient">
      <header className="topbar">
        <Link className="brand" to="/"><BoatMark />{t("app.name")}</Link>
        <div className="controls"><LanguageToggle /><ThemeSelect /></div>
      </header>
      <main id="main" className="content" tabIndex={-1}>
        <h1>{t("off.title")}</h1>
        {at && <p className="notice">{t("off.asOf", { at: formatDateTime(at, lang) })}</p>}
        {!copy && at && (
          <form className="card" onSubmit={submit} noValidate>
            <div className="field">
              <label htmlFor="off-open">{t("off.pin")}</label>
              <input id="off-open" type="password" inputMode="numeric" autoComplete="off" maxLength={64} value={pin} aria-describedby={left === null ? undefined : "off-left"} onChange={(e) => setPin(e.target.value)} />
            </div>
            {left !== null && <p id="off-left" className="error-note" role="alert">{t("off.wrong", { n: formatNumber(left, lang) })}</p>}
            <button type="submit" className="btn-primary" aria-busy={busy} disabled={busy || !pin}>{t("off.show")}</button>
          </form>
        )}
        {!copy && !at && <p className="card" role="status">{t(left === 0 ? "off.deleted" : "off.none")}</p>}
        {copy && at && <>
          <div className="actions"><button type="button" onClick={() => setCopy(null)}>{t("off.close")}</button></div>
          <p><strong><bdi>{copy.name}</bdi></strong></p>
          <Section id="off-apt" title={t("nav.appointments")}>
            {live.length === 0 ? <p className="muted">{t("off.empty")}</p> : (
              <ul className="list">{live.map((a) => <li key={a.id} className="card"><strong><bdi>{a.doctor_name}</bdi></strong><br />
                {formatSlot(a.starts_at, lang)} · {t(`apt.status.${a.status}` as Parameters<typeof t>[0])}</li>)}</ul>
            )}
          </Section>
          <Section id="off-rem" title={t("rem.title")}>
            {copy.reminders.length === 0 ? <p className="muted">{t("off.empty")}</p> : (
              <ul className="list">{copy.reminders.map((r) => <li key={r.id} className="card"><bdi>{r.as_written}</bdi>
                {r.times.length > 0 && <><br />{t("rem.times", { times: r.times.map((x) => localDigits(x, lang)).join(", ") })}</>}</li>)}</ul>
            )}
          </Section>
          <Section id="off-tl" title={t("nav.timeline")}>
            {copy.events.length === 0 ? <p className="muted">{t("off.empty")}</p> : (
              <ul className="list">{[...copy.events].sort(byDate).reverse().map((e) => <li key={e.event_id} className="card"><strong><bdi>{nameOf(e)}</bdi></strong><br /><EntryLines event={e} /></li>)}</ul>
            )}
          </Section>
        </>}
        <p className="section"><Link to="/patient">{t("off.back")}</Link> · <a href="tel:999">{t("emergency.call")}</a></p>
      </main>
    </div>
  );
}
