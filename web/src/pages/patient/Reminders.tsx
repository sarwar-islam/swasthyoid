import { CalendarPlus, Check, Clock, Pause, Play, SkipForward, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import type { Reminder, ReminderLogAction, ReminderStatus } from "../../api/types";
import { AddToCalendar, dailyFile } from "../../components/AddToCalendar";
import { ConfirmDialog, ErrorNote, Loading, Section } from "../../components/ui";
import { formatDate, localDigits, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { saveFile } from "../../save";
import { useLoad, useSession } from "../../session";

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
          <label htmlFor={`time-${r.id}`}>{t("rem.pickTime")}</label>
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

/** M8: reminders proposed from verified events never run until the patient switches them on; they repeat what was written and
 * never suggest a dose. The patient pauses, resumes or stops them, and logs taken, skipped or snoozed. */
export function Reminders() {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const list = useLoad(() => api.request<Reminder[]>("GET", "/reminders"), []);
  const [error, setError] = useState<unknown>(null);
  const [stopping, setStopping] = useState<Reminder | null>(null);

  async function call(method: "PATCH" | "POST", path: string, body: object) {
    setError(null);
    try {
      await api.request(method, path, { body });
      list.reload();
    } catch (e) {
      setError(e);
    }
  }
  const setStatus = (r: Reminder, status: ReminderStatus) => call("PATCH", `/reminders/${r.id}`, { status });

  // a follow-up's words are its date (reminders/service.py)
  const dateOf = (r: Reminder) => (r.kind === "follow_up" && /^\d{4}-\d{2}-\d{2}$/.test(r.as_written) ? r.as_written : null);
  const card = (r: Reminder) => (
    <li key={r.id} className="card">
      <p><strong>{t(`rem.kind.${r.kind}` as Key)}</strong> · {dateOf(r) ? formatDate(dateOf(r)!, lang) : r.as_written}</p>
      {dateOf(r) && <AddToCalendar date={dateOf(r)!} />}
      {r.kind === "medicine" && r.status === "active" && <Times r={r} onSave={(times) => call("PATCH", `/reminders/${r.id}`, { times })} />}
      {r.status !== "active" && r.times.length > 0 && <p className="muted">{t("rem.times", { times: localDigits(r.times.join(", "), lang) })}</p>}
      {r.log[0] && <p className="muted">{t("rem.last", { action: t(`rem.${r.log[0].action}` as Key), when: formatDate(r.log[0].at, lang) })}</p>}
      <Link to="/patient/timeline">{t("rem.source")}</Link>
      <div className="actions">
        {r.status === "proposed" && <>
          <button type="button" className="btn-primary" onClick={() => setStatus(r, "active")}><Play size={18} aria-hidden="true" />{t("rem.confirm")}</button>
          <button type="button" onClick={() => setStatus(r, "ended")}><X size={18} aria-hidden="true" />{t("rem.dismiss")}</button>
        </>}
        {r.status === "active" && <>
          {LOG.map(([action, Icon]) => (
            <button key={action} type="button" onClick={() => call("POST", `/reminders/${r.id}/log`, { action, at: new Date().toISOString() })}>
              <Icon size={18} aria-hidden="true" />{t(`rem.${action}` as Key)}
            </button>
          ))}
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
      <p className="notice">{t("rem.intro")}</p>
      <p className="notice">{t("rem.notSent")}</p>
      <ErrorNote error={error ?? list.error} />
      {list.loading && !list.data ? <Loading /> : <>{group("proposed", "rem.proposed")}{group("active", "rem.active")}{group("paused", "rem.paused")}</>}
      <ConfirmDialog open={!!stopping} title={t("rem.stopAsk")} confirmLabel={t("rem.stopYes")} onCancel={() => setStopping(null)}
                     onConfirm={() => { const r = stopping!; setStopping(null); setStatus(r, "ended"); }} />
    </>
  );
}
