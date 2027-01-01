import { BellRing, Boxes, CalendarPlus, Check, Clock, ListChecks, Pause, Play, Plus, SkipForward, X } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { syncAlarms } from "../../alarm";
import type { Reminder, ReminderLogAction, ReminderStatus } from "../../api/types";
import { AddToCalendar, dailyFile } from "../../components/AddToCalendar";
import { ReportedAllergies } from "../../components/ReportedAllergies";
import { ConfirmDialog, ErrorNote, Loading, Section } from "../../components/ui";
import { formatDate, formatNumber, localDigits, toAsciiDigits, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { saveFile } from "../../save";
import { useLoad, useSession } from "../../session";
import { PHONE_PATH } from "./PhoneReminders";

const LOG: Array<[ReminderLogAction, typeof Check]> = [["taken", Check], ["skipped", SkipForward], ["snoozed", Clock]];

/** The clock times the patient picks for one medicine: never filled in or suggested from the written frequency. */
function Times({ r, onSave }: { r: Reminder; onSave: (times: string[]) => void }) {
  const { t, lang } = useI18n();
  const [time, setTime] = useState("");
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (time) onSave([...r.times, time]);
    setTime("");
  };
  return (
    <div className="stack">
      {r.times.length > 0 && <ul className="list">{r.times.map((x) => (
        <li key={x} className="row"><strong>{localDigits(x, lang)}</strong>
          <button type="button" aria-label={t("rem.removeTime", { time: localDigits(x, lang) })} onClick={() => onSave(r.times.filter((y) => y !== x))}>
            <X size={18} aria-hidden="true" /></button></li>))}</ul>}
      {r.times.length < 6 && (
        <form onSubmit={add}>
          <label htmlFor={`time-${r.id}`}>{t(r.kind === "task" ? "rem.own.time" : "rem.pickTime")}</label>
          <div className="actions">
            <input id={`time-${r.id}`} type="time" required value={time} onChange={(e) => setTime(e.target.value)} />
            <button type="submit"><Clock size={18} aria-hidden="true" />{t("rem.addTime")}</button>
          </div>
        </form>
      )}
      {r.times.length > 0 && <>
        <button type="button" onClick={() => saveFile("reminder.ics", "text/calendar", dailyFile(r.id, r.times, t("rem.event")))}>
          <CalendarPlus size={18} aria-hidden="true" />{t("cal.add")}</button>
        <p className="muted">{t("rem.calHint")}</p>
      </>}
    </div>
  );
}

const STOCK = [["left", "stk.left"], ["each", "stk.each"], ["warn_at", "stk.warnAt"]] as const;
/** The patient's own count of a medicine. Every number is theirs: none is filled in or worked out from the prescription. */
function Stock({ r, onSave }: { r: Reminder; onSave: (stock: Reminder["stock"]) => Promise<boolean> }) {
  const { t, lang } = useI18n();
  const [draft, setDraft] = useState<Record<"left" | "each" | "warn_at", string> | null>(null);
  const [bad, setBad] = useState(false);
  const s = r.stock;
  const open = () => { setBad(false); setDraft({ left: `${s?.left ?? ""}`, each: `${s?.each ?? ""}`, warn_at: `${s?.warn_at ?? ""}` }); };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const typed = (k: keyof NonNullable<typeof draft>) => { const v = toAsciiDigits(draft![k].trim()); return /^\d{1,4}(\.\d{1,2})?$/.test(v) ? Number(v) : null; };
    const [left, each, warn_at] = [typed("left"), typed("each"), typed("warn_at")];
    const wrong = left === null || !each || warn_at === null;
    setBad(wrong);
    if (!wrong && await onSave({ left, each, warn_at })) setDraft(null);
  };
  if (draft) return (
    <form className="stack" onSubmit={submit} noValidate>
      <p className="muted">{t("stk.what")}</p>
      {STOCK.map(([k, label]) => (
        <div key={k} className="field">
          <label htmlFor={`stk-${k}-${r.id}`}>{t(label)}</label>
          <input id={`stk-${k}-${r.id}`} inputMode="decimal" autoComplete="off" maxLength={7} value={draft[k]} aria-describedby={bad ? `stk-bad-${r.id}` : undefined}
                 onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
        </div>
      ))}
      {bad && <p id={`stk-bad-${r.id}`} className="error-note" role="alert">{t("stk.bad")}</p>}
      <div className="actions"><button type="submit" className="btn-primary">{t("vitals.save")}</button>
        <button type="button" onClick={() => setDraft(null)}>{t("common.cancel")}</button></div>
    </form>
  );
  if (!s) return <button type="button" onClick={open}><Boxes size={18} aria-hidden="true" />{t("stk.start")}</button>;
  return (
    <div className="section">
      <p className={s.left <= s.warn_at ? "notice" : undefined}>{t("stk.now", { n: formatNumber(s.left, lang) })}{s.left <= s.warn_at && ` ${t("stk.low")}`}</p>
      <div className="actions"><button type="button" onClick={open}>{t("stk.change")}</button>
        <button type="button" onClick={() => onSave(null)}>{t("stk.stop")}</button></div>
    </div>
  );
}

