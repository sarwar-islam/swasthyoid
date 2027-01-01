import { readFileSync } from "node:fs";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiRequest, Transport } from "../api/client";
import { MOCK_PATIENT_ID, mockTransport } from "../api/mock";
import { bn, en, type Key } from "../i18n/strings";
import { axeViolations, renderApp } from "../test-utils";
import { isQuiet } from "./patient/PhoneReminders";

// Reminders on the phone's own screen: the permission, whose browser it is, the switches, and what the service worker shows and sends.
const PAGE = "/patient/reminders/phone";
let permission: NotificationPermission, answer: NotificationPermission, sub: { endpoint: string; unsubscribe: () => Promise<boolean> } | null;
const asked = vi.fn();
const unregister = vi.fn(async () => true);
const made = (endpoint: string) => ({ endpoint, options: { applicationServerKey: null }, unsubscribe: async () => { sub = null; return true; },
                                      toJSON: () => ({ endpoint, keys: { p256dh: "SYNTH", auth: "SYNTH" } }) });
const registration = { unregister, pushManager: { getSubscription: async () => sub, subscribe: async () => (sub = made("https://fcm.googleapis.com/fcm/send/synthetic")) } };

function browser(state: NotificationPermission | null, says: NotificationPermission = "granted") {
  if (state === null) return;
  [permission, answer] = [state, says];
  vi.stubGlobal("PushManager", class {});
  vi.stubGlobal("Notification", { get permission() { return permission; }, requestPermission: async () => { asked(); return (permission = answer); } });
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register: async () => registration, ready: Promise.resolve(registration),
                                                                                    getRegistration: async () => registration } });
}
function spy() {
  const inner = mockTransport();
  const seen: ApiRequest[] = [];
  const transport: Transport = (r) => (seen.push(r), inner(r));
  return { seen, transport, sent: (method: string, path: string) => seen.filter((r) => r.method === method && r.path === path) };
}
const open = (path: string, transport: Transport) => renderApp(path, { lang: "en", signedIn: true, transport });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const setClock = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => { sub = null; asked.mockClear(); unregister.mockClear(); });
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "serviceWorker");
});

describe("turning a phone on", () => {
  it("explains first, asks only on the press, and then says so", async () => {
    browser("default");
    const { transport, sent } = spy();
    const { container } = open(PAGE, transport);
    expect(await screen.findByText(/The screen then says only that it is time for your medicine, not which one/)).toBeTruthy();
    expect(screen.getByText(/never rely on this alone/)).toBeTruthy();
    expect(asked).not.toHaveBeenCalled();
    press("Turn on for this device");
    expect(await screen.findByText("It is on for this device.")).toBeTruthy();
    expect(asked).toHaveBeenCalledTimes(1);
    expect(sent("POST", "/push/subscriptions")[0].body).toEqual({ endpoint: "https://fcm.googleapis.com/fcm/send/synthetic", keys: { p256dh: "SYNTH", auth: "SYNTH" }, lang: "en" });
    expect(sent("PUT", "/push/settings")[0].body).toMatchObject({ enabled: true, show_names: false });
    expect(await axeViolations(container)).toEqual([]);
    press("Send a test notification");
    expect(await screen.findByText(/^Sent\. It should come up/)).toBeTruthy();
    expect(await screen.findByText(/last sent/)).toBeTruthy();
    press("Turn off for this device");
    expect(await screen.findByRole("button", { name: "Turn on for this device" })).toBeTruthy();
    expect(sub).toBeNull();
  });

  it("a refusal, a blocked browser, an iPhone and an old browser each get their own next step, and the inbox stays", async () => {
    browser("default", "denied");
    const { transport, sent } = spy();
    const first = open(PAGE, transport);
    await screen.findByText(/When you turn it on/);
    press("Turn on for this device");
    expect(await screen.findByText(/Notifications from this app are blocked/)).toBeTruthy();
    expect(screen.getAllByRole("listitem").some((x) => /Press the lock/.test(x.textContent!))).toBe(true);
    expect(sent("POST", "/push/subscriptions")).toEqual([]);
    expect(screen.getByText(/a notice still appears in the inbox/)).toBeTruthy();
    first.unmount();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, "serviceWorker");
    const old = open(PAGE, mockTransport());
    expect(await screen.findByText(/This browser can't show notifications/)).toBeTruthy();
    old.unmount();
    const agent = vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)");
    renderApp(PAGE, { lang: "bn", signedIn: true });
    expect(await screen.findByText(/আগে অ্যাপটি হোম স্ক্রিনে রাখতে হয়/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "এই ফোনে চালু করুন" })).toBeNull();
    agent.mockRestore();
  });

  it("signing out ends it here, and another account on this browser never keeps the last one's", async () => {
    browser("granted");
    sub = made("https://fcm.googleapis.com/fcm/send/synthetic");
    localStorage.setItem("swasthyoid.push", JSON.stringify({ owner: MOCK_PATIENT_ID, endpoint: sub.endpoint, lang: "en" }));
    const first = open("/patient", mockTransport());
    await screen.findByRole("heading", { level: 1 });
    expect(sub).not.toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: "Sign out" })[0]);
    fireEvent.click(await screen.findByRole("button", { name: "Yes, sign out" }));
    await waitFor(() => expect(sub).toBeNull());
    expect(localStorage.getItem("swasthyoid.push")).toBeNull();
    await waitFor(() => expect(unregister).toHaveBeenCalled());
    first.unmount();

    sub = made("https://fcm.googleapis.com/fcm/send/synthetic");
    localStorage.setItem("swasthyoid.push", JSON.stringify({ owner: "somebody-else", endpoint: sub.endpoint, lang: "en" }));
    const { transport, sent } = spy();
    open("/patient", transport);
    await waitFor(() => expect(sub).toBeNull());
    expect(sent("POST", "/push/subscriptions")).toEqual([]);
  });

  it("a changed address is told to the server when the app opens, but not once this device was taken off the list", async () => {
    browser("granted");
    const { transport, sent } = spy();
    sub = made("https://fcm.googleapis.com/fcm/send/new");
    localStorage.setItem("swasthyoid.push", JSON.stringify({ owner: MOCK_PATIENT_ID, endpoint: "https://fcm.googleapis.com/fcm/send/old", lang: "en" }));
    await transport({ method: "POST", path: "/push/subscriptions", headers: {}, body: {} }); // refused: nobody is signed in
    const first = open("/patient", transport);
    await waitFor(() => expect(sub).toBeNull()); // the server has no such device: ended here too
    first.unmount();
    expect(sent("POST", "/push/subscriptions")).toHaveLength(1);
  });
});

