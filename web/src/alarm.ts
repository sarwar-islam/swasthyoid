import type { Client } from "./api/client";
import type { PushView, Reminder } from "./api/types";
import type { Key } from "./i18n/strings";

// The phone's own alarm, in the Android app only (android/): the app opens this site and gives the page `SwasthyoPhone`. The page hands it
// the times and the words; the phone rings by itself, without internet. Kept on the phone: nothing of it goes to the server.

interface Phone {
  state(): NotificationPermission;
  ask(): void; // the answer comes as PHONE_CHANGED
  settings(): void;
  alarms(json: string): void; // replaces them all; "[]" ends them
  trial(json: string): void;
  save(name: string, type: string, base64: string): void;
  print(): void;
}
declare global { interface Window { SwasthyoPhone?: Phone } }
export const PHONE_CHANGED = "swasthyoid-phone";
export const phone = () => window.SwasthyoPhone;

type Say = (key: Key) => string;
export interface Alarm { at: string; title: string; body: string; path: string; later: string }

/** Is "HH:MM" inside the quiet hours, which may run over midnight? As core/push.py says it. */
export const isQuiet = (at: string, { quiet_from: a, quiet_to: b }: Pick<PushView, "quiet_from" | "quiet_to">) =>
  !!a && !!b && (a < b ? a <= at && at < b : at >= a || at < b);

/** One alarm for each time, by the same choices as the notifications: which reminders, the quiet hours, and names only if wanted. */
export function alarmsOf(list: Reminder[], view: PushView, t: Say): Alarm[] {
  const on = list.filter((r) => (r.kind === "medicine" || r.kind === "task") && r.status === "active" && r.push);
  return [...new Set(on.flatMap((r) => r.times))].filter((at) => !isQuiet(at, view)).sort().map((at) => {
    const now = on.filter((r) => r.times.includes(at));
    return { at, title: t(now.some((r) => r.kind === "task") ? "push.sw.task" : "push.sw.dose"), later: t("push.sw.snoozed"),
             body: view.show_names ? now.map((r) => r.as_written).join(", ") : t("push.sw.open"), path: `/patient/reminders?now=${now.map((r) => r.id).join(",")}` };
  });
}

const KEY = "swasthyoid.alarm"; // whose alarms this phone rings
export function alarmOwner(): string | null {
  try {
    return phone() ? localStorage.getItem(KEY) : null;
  } catch {
    return null;
  }
}
export function startAlarms(owner: string) {
  localStorage.setItem(KEY, owner);
}
/** At sign-out, when somebody else signs in, and when the patient turns it off. */
export function stopAlarms() {
  if (alarmOwner() === null) return;
  localStorage.removeItem(KEY);
  phone()!.alarms("[]");
}

let turn = 0;
/** Gives the phone the times as the server has them now. Without internet it throws, and the phone keeps the ones it has. */
export async function syncAlarms(api: Client, owner: string, t: Say) {
  if (alarmOwner() === null) return;
  if (alarmOwner() !== owner) return stopAlarms();
  const mine = ++turn;
  const [list, view] = await Promise.all([api.request<Reminder[]>("GET", "/reminders"), api.request<PushView>("GET", "/push")]);
  if (mine === turn && alarmOwner() === owner) phone()!.alarms(JSON.stringify(alarmsOf(list, view, t))); // not an older answer, not after a sign-out
}