/** What one press says: a medicine is taken, anything else is done. */
export const logLabel = (r: Reminder, action: ReminderLogAction): Key => (r.kind === "task" && action === "taken" ? "rem.done" : `rem.${action}` as Key);

/** A reminder in the patient's own words, for a medicine with no paper or something to do. Nothing is suggested, and it says what it is not. */
function OwnReminder({ onSaved }: { onSaved: () => void }) {
  const { t } = useI18n();
  const { api } = useSession();
  const empty = { kind: "", text: "", time: "" };
  const [draft, setDraft] = useState<typeof empty | null>(null);
  const [key, setKey] = useState(() => crypto.randomUUID()); // the same words sent twice make one reminder
  const [bad, setBad] = useState<keyof typeof empty | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (!draft) return <>
    {saved && <p className="ok-note" role="status">{t("rem.own.saved")}</p>}
    <p className="actions"><button type="button" className="btn-primary" onClick={() => { setSaved(false); setDraft(empty); }}><Plus size={18} aria-hidden="true" />{t("rem.own.add")}</button></p>
  </>;
  const close = () => { setDraft(null); setBad(null); setError(null); };
  const change = (part: Partial<typeof empty>) => { setDraft({ ...draft, ...part }); setKey(crypto.randomUUID()); };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const wrong = (["kind", "text", "time"] as const).find((k) => !draft[k].trim()) ?? null;
    setBad(wrong);
    setError(null);
    if (wrong) return;
    setBusy(true);
    try {
      await api.request("POST", "/reminders", { body: { kind: draft.kind, text: draft.text.trim(), times: [draft.time] }, idempotencyKey: key });
      close();
      setSaved(true);
      onSaved();
    } catch (x) {
      setError(x);
    }
    setBusy(false);
  };
  const missing = (k: keyof typeof empty) => bad === k && <p id={`rem-own-${k}-bad`} className="error-note" role="alert">{t(`rem.own.${k}Missing`)}</p>;
  return (
    <form className="card section" noValidate onSubmit={submit} aria-label={t("rem.own.add")}>
      <fieldset className="segmented" aria-describedby={bad === "kind" ? "rem-own-kind-bad" : undefined}>
        <legend>{t("rem.own.kind")}</legend>
        {(["medicine", "task"] as const).map((k) => (
          <label key={k}><input type="radio" name="rem-own-kind" value={k} checked={draft.kind === k} onChange={() => change({ kind: k })} />{t(`rem.kind.${k}`)}</label>))}
        {missing("kind")}
      </fieldset>
      {draft.kind === "medicine" && <p className="notice">{t("rem.own.unchecked")} <Link to="/patient/own-history">{t("own.title")}</Link></p>}
      <div className="field">
        <label htmlFor="rem-own-text">{t("rem.own.text")}</label>
        <input id="rem-own-text" value={draft.text} maxLength={120} autoComplete="off" aria-invalid={bad === "text"}
               aria-describedby={`rem-own-text-hint${bad === "text" ? " rem-own-text-bad" : ""}`} onChange={(e) => change({ text: e.target.value })} />
        <span id="rem-own-text-hint" className="hint">{t("rem.own.textHint")}</span>
        {missing("text")}
      </div>
      <div className="field">
        <label htmlFor="rem-own-time">{t("rem.own.time")}</label>
        <input id="rem-own-time" type="time" value={draft.time} aria-invalid={bad === "time"}
               aria-describedby={`rem-own-time-hint${bad === "time" ? " rem-own-time-bad" : ""}`} onChange={(e) => change({ time: e.target.value })} />
        <span id="rem-own-time-hint" className="hint">{t("rem.own.timeHint")}</span>
        {missing("time")}
      </div>
      <ErrorNote error={error} />
      <div className="actions"><button type="submit" className="btn-primary" disabled={busy} aria-busy={busy}>{t("rem.confirm")}</button>
        <button type="button" disabled={busy} onClick={close}>{t("common.cancel")}</button></div>
    </form>
  );
}