describe("the switches", () => {
  it("quiet hours over a dose ask first, and names carry their warning", async () => {
    browser("granted");
    const { transport, sent } = spy();
    open(PAGE, transport);
    fireEvent.click(await screen.findByRole("button", { name: "Turn on for this device" }));
    await screen.findByText("It is on for this device.");
    expect(screen.getByText(/a name can tell what illness you have/)).toBeTruthy();
    setClock("From", "20:00");
    setClock("To", "20:00");
    expect(screen.getByText("The start and the end can't be the same time.")).toBeTruthy();
    setClock("To", "06:00");
    press("Save");
    const dialog = within(await screen.findByRole("alertdialog"));
    expect(dialog.getByText(/fall in the quiet hours: 21:00/)).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Yes, keep quiet" }));
    expect(await screen.findByText("Quiet hours saved.")).toBeTruthy();
    expect(await screen.findByText(/not sent to your phone: 21:00/)).toBeTruthy();
    expect(sent("PUT", "/push/settings").at(-1)!.body).toMatchObject({ quiet_from: "20:00", quiet_to: "06:00", accept_muted: true });
    const night = { quiet_from: "22:00", quiet_to: "06:00" };
    expect(["21:59", "22:00", "00:10", "05:59", "06:00"].map((x) => isQuiet(x, night))).toEqual([false, true, true, true, false]);
    fireEvent.click(screen.getByRole("switch", { name: /SYNTH-DRUG-001/ }));
    await waitFor(() => expect(sent("PATCH", "/reminders/r-active")[0].body).toEqual({ push: false }));
  });

  it("the notification opens that medicine with the same choices, through the sign-in", async () => {
    const { transport, sent } = spy();
    open("/patient/reminders?now=r-active", transport);
    const now = within(await screen.findByRole("region", { name: "Reminders for now" }));
    expect(now.getByText(/SYNTH-DRUG-001/)).toBeTruthy();
    fireEvent.click(now.getByRole("button", { name: "Taken" }));
    await waitFor(() => expect(screen.queryByRole("region", { name: "Reminders for now" })).toBeNull());
    expect(sent("POST", "/reminders/r-active/log")).toHaveLength(1);
    cleanup();
    open("/patient/reminders?now=r-gone", mockTransport());
    expect(await screen.findByText("This reminder is not running now.")).toBeTruthy();
  });
});

// ---- public/sw.js, run with a made-up worker around it
function worker(reply: () => Promise<Partial<Response>> = async () => ({ ok: true })) {
  const on: Record<string, (event: unknown) => void> = {};
  const shown: Array<[string, NotificationOptions & { actions: Array<{ action: string; title: string }>; data: { url: string } }]> = [];
  const fetched: Array<[string, RequestInit]> = [];
  const opened: string[] = [];
  const self = { location: { origin: "https://app.example" }, addEventListener: (name: string, f: (event: unknown) => void) => { on[name] = f; }, skipWaiting() {},
    registration: { showNotification: async (...a: (typeof shown)[number]) => { shown.push(a); }, pushManager: { subscribe: async () => "fresh" } },
    clients: { matchAll: async () => [], openWindow: async (url: string) => { opened.push(url); }, claim() {} } };
  new Function("self", "caches", "fetch", readFileSync("public/sw.js", "utf-8"))(self, {}, (url: string, init: RequestInit) => { fetched.push([url, init]); return reply(); });
  const fire = async (name: string, event: object) => { let done: Promise<unknown> | undefined; on[name]({ ...event, waitUntil: (p: Promise<unknown>) => { done = p; } }); await done; };
  return { fire, shown, fetched, opened, push: (d: object | string) => fire("push", { data: { json: () => (typeof d === "string" ? JSON.parse(d) : d) } }) };
}

