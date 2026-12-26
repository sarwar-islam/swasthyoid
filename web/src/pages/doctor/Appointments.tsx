import { CalendarPlus, Check, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import type { DoctorAppointment, OwnSlot } from "../../api/types";
import { ConfirmDialog, CopyButton, ErrorNote, Loading, Section } from "../../components/ui";
import { formatDay, formatNumber, formatSlot, formatTime, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { useLoad, useSession } from "../../session";
import { byDay } from "../patient/Appointments";
import { useMe } from "./doctor";

const LENGTHS = [10, 15, 20, 30, 60]; // the server's (appointments/service.py)

/** The doctor's appointments: requests to answer, approved ones, and the slots patients may ask for. A request shows only what the
 * patient sent with it; the record needs a consent of its own (the patient search page). */
export function DoctorAppointments() {
  const { t, lang } = useI18n();
  const { api } = useSession();
  const me = useMe();
  const list = useLoad(() => api.request<DoctorAppointment[]>("GET", "/appointments"), []);
  const slots = useLoad(() => api.request<OwnSlot[]>("GET", "/appointments/slots"), []);
  const [form, setForm] = useState({ date: "", start: "", end: "", minutes: "20" });
  const [no, setNo] = useState<{ a: DoctorAppointment; verb: "decline" | "cancel" } | null>(null);
  const [error, setError] = useState<{ part: "list" | "slots"; error: unknown } | null>(null);
  const [done, setDone] = useState<{ part: "list" | "slots"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(part: "list" | "slots", work: () => Promise<string>) {
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      setDone({ part, text: await work() });
    } catch (e) {
      setError({ part, error: e });
    } finally {
      setBusy(false);
      list.reload(); // also after a refusal: the patient may have cancelled meanwhile
      slots.reload();
    }
  }
  const answer = (a: DoctorAppointment, verb: "approve" | "decline" | "cancel") => run("list", async () => {
    await api.request("POST", `/appointments/${a.id}/${verb}`);
    return t(`dapt.done.${verb}`);
  });
  const add = (e: FormEvent) => {
    e.preventDefault();
    run("slots", async () => {
      const { opened } = await api.request<{ opened: number }>("POST", "/appointments/slots", { body: { ...form, minutes: Number(form.minutes) } });
      return t("dapt.opened", { n: formatNumber(opened, lang) });
    });
  };
  const input = (name: "date" | "start" | "end", type: string, label: Key) => (
    <div className="field">
      <label htmlFor={`slot-${name}`}>{t(label)}</label>
      <input id={`slot-${name}`} type={type} required value={form[name]} onChange={(e) => setForm({ ...form, [name]: e.target.value })} />
    </div>
  );
  const status = (part: "list" | "slots") => <>
    <ErrorNote error={error?.part === part && error.error} />
    {done?.part === part && <p className="ok-note" role="status">{done.text}</p>}
  </>;
  return (
    <>
      <h1>{t("nav.appointments")}</h1>
      <p className="notice">{t("dapt.intro")}</p>
      <Section id="dapt-list" title={t("dapt.list")}>
        {status("list")}
        {list.loading && !list.data ? <Loading lines={2} /> : <ErrorNote error={list.error} onRetry={list.reload} />}
        {list.data?.length === 0 && <p className="muted">{t("dapt.none")}</p>}
        <ul className="list">
          {list.data?.map((a) => (
            <li key={a.id} className="card">
              <div className="row"><h3>{a.patient_name}</h3>
                <span className={`chip ${a.status === "approved" ? "chip-verified" : "chip-needs_review"}`}>{t(`apt.status.${a.status}`)}</span></div>
              <p>{formatSlot(a.starts_at, lang)}</p>
              <p>{t("dapt.reason")}: {a.reason ?? t("dapt.noReason")}</p>
              <p className="row"><span className="mono" lang="en">{a.health_id}</span><CopyButton value={a.health_id} label="home.copy" /></p>
              <div className="actions">
                {a.status === "requested" && <>
                  <button type="button" className="btn-primary" disabled={busy} onClick={() => answer(a, "approve")}><Check size={18} aria-hidden="true" />{t("dapt.approve")}</button>
                  <button type="button" disabled={busy} onClick={() => setNo({ a, verb: "decline" })}><X size={18} aria-hidden="true" />{t("dapt.decline")}</button>
                </>}
                {a.status === "approved" && <>
                  <Link className="btn" to="/doctor" state={{ healthId: a.health_id }}>{t("dapt.askRecord")}</Link>
                  <button type="button" disabled={busy} onClick={() => setNo({ a, verb: "cancel" })}><X size={18} aria-hidden="true" />{t("apt.cancel")}</button>
                </>}
              </div>
            </li>
          ))}
        </ul>
      </Section>
      <Section id="dapt-slots" title={t("dapt.slots")}>
        <form className="card" onSubmit={add}>
          {input("date", "date", "dapt.date")}
          {input("start", "time", "dapt.start")}
          {input("end", "time", "dapt.end")}
          <div className="field">
            <label htmlFor="slot-minutes">{t("dapt.minutes")}</label>
            <select id="slot-minutes" value={form.minutes} onChange={(e) => setForm({ ...form, minutes: e.target.value })}>
              {LENGTHS.map((n) => <option key={n} value={n}>{t("dapt.nMinutes", { n: formatNumber(n, lang) })}</option>)}
            </select>
          </div>
          {status("slots")}
          <button type="submit" className="btn-primary" disabled={busy || me.data?.status !== "verified" || !form.date || !form.start || !form.end}>
            <CalendarPlus size={18} aria-hidden="true" />{t("dapt.open")}</button>
        </form>
        {slots.loading && !slots.data ? <Loading lines={2} /> : <ErrorNote error={slots.error} onRetry={slots.reload} />}
        {slots.data?.length === 0 && <p className="muted section">{t("dapt.noSlots")}</p>}
        {slots.data && byDay(slots.data).map(([day, ofDay]) => (
          <details key={day} open>
            <summary>{formatDay(ofDay[0].starts_at, lang)}</summary>
            <ul className="slots">
              {ofDay.map((s) => (
                <li key={s.id}>{s.taken ? <span className="chip chip-needs_review">{formatTime(s.starts_at, lang)} · {t("dapt.taken")}</span>
                  : <button type="button" disabled={busy} aria-label={t("dapt.remove", { time: formatSlot(s.starts_at, lang) })}
                            onClick={() => run("slots", async () => { await api.request("DELETE", `/appointments/slots/${s.id}`); return t("dapt.removed"); })}>
                      {formatTime(s.starts_at, lang)} <X size={16} aria-hidden="true" /></button>}</li>
              ))}
            </ul>
          </details>
        ))}
      </Section>
      <ConfirmDialog open={!!no} title={no ? t(`dapt.ask.${no.verb}`, { name: no.a.patient_name }) : ""} confirmLabel={t(no?.verb === "cancel" ? "apt.cancelYes" : "dapt.declineYes")}
                     onCancel={() => setNo(null)} onConfirm={() => { const x = no!; setNo(null); answer(x.a, x.verb); }}>
        <p>{t("dapt.told")}</p>
      </ConfirmDialog>
    </>
  );
}
