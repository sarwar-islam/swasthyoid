import { useSyncExternalStore } from "react";
import type { Appointment, Reminder, TimelineEvent } from "./api/types";
import { hasPush } from "./push";

// The patient's own copy for when there is no internet (owner decision 2026-12-26): off until the patient turns it on with a PIN, on
// this device only, to read and never to write. The one place where health data is kept in browser storage, and only encrypted.
//
// The copy must be renewed while the patient is signed in, without asking for the PIN each time. So turning it on makes a key pair:
// the public key encrypts each new copy, the private key is itself encrypted with a key made from the PIN, and only the PIN opens it.
// shortcut: whoever takes the browser's files off the phone can try every 6-digit PIN on a computer; the copy is for a phone with its own
// screen lock. A longer PIN or a phrase is allowed; the device's own key store (WebAuthn PRF) when more phones support it.

export interface Copy {
  name: string;
  events: TimelineEvent[];
  reminders: Reminder[];
  appointments: Appointment[];
}
interface Kept {
  owner: string; // the patient's account id: another account on this device deletes the copy
  at: string;
  tries: number;
  salt: string;
  publicKey: string;
  privateKey: string; // encrypted with the PIN's key
  privateIv: string;
  key: string; // this copy's own key, encrypted with the public key
  iv: string;
  data: string;
}

const KEY = "swasthyoid.offline";
const OFFLINE_CHANGED = "swasthyoid-offline"; // window event: turned on, renewed or deleted
export const OFFLINE_PATH = "/patient/offline";
export const MAX_TRIES = 10;
export const MIN_PIN = 6;
const ITERATIONS = 600_000; // PBKDF2 with SHA-256, OWASP's figure
const RSA = { name: "RSA-OAEP", hash: "SHA-256" };

const random = (length: number) => crypto.getRandomValues(new Uint8Array(length));
const toText = (bytes: ArrayBuffer | Uint8Array) => btoa(Array.from(new Uint8Array(bytes), (b) => String.fromCharCode(b)).join(""));
const toBytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export const canKeepOffline = () => Boolean(globalThis.crypto?.subtle) && "serviceWorker" in navigator;
/** A PIN that is one repeated or a row of following digits is the first one anybody tries. */
export const weakPin = (pin: string) => pin.length < MIN_PIN || new Set(pin).size < 3 || "01234567890".includes(pin) || "09876543210".includes(pin);

export function kept(): Kept | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}
const changes = (changed: () => void) => { window.addEventListener(OFFLINE_CHANGED, changed); return () => window.removeEventListener(OFFLINE_CHANGED, changed); };
/** When the copy on this device was last renewed; null when there is none. */
export const useKeptAt = () => useSyncExternalStore(changes, () => kept()?.at ?? null, () => null);
/** Throws when the browser's storage is full or blocked. */
function keep(value: Kept) {
  localStorage.setItem(KEY, JSON.stringify(value));
  window.dispatchEvent(new Event(OFFLINE_CHANGED));
}

async function pinKey(pin: string, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations: ITERATIONS }, base, { name: "AES-GCM", length: 256 }, false, ["wrapKey", "unwrapKey"]);
}
async function sealed(copy: Copy, publicKey: CryptoKey) {
  const [key, iv] = [await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, ["encrypt"]), random(12)];
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(copy)));
  return { at: new Date().toISOString(), iv: toText(iv), data: toText(data), key: toText(await crypto.subtle.wrapKey("raw", key, publicKey, RSA)) };
}

export async function turnOn(pin: string, owner: string, copy: Copy) {
  const pair = await crypto.subtle.generateKey({ ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ["wrapKey", "unwrapKey"]);
  const [salt, privateIv] = [random(16), random(12)];
  keep({ owner, tries: 0, salt: toText(salt), privateIv: toText(privateIv),
         privateKey: toText(await crypto.subtle.wrapKey("pkcs8", pair.privateKey, await pinKey(pin, salt), { name: "AES-GCM", iv: privateIv })),
         publicKey: toText(await crypto.subtle.exportKey("spki", pair.publicKey)), ...await sealed(copy, pair.publicKey) });
  keepPages();
}

/** A new copy in place of the old one. Nothing is written when it was turned off, or on for someone else, in the meantime. */
export async function renew(owner: string, copy: Copy) {
  const before = kept();
  if (before?.owner !== owner) return;
  const fresh = await sealed(copy, await crypto.subtle.importKey("spki", toBytes(before.publicKey), RSA, false, ["wrapKey"]));
  const now = kept();
  if (now?.publicKey === before.publicKey) keep({ ...now, ...fresh });
  keepPages();
}

/** The copy, or how many tries are left after a wrong PIN; after the last one the copy is deleted (0). */
export async function openCopy(pin: string): Promise<Copy | number> {
  const k = kept();
  if (!k) return 0;
  let privateKey: CryptoKey;
  try {
    privateKey = await crypto.subtle.unwrapKey("pkcs8", toBytes(k.privateKey), await pinKey(pin, toBytes(k.salt)),
      { name: "AES-GCM", iv: toBytes(k.privateIv) }, RSA, false, ["unwrapKey"]);
  } catch {
    const tries = (kept()?.tries ?? k.tries) + 1;
    if (tries >= MAX_TRIES) forget();
    else keep({ ...k, tries });
    return Math.max(MAX_TRIES - tries, 0);
  }
  const key = await crypto.subtle.unwrapKey("raw", toBytes(k.key), privateKey, RSA, "AES-GCM", false, ["decrypt"]);
  const copy = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: toBytes(k.iv) }, key, toBytes(k.data)))) as Copy;
  if (k.tries) keep({ ...k, tries: 0 });
  return copy;
}

/** Deletes the copy and the saved pages. The worker stays when it still shows reminders (push.ts). */
export function forget() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    return; // storage is blocked, so nothing was kept
  }
  window.dispatchEvent(new Event(OFFLINE_CHANGED));
  if ("serviceWorker" in navigator && !hasPush()) navigator.serviceWorker.getRegistration("/").then((r) => r?.unregister()).catch(() => {});
  if ("caches" in window) caches.keys().then((names) => names.filter((n) => n.startsWith("swasthyoid-")).forEach((n) => caches.delete(n))).catch(() => {});
}

/** Has the service worker (public/sw.js) keep the app's own files, so the page opens with no internet. Never data. */
function keepPages() {
  navigator.serviceWorker.register("/sw.js").then((r) => (r.active ?? r.waiting ?? r.installing)?.postMessage("keep")).catch(() => {});
}