/** M8: reminders proposed from verified events never run until the patient switches them on; they repeat what was written and
 * never suggest a dose. One the patient wrote themself says so. The patient pauses, resumes or stops them, and logs taken, skipped or snoozed. */
export function Reminders() {
  const { t, lang } = useI18n();
  const { api, claims } = useSession();
  const list = useLoad(() => api.request<Reminder[]>("GET", "/reminders"), []);
  // a time changed here rings on this phone at once (the Android app); someone else's record never does
  useEffect(() => { if (list.data && claims && !claims.guardian) syncAlarms(api, claims.sub, t).catch(setError); }, [list.data]);
  const [error, setError] = useState<unknown>(null);
  const [stopping, setStopping] = useState<Reminder | null>(null);
  const [params, setParams] = useSearchParams();
  const called = params.get("now")?.split(","); // opened from the notification on the phone (public/sw.js)

  async function call(method: "PATCH" | "POST", path: string, body: object) {
    setError(null);
    try {
      await api.request(method, path, { body });
      list.reload();
      return true;
    } catch (e) {
      setError(e);
      return false;
    }
  }
  const setStatus = (r: Reminder, status: ReminderStatus) => call("PATCH", `/reminders/${r.id}`, { status });

  const logButtons = (r: Reminder, done?: () => void) => LOG.map(([action, Icon]) => (
    <button key={action} type="button" onClick={async () => { if (await call("POST", `/reminders/${r.id}/log`, { action, at: new Date().toISOString() })) done?.(); }}>
      <Icon size={18} aria-hidden="true" />{t(logLabel(r, action))}
    </button>
  ));
  // each answered medicine leaves the list; the last one takes it away
  const answered = (id: string) => { const left = called!.filter((x) => x !== id); setParams(left.length ? { now: left.join(",") } : {}, { replace: true }); };
  const nowOn = called && (list.data ?? []).filter((r) => called.includes(r.id) && r.status === "active");

  // a follow-up's words are its date (reminders/service.py)
  const dateOf = (r: Reminder) => (r.kind === "follow_up" && /^\d{4}-\d{2}-\d{2}$/.test(r.as_written) ? r.as_written : null);
  const card = (r: Reminder) => (
    <li key={r.id} className="card">
      <p><strong>{t(`rem.kind.${r.kind}` as Key)}</strong> · {dateOf(r) ? formatDate(dateOf(r)!, lang) : <bdi>{r.as_written}</bdi>}</p>
      {!r.source_event_id && <p className="muted">{t("rem.own.label")}</p>}
      {dateOf(r) && <AddToCalendar date={dateOf(r)!} />}
      {(r.kind === "medicine" || r.kind === "task") && r.status === "active" && <Times r={r} onSave={(times) => call("PATCH", `/reminders/${r.id}`, { times })} />}
      {r.kind === "medicine" && r.status === "active" && <Stock r={r} onSave={(stock) => call("PATCH", `/reminders/${r.id}`, { stock })} />}
      {r.status !== "active" && r.times.length > 0 && <p className="muted">{t("rem.times", { times: localDigits(r.times.join(", "), lang) })}</p>}
      {r.log[0] && <p className="muted">{t("rem.last", { action: t(logLabel(r, r.log[0].action)), when: formatDate(r.log[0].at, lang) })}</p>}
      {r.source_event_id && <Link to="/patient/timeline">{t("rem.source")}</Link>}
      <div className="actions">
        {r.status === "proposed" && <>
          <button type="button" className="btn-primary" onClick={() => setStatus(r, "active")}><Play size={18} aria-hidden="true" />{t("rem.confirm")}</button>
          <button type="button" onClick={() => setStatus(r, "ended")}><X size={18} aria-hidden="true" />{t("rem.dismiss")}</button>
        </>}
        {r.status === "active" && <>
          {logButtons(r)}
          <button type="button" onClick={() => setStatus(r, "paused")}><Pause size={18} aria-hidden="true" />{t("rem.pause")}</button>
        </>}
        {r.status === "paused" && <button type="button" onClick={() => setStatus(r, "active")}><Play size={18} aria-hidden="true" />{t("rem.resume")}</button>}
        {(r.status === "active" || r.status === "paused") && <button type="button" onClick={() => setStopping(r)}>{t("rem.stop")}</button>}
      </div>
    </li>
  );

  const group = (status: ReminderStatus, title: Key) => {
    const items = (list.data ?? []).filter((r) => r.status === status);
    return (
      <Section id={`rem-${status}`} title={t(title)}>
        {items.length ? <ul className="list">{items.map(card)}</ul> : <p className="muted">{t("rem.none")}</p>}
      </Section>
    );
  };

  return (
    <>
      <h1>{t("rem.title")}</h1>
      {nowOn && <Section id="rem-now" title={t("rem.now")}>
        {nowOn.length === 0 ? <p className="muted">{t("rem.nowGone")}</p> : <>
          {nowOn.some((r) => r.kind === "medicine") && <p>{t("rem.nowHint")}</p>}
          <ul className="list">{nowOn.map((r) => <li key={r.id} className="card"><p><strong><bdi>{r.as_written}</bdi></strong></p>
            <div className="actions">{logButtons(r, () => answered(r.id))}</div></li>)}</ul>
        </>}
      </Section>}
      <p className="notice">{t("rem.intro")}</p>
      <p className="notice">{t("rem.notSent")}</p>
      <p className="actions"><Link className="btn" to={PHONE_PATH}><BellRing size={18} aria-hidden="true" />{t("ph.title")}</Link>
        <Link className="btn" to="/patient/medicine-log"><ListChecks size={18} aria-hidden="true" />{t("ml.title")}</Link></p>
      <OwnReminder onSaved={list.reload} />
      <ReportedAllergies patientId={claims?.sub} matchesOnly />
      <ErrorNote error={error ?? list.error} />
      {list.loading && !list.data ? <Loading /> : <>{group("proposed", "rem.proposed")}{group("active", "rem.active")}{group("paused", "rem.paused")}</>}
      <ConfirmDialog open={!!stopping} title={t("rem.stopAsk")} confirmLabel={t("rem.stopYes")} onCancel={() => setStopping(null)}
                     onConfirm={() => { const r = stopping!; setStopping(null); setStatus(r, "ended"); }} />
    </>
  );
}
