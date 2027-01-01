import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { alarmsOf, PHONE_CHANGED, syncAlarms, type Alarm } from "../alarm";
import type { Client } from "../api/client";
import { MOCK_PATIENT_ID, mockTransport } from "../api/mock";
import type { PushView, Reminder } from "../api/types";
import { saveFile } from "../save";
import { axeViolations, renderApp } from "../test-utils";

// The Android app's alarm (android/): what the page hands to the phone, and when it takes it back.
const PAGE = "/patient/reminders/phone";
const KEY = "swasthyoid.alarm";
function app(state: NotificationPermission, says: NotificationPermission = "granted") {
  const given = { alarms: vi.fn(), trial: vi.fn(), settings: vi.fn(), save: vi.fn(), print: vi.fn(),
                  state: () => state, ask: vi.fn(() => { state = says; setTimeout(() => window.dispatchEvent(new Event(PHONE_CHANGED))); }) };
  window.SwasthyoPhone = given;
  return given;
}
const last = (given: ReturnType<typeof app>): Alarm[] => JSON.parse(given.alarms.mock.lastCall![0]);
const open = (path: string, transport = mockTransport()) => renderApp(path, { lang: "en", signedIn: true, transport });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const own = (id: string, at: string[], more: Partial<Reminder> = {}): Reminder =>
  ({ id, kind: "medicine", status: "active", as_written: `SYNTH-${id}`, times: at, push: true, source_event_id: null, stock: null, log: [], ...more });
const view: PushView = { public_key: null, enabled: false, show_names: false, quiet_from: null, quiet_to: null, devices: [] };
const say = (key: string) => key;

afterEach(() => { cleanup(); localStorage.clear(); delete window.SwasthyoPhone; });

describe("what rings", () => {
  it("is one alarm a time, only for reminders that run, and names nothing unless the patient chose that", () => {
    const list = [own("a", ["20:00", "08:00"]), own("b", ["08:00"], { kind: "task" }), own("c", ["09:00"], { status: "paused" }), own("d", ["10:00"], { push: false }),
                  own("e", [], { kind: "follow_up" })];
    const plain = alarmsOf(list, view, say);
    expect(plain.map((x) => [x.at, x.title, x.path])).toEqual([["08:00", "push.sw.task", "/patient/reminders?now=a,b"], ["20:00", "push.sw.dose", "/patient/reminders?now=a"]]);
    expect(JSON.stringify(plain)).not.toContain("SYNTH");
    expect(alarmsOf(list, { ...view, show_names: true }, say)[0].body).toBe("SYNTH-a, SYNTH-b");
    expect(alarmsOf(list, { ...view, quiet_from: "19:00", quiet_to: "07:00" }, say).map((x) => x.at)).toEqual(["08:00"]);
  });
});

describe("the alarm card", () => {
  it("asks the phone, hands over the times, follows a change, and ends", async () => {
    const given = app("default");
    const transport = mockTransport();
    const { container } = open(PAGE, transport);
    await screen.findByText(/rings like an alarm/);
    expect(given.alarms).not.toHaveBeenCalled();
    press("Turn on the alarm");
    expect(await screen.findByText(/^The alarm is on/)).toBeTruthy();
    await waitFor(() => expect(given.alarms).toHaveBeenCalled());
    expect(localStorage.getItem(KEY)).toBe(MOCK_PATIENT_ID);
    expect(await axeViolations(container)).toEqual([]);
    press("Ring it once to try");
    expect(JSON.parse(given.trial.mock.lastCall![0])).toMatchObject({ title: "Trial alarm", path: PAGE });
    cleanup();

    open("/patient/reminders", transport); // a new reminder is on the phone without leaving the page
    fireEvent.click(await screen.findByRole("button", { name: "Add a reminder yourself" }));
    fireEvent.click(screen.getByRole("radio", { name: "Something else" }));
    fireEvent.change(screen.getByLabelText("What should we remind you of"), { target: { value: "SYNTH-TASK" } });
    fireEvent.change(document.querySelector("#rem-own-time")!, { target: { value: "05:45" } });
    fireEvent.submit(document.querySelector("#rem-own-text")!.closest("form")!);
    await waitFor(() => expect(last(given).map((x) => x.at)).toContain("05:45"));
    expect(JSON.stringify(last(given))).not.toContain("SYNTH-TASK");
    cleanup();

    open(PAGE, transport);
    await screen.findByText(/^The alarm is on/);
    press("Turn off the alarm");
    expect(await screen.findByText("The alarm is not turned on for this phone.")).toBeTruthy();
    expect(last(given)).toEqual([]);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("says so when the phone refuses, and leads to its settings", async () => {
    const given = app("default", "denied");
    open(PAGE);
    fireEvent.click(await screen.findByRole("button", { name: "Turn on the alarm" }));
    expect(await screen.findByText(/the alarm cannot ring/)).toBeTruthy();
    press("Open the phone's settings");
    expect(given.settings).toHaveBeenCalled();
    expect(localStorage.getItem(KEY)).toBeNull();
  });
});

describe("whose alarms they are", () => {
  it("ends them when somebody else signs in", async () => {
    const given = app("granted");
    localStorage.setItem(KEY, "somebody-else");
    open("/patient");
    await waitFor(() => expect(last(given)).toEqual([]));
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  it("does not bring them back when the answer comes after the sign-out, and keeps them without internet", async () => {
    const given = app("granted");
    localStorage.setItem(KEY, "me");
    let answer = (_: unknown) => {};
    const slow = { request: (_: string, path: string) => (path === "/push" ? Promise.resolve(view) : new Promise((r) => { answer = r; })) } as unknown as Client;
    const going = syncAlarms(slow, "me", say);
    localStorage.removeItem(KEY);
    answer([own("a", ["08:00"])]);
    await going;
    localStorage.setItem(KEY, "me");
    await expect(syncAlarms({ request: () => Promise.reject(new Error("offline")) } as unknown as Client, "me", say)).rejects.toThrow();
    expect(given.alarms).not.toHaveBeenCalled();
  });
});

it("saves a file through the phone in the app", async () => {
  const given = app("granted");
  saveFile("a.txt", "text/plain", "কখ");
  await waitFor(() => expect(given.save).toHaveBeenCalled());
  const [name, type, base64] = given.save.mock.lastCall!;
  expect([name, type, new TextDecoder().decode(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)))]).toEqual(["a.txt", "text/plain", "কখ"]);
});
