import type { Client } from "./api/client";
import type { Lang } from "./i18n/i18n";
import { stopAlarms } from "./alarm";
import { kept } from "./offline";

// Reminders on the phone's own screen (Web Push; core/push.py on the server, public/sw.js shows them). Off until the patient turns it on
// for this device, and the browser is asked for its permission only then, never on opening a page. This browser belongs to one
// account at a time: KEY says whose it is, so that somebody else who signs in here ends it.

const KEY = "swasthyoid.push";
interface Mine { owner: string; endpoint: string; lang: Lang }

/** What this browser can do: "install" is an iPhone or iPad where the app must first be on the Home Screen (iOS 16.4 or later). */
export type PushState = "unsupported" | "install" | NotificationPermission;
export function pushState(): PushState {
  if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window) return Notification.permission;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const installed = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
  return apple && !installed ? "install" : "unsupported";
}

function mine(): Mine | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}
export const hasPush = () => mine() !== null;

const bytes = (key: string) => Uint8Array.from(atob(key.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
const same = (a: ArrayBuffer | null, b: Uint8Array) => !!a && new Uint8Array(a).join() === b.join();

async function tell(api: Client, sub: PushSubscription, owner: string, lang: Lang) {
  await api.request("POST", "/push/subscriptions", { body: { ...sub.toJSON(), lang } });
  localStorage.setItem(KEY, JSON.stringify({ owner, endpoint: sub.endpoint, lang } satisfies Mine));
}

/** Asks for the permission and turns this device on. Call only from the patient's own press on a button that said what it is for. */
export async function turnOnPush(api: Client, publicKey: string, owner: string, lang: Lang): Promise<NotificationPermission> {
  const answer = await Notification.requestPermission();
  if (answer !== "granted") return answer;
  await navigator.serviceWorker.register("/sw.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  let sub = await pushManager.getSubscription();
  if (sub && !same(sub.options.applicationServerKey, bytes(publicKey))) { // made for an older key of the server
    await sub.unsubscribe();
    sub = null;
  }
  await tell(api, sub ?? await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) }), owner, lang);
  return answer;
}

/** Ends it in this browser: the push service then refuses whatever is still sent. The worker goes too, unless the offline copy needs it. */
export async function dropPush() {
  stopAlarms();
  if (!mine()) return;
  localStorage.removeItem(KEY);
  if (!("serviceWorker" in navigator)) return;
  try {
    const worker = await navigator.serviceWorker.getRegistration("/");
    await (await worker?.pushManager?.getSubscription())?.unsubscribe();
    if (!kept()) await worker?.unregister();
  } catch {
    // the server has forgotten this device already, or does at the first 410
  }
}

/** When the patient's app opens: ends another account's, and tells the server of a subscription the browser changed by itself. */
export async function keepPush(api: Client, owner: string, lang: Lang) {
  const m = mine();
  if (!m) return;
  if (m.owner !== owner) return dropPush();
  const worker = await navigator.serviceWorker?.getRegistration("/");
  const sub = await worker?.pushManager?.getSubscription();
  if (!sub || (sub.endpoint === m.endpoint && lang === m.lang)) return;
  const { devices } = await api.request<{ devices: Array<{ current: boolean }> }>("GET", "/push");
  if (devices.some((d) => d.current)) await tell(api, sub, owner, lang);
  else await dropPush(); // taken off the list on another device
}
