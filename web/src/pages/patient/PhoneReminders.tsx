import { BellRing, Send, Smartphone, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { ApiError } from "../../api/client";
import type { PushDevice, PushView, Reminder } from "../../api/types";
import { ConfirmDialog, ErrorNote, Loading, Section } from "../../components/ui";
import { formatDate, formatDateTime, localDigits, useI18n } from "../../i18n/i18n";
import type { Key } from "../../i18n/strings";
import { dropPush, keepPush, pushState, turnOnPush, type PushState } from "../../push";
import { useLoad, useSession } from "../../session";

export const PHONE_PATH = "/patient/reminders/phone";

/** In the patient's app: this browser's reminders stay this patient's (push.ts keepPush). Shows nothing. */
export function PushKeeper() {
  const { lang } = useI18n();
  const { api, claims } = useSession();
  const owner = claims?.sub;
  useEffect(() => { if (owner) keepPush(api, owner, lang).catch(() => {}); }, [api, owner, lang]); // the next opening tries again
  return null;
}

/** Is "HH:MM" inside the quiet hours, which may run over midnight? As core/push.py says it. */
export const isQuiet = (at: string, { quiet_from: a, quiet_to: b }: Pick<PushView, "quiet_from" | "quiet_to">) =>
  !!a && !!b && (a < b ? a <= at && at < b : at >= a || at < b);

const STEPS: Partial<Record<PushState, Key[]>> = {
  install: ["ph.install.1", "ph.install.2", "ph.install.3", "ph.install.4"],
  denied: ["ph.denied.1", "ph.denied.2", "ph.denied.3"],
};

/** Reminders on the phone's own screen: turn this phone on, what it may show and when, which medicines, which devices. */
export function PhoneReminders() {
  const { t, lang } = useI18n();
  const { api, claims } = useSession();
  const view = useLoad(() => api.request<PushView>("GET", "/push"), []);
  const list = useLoad(() => api.request<Reminder[]>("GET", "/reminders"), []);
  const [state, setState] = useState(pushState);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [said, setSaid] = useState<Key | null>(null);
  const [quiet, setQuiet] = useState<{ quiet_from: string; quiet_to: string } | null>(null);
  const [muting, setMuting] = useState<string[] | null>(null);
  const [removing, setRemoving] = useState<PushDevice | null>(null);
  const v = view.data;
  const here = v?.devices.find((d) => d.current);
  const clock = (x: string) => localDigits(x, lang);

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    setSaid(null);
    try {
      await work();
    } catch (e) {
      setError(e);
    }
    setBusy(false);
  }
  const save = (change: Partial<PushView>, accept_muted = false) => run(async () => {
    const { enabled, show_names, quiet_from, quiet_to } = { ...v!, ...change };
    try {
      await api.request("PUT", "/push/settings", { body: { enabled, show_names, quiet_from, quiet_to, accept_muted } });
      if ("quiet_from" in change) { setQuiet(null); setSaid("ph.quietSaved"); }
      view.reload();
    } catch (e) {
      if (!(e instanceof ApiError && e.code === "would_mute")) throw e;
      setMuting(e.details.times as string[]);
    }
  });
  const turnOn = () => run(async () => {
    const answer = await turnOnPush(api, v!.public_key!, claims!.sub, lang);
    setState(pushState());
    if (answer !== "granted") return;
    if (!v!.enabled) await api.request("PUT", "/push/settings", { body: { ...v!, enabled: true, accept_muted: true } });
    view.reload();
  });
  const remove = (d: PushDevice) => run(async () => {
    await api.request("DELETE", `/push/subscriptions/${d.id}`);
    if (d.current) await dropPush();
    view.reload();
  });
  const test = () => run(async () => {
    const { result } = await api.request<{ result: "sent" | "failed" | "gone" }>("POST", "/push/test");
    setSaid(`ph.test.${result}` as Key);
    view.reload();
  });

  const hours = quiet ?? { quiet_from: v?.quiet_from ?? "", quiet_to: v?.quiet_to ?? "" };
  const submitQuiet = (e: FormEvent) => { e.preventDefault(); save(hours); };
  const medicines = (list.data ?? []).filter((r) => (r.kind === "medicine" || r.kind === "task") && r.status === "active");
  const steps = STEPS[state];

  if (!v) return <><h1>{t("ph.title")}</h1><ErrorNote error={view.error} />{view.loading && <Loading />}</>;
  return (
    <>
      <h1>{t("ph.title")}</h1>
      <p>{t("ph.intro")}</p>
      <p className="notice">{t("ph.limits")}</p>
      <p>{t("ph.family")} <Link to="/patient/family">{t("fam.title")}</Link></p>
      <ErrorNote error={error ?? view.error ?? list.error} />
      <div aria-live="polite">{said && <p className={said === "ph.test.failed" || said === "ph.test.gone" ? "error-note" : "ok-note"}>{t(said)}</p>}</div>

      <Section id="ph-here" title={t("ph.here")}>
        <div className="card stack">
          {!v.public_key ? <p>{t("ph.off")}</p>
            : here && state === "granted" ? <>
              <p className="ok-note"><BellRing size={18} aria-hidden="true" /> {t("ph.on")}</p>
              <div className="actions">
                <button type="button" aria-busy={busy} disabled={busy} onClick={test}><Send size={18} aria-hidden="true" />{t("ph.test")}</button>
                <button type="button" disabled={busy} onClick={() => remove(here)}>{t("ph.turnOff")}</button>
              </div>
            </> : <>
              <p>{t(`ph.state.${state}` as Key)}</p>
              {steps && <ol>{steps.map((k) => <li key={k}>{t(k)}</li>)}</ol>}
              {(state === "default" || state === "granted") && (
                <div className="actions"><button type="button" className="btn-primary" aria-busy={busy} disabled={busy} onClick={turnOn}>
                  <Smartphone size={18} aria-hidden="true" />{t("ph.turnOn")}</button></div>
              )}
              {state === "denied" && <div className="actions"><button type="button" onClick={() => setState(pushState())}>{t("ph.checkAgain")}</button></div>}
            </>}
          <p className="muted">{t("ph.fallback")} <Link to="/patient/reminders">{t("rem.title")}</Link></p>
        </div>
      </Section>

      {v.devices.length > 0 && <>
        <Section id="ph-what" title={t("ph.what")}>
          <div className="card stack">
            <label className="switch"><input type="checkbox" role="switch" checked={v.enabled} disabled={busy} onChange={(e) => save({ enabled: e.target.checked })} />{t("ph.master")}</label>
            <label className="switch"><input type="checkbox" role="switch" checked={v.show_names} disabled={busy || !v.enabled} aria-describedby="ph-names"
                                             onChange={(e) => save({ show_names: e.target.checked })} />{t("ph.names")}</label>
            <p id="ph-names" className="muted">{t("ph.namesWarn")}</p>
          </div>
        </Section>

        <Section id="ph-quiet" title={t("ph.quiet")}>
          <form className="card" onSubmit={submitQuiet}>
            <p>{t("ph.quietIntro")}</p>
            <div className="actions">
              {(["quiet_from", "quiet_to"] as const).map((k) => (
                <div key={k} className="field"><label htmlFor={k}>{t(k === "quiet_from" ? "ph.quietFrom" : "ph.quietTo")}</label>
                  <input id={k} type="time" required value={hours[k]} onChange={(e) => setQuiet({ ...hours, [k]: e.target.value })} /></div>
              ))}
            </div>
            {hours.quiet_from !== "" && hours.quiet_from === hours.quiet_to && <p className="error-note" role="alert">{t("ph.quietSame")}</p>}
            <div className="actions">
              <button type="submit" disabled={busy || !quiet || hours.quiet_from === hours.quiet_to}>{t("vitals.save")}</button>
              {v.quiet_from && <button type="button" disabled={busy} onClick={() => save({ quiet_from: null, quiet_to: null })}>{t("ph.quietOff")}</button>}
            </div>
          </form>
        </Section>

        <Section id="ph-meds" title={t("ph.meds")}>
          {medicines.length === 0 ? <p className="muted">{t("ph.medsNone")} <Link to="/patient/reminders">{t("rem.title")}</Link></p> : (
            <ul className="list">{medicines.map((r) => {
              const muted = r.times.filter((x) => isQuiet(x, v));
              return (
                <li key={r.id} className="card stack">
                  <label className="switch"><input type="checkbox" role="switch" checked={r.push} disabled={busy || !v.enabled}
                    onChange={(e) => run(async () => { await api.request("PATCH", `/reminders/${r.id}`, { body: { push: e.target.checked } }); list.reload(); })} />
                    <bdi>{r.as_written}</bdi></label>
                  <p className="muted">{r.times.length ? t("rem.times", { times: clock(r.times.join(", ")) }) : t("ph.noTimes")}</p>
                  {muted.length > 0 && r.push && <p className="notice">{t("ph.muted", { times: clock(muted.join(", ")) })}</p>}
                </li>
              );
            })}</ul>
          )}
        </Section>

        <Section id="ph-devices" title={t("ph.devices")}>
          <ul className="list">{v.devices.map((d) => (
            <li key={d.id} className="card stack">
              <p><strong>{d.label ?? t("ph.unknown")}</strong>{d.current && ` · ${t("ph.this")}`}</p>
              <p className="muted">{t("ph.since", { day: formatDate(d.created_at, lang) })} · {d.last_result && d.last_tried_at
                ? t(`ph.last.${d.last_result}` as Key, { at: formatDateTime(d.last_tried_at, lang) }) : t("ph.last.none")}</p>
              <div className="actions"><button type="button" disabled={busy} aria-label={t("ph.removeOne", { device: d.label ?? t("ph.unknown") })} onClick={() => setRemoving(d)}>
                <Trash2 size={18} aria-hidden="true" />{t("ph.remove")}</button></div>
            </li>
          ))}</ul>
        </Section>
      </>}

      <ConfirmDialog open={!!muting} title={t("ph.muteAsk")} confirmLabel={t("ph.muteYes")} onCancel={() => setMuting(null)}
                     onConfirm={() => { setMuting(null); save(hours, true); }}><p>{t("ph.muteBody", { times: clock((muting ?? []).join(", ")) })}</p></ConfirmDialog>
      <ConfirmDialog open={!!removing} title={t("ph.removeAsk")} confirmLabel={t("ph.remove")} onCancel={() => setRemoving(null)}
                     onConfirm={() => { const d = removing!; setRemoving(null); remove(d); }} />
    </>
  );
}
