import { CalendarPlus, Send } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import type { Appointment, DoctorSlots, Slot } from "../../api/types";
import { appointmentFile } from "../../components/AddToCalendar";
import { ConfirmDialog, ErrorNote, Loading, Section } from "../../components/ui";
import { Dictate } from "../../components/Voice";
import { formatDay, formatSlot, formatTime, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { saveFile } from "../../save";
import { useLoad, useSession } from "../../session";

const MAX_REASON = 500; // the server's limit (api/appointments.py)
export const isLive = (a: { status: Appointment["status"]; ends_at: string }) =>
  (a.status === "requested" || a.status === "approved") && new Date(a.ends_at) > new Date();

/** Slots under their day, in time order (the server sends them so). */
export function byDay<T extends Slot>(slots: T[]): Array<[string, T[]]> {
  const days = new Map<string, T[]>();
  for (const s of slots) {
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date(s.starts_at));
    days.set(day, [...(days.get(day) ?? []), s]);
  }
  return [...days];
}

/** A doctor's free slots, and the request for one. Sending it is the patient's consent for that doctor to read this request only. */
function Doctor({ doctor, onSent }: { doctor: DoctorSlots; onSent: () => void }) {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const [slot, setSlot] = useState<Slot | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const id = `apt-${doctor.doctor_id}`;
  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!slot) return;
    setBusy(true);
    setError(null);
    try {
      await api.request("POST", "/appointments", { body: { slot_id: slot.id, reason } });
      setSlot(null);
      setReason("");
      onSent();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="card">
      <h3>{doctor.name}</h3>
      <form onSubmit={send} noValidate>
        {byDay(doctor.slots).map(([day, slots], i) => (
          <details key={day} open={i === 0}>
            <summary>{formatDay(slots[0].starts_at, lang)}</summary>
            <div className="slots" role="group" aria-label={`${doctor.name}, ${formatDay(slots[0].starts_at, lang)}`}>
              {slots.map((s) => <button key={s.id} type="button" aria-pressed={slot?.id === s.id} onClick={() => setSlot(s)}>{formatTime(s.starts_at, lang)}</button>)}
            </div>
          </details>
        ))}
        {slot && (
          <>
            <p><strong>{t("apt.picked", { when: formatSlot(slot.starts_at, lang) })}</strong></p>
            <div className="field">
              <label htmlFor={id}>{t("apt.reason")}</label>
              <textarea id={id} rows={3} maxLength={MAX_REASON} value={reason} aria-describedby={`${id}-hint`} onChange={(e) => setReason(e.target.value)} />
              <span id={`${id}-hint`} className="hint">{t("apt.reasonHint")}</span>
              <div className="actions"><Dictate onText={(said) => setReason((x) => `${x} ${said}`.trim().slice(0, MAX_REASON))} /></div>
            </div>
            <p className="notice">{t("apt.shares", { name: doctor.name })}</p>
          </>
        )}
        <ErrorNote error={error} />
        {slot && <button type="submit" className="btn-primary" disabled={busy}><Send size={18} aria-hidden="true" />{t("apt.send")}</button>}
      </form>
    </li>
  );
}

/** Appointments (owner decision 2026-12-26): the patient asks for a doctor's free slot and the doctor approves. It never opens the
 * record: that stays a consent of its own. */
export function Appointments() {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const mine = useLoad(() => api.request<Appointment[]>("GET", "/appointments"), []);
  const doctors = useLoad(() => api.request<DoctorSlots[]>("GET", "/appointments/doctors"), []);
  const [cancelling, setCancelling] = useState<Appointment | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState<Key | null>(null);
  const refresh = (message: Key) => { setDone(message); mine.reload(); doctors.reload(); };
  const cancel = async (a: Appointment) => {
    setCancelling(null);
    setError(null);
    setDone(null);
    try {
      await api.request("POST", `/appointments/${a.id}/cancel`);
      refresh("apt.cancelled");
    } catch (e) {
      setError(e);
    }
  };
  const live = mine.data?.filter(isLive).reverse() ?? []; // the server sends the latest first; the next one matters most
  const past = mine.data?.filter((a) => !isLive(a)) ?? [];
  const when = (a: Appointment) => formatSlot(a.starts_at, lang);
  return (
    <>
      <h1>{t("nav.appointments")}</h1>
      <p className="notice">{t("apt.intro")}</p>
      <ErrorNote error={error ?? mine.error} onRetry={error ? undefined : mine.reload} />
      {done && <p className="ok-note" role="status">{t(done)}</p>}
      <Section id="apt-mine" title={t("apt.mine")}>
        {mine.loading && !mine.data && <Loading lines={2} />}
        {mine.data && live.length === 0 && <p className="muted">{t("apt.none")}</p>}
        <ul className="list">
          {live.map((a) => (
            <li key={a.id} className="card">
              <div className="row"><h3>{a.doctor_name}</h3>
                <span className={`chip ${a.status === "approved" ? "chip-verified" : "chip-needs_review"}`}>{t(`apt.status.${a.status}`)}</span></div>
              <p>{when(a)}</p>
              {a.reason && <p className="muted">{a.reason}</p>}
              <p className="muted">{t(a.status === "approved" ? "apt.approvedNote" : "apt.waitingNote")}</p>
              <div className="actions">
                {a.status === "approved" && <button type="button" onClick={() => saveFile("appointment.ics", "text/calendar", appointmentFile(a.id, a.starts_at, a.ends_at, t("apt.event")))}>
                  <CalendarPlus size={18} aria-hidden="true" />{t("cal.add")}</button>}
                <button type="button" onClick={() => setCancelling(a)}>{t("apt.cancel")}</button>
              </div>
            </li>
          ))}
        </ul>
        {past.length > 0 && (
          <details className="section">
            <summary>{t("apt.past")}</summary>
            <ul className="list">{past.map((a) => <li key={a.id} className="muted">{a.doctor_name} · {when(a)} · {t(a.status === "approved" ? "apt.status.done" : `apt.status.${a.status}`)}</li>)}</ul>
          </details>
        )}
      </Section>
      <Section id="apt-new" title={t("apt.new")}>
        {doctors.loading && !doctors.data ? <Loading lines={2} /> : <ErrorNote error={doctors.error} onRetry={doctors.reload} />}
        {doctors.data?.length === 0 && <p className="muted">{t("apt.noDoctors")}</p>}
        <ul className="list">{doctors.data?.map((d) => <Doctor key={d.doctor_id} doctor={d} onSent={() => refresh("apt.sent")} />)}</ul>
        <p className="notice section">{t("apt.urgent")} <Link to="/patient/help">{t("more.help")}</Link></p>
      </Section>
      <ConfirmDialog open={!!cancelling} title={cancelling ? t("apt.cancelAsk", { name: cancelling.doctor_name }) : ""} confirmLabel={t("apt.cancelYes")}
                     onCancel={() => setCancelling(null)} onConfirm={() => cancel(cancelling!)}>
        {cancelling && <p>{when(cancelling)}</p>}
      </ConfirmDialog>
    </>
  );
}