describe("the service worker", () => {
  it("shows no medicine unless its name was sent, and says the words of the dictionary", async () => {
    const w = worker();
    await w.push({ k: "dose", l: "bn", c: 1, a: "token", g: "tag-1", r: ["r-1"] });
    await w.push({ k: "dose", l: "en", c: 2, a: "token", g: "tag-2", r: ["r-1", "r-2"], n: ["SYNTH-DRUG-001"] });
    await w.push({ k: "test", l: "en" });
    await w.push("not json");
    await w.push({ k: "vaccine", l: "bn", g: "tag-3" });
    await w.push({ k: "dose", l: "bn", c: 1, a: "token", g: "tag-4", r: ["r-1"], f: 1 }); // for someone this person looks after
    await w.push({ k: "vaccine", l: "en", g: "tag-5", f: 1 });
    await w.push({ k: "dose", l: "en", c: 1, a: "token", g: "tag-6", r: ["r-1"], o: 1 }); // something to do, in the patient's own words
    await w.push({ k: "dose", l: "bn", c: 1, a: "token", g: "tag-7", r: ["r-1"], o: 1, f: 1 });
    const said = (lang: "bn" | "en", key: string) => ({ bn, en })[lang][`push.sw.${key}` as Key];
    const [one, two, test, broken, vaccine, ...rest] = w.shown;
    const [family, tasks] = [rest.slice(0, 2), rest.slice(2)];
    expect(tasks.map((x) => x[0])).toEqual([said("en", "task"), said("bn", "familyTask")]);
    expect(tasks[0][1].actions.map((a) => a.title)).toEqual([said("en", "done"), said("en", "snoozed")]);
    expect(family.map((x) => [x[0], x[1].data!.url])).toEqual([[said("bn", "familyDose"), "/patient/family"], [said("en", "familyVaccine"), "/patient/family"]]);
    expect([vaccine[0], vaccine[1].data]).toEqual([said("bn", "vaccine"), { url: "/patient/vaccinations" }]);
    expect(one[0]).toBe(said("bn", "dose"));
    expect(one[1]).toMatchObject({ body: said("bn", "open"), tag: "tag-1", data: { url: "/patient/reminders?now=r-1" } });
    expect(one[1].actions).toEqual([{ action: "taken", title: said("bn", "taken") }, { action: "snoozed", title: said("bn", "snoozed") }]);
    expect(two[1].body).toBe(`SYNTH-DRUG-001 …\n${said("en", "open")}`);
    expect(two[1].actions.map((a) => a.action)).toEqual(["snoozed"]); // not "taken" for two medicines at once
    expect([test[0], test[1].body]).toEqual([said("en", "test"), said("en", "testBody")]);
    expect(broken[0]).toBe(said("bn", "dose"));
  });

  it("sends a press once, opens the app on a tap, and never hides a failure", async () => {
    const click = (action: string) => ({ action, notification: { close() {}, data: { url: "/patient/reminders?now=r-1", token: "token", l: "en" } } });
    const w = worker();
    await w.fire("notificationclick", click("taken"));
    expect(w.fetched[0][0]).toBe("/api/v1/push/answer");
    expect(JSON.parse(w.fetched[0][1].body as string)).toEqual({ token: "token", action: "taken" });
    expect(w.shown).toEqual([]);
    await w.fire("notificationclick", click(""));
    expect(w.opened).toEqual(["/patient/reminders?now=r-1"]);
    for (const reply of [async () => ({ ok: false }), async () => { throw new TypeError("offline"); }]) {
      const bad = worker(reply);
      await bad.fire("notificationclick", click("snoozed"));
      expect(bad.shown[0][0]).toBe(en["push.sw.failed"]);
    }
  });

  it("tells the server of a changed subscription with the whole old one", async () => {
    const w = worker();
    const old = { endpoint: "https://fcm.googleapis.com/old", options: { applicationServerKey: "key" } };
    await w.fire("pushsubscriptionchange", { oldSubscription: old });
    expect(JSON.parse(w.fetched[0][1].body as string)).toMatchObject({ old: { endpoint: old.endpoint }, new: "fresh" });
    await w.fire("pushsubscriptionchange", { oldSubscription: null });
    expect(w.fetched).toHaveLength(1);
  });
});
