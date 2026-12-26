import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiRequest, Transport } from "../api/client";
import { MOCK_CODE, MOCK_HEALTH_ID, mockTransport } from "../api/mock";
import type { Reminder } from "../api/types";
import { axeViolations, DOCTOR_TOKEN, renderApp } from "../test-utils";
import { tally } from "./patient/MedicineLog";

// The symptom diary, what the patient knows about their own health, the medicine record and count, and what a doctor sees of them.
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});
function spy() {
  const inner = mockTransport();
  const seen: ApiRequest[] = [];
  const transport: Transport = (r) => (seen.push(r), inner(r));
  return { seen, transport, posted: (path: string) => seen.filter((r) => r.method === "POST" && r.path.startsWith(path)) };
}
const type = (label: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const patient = (path: string, transport: Transport) => renderApp(path, { lang: "en", signedIn: true, transport });

/** A doctor asks for the patient's timeline with a code and lands on the summary. */
async function asDoctor(transport: Transport) {
  renderApp("/doctor", { lang: "en", token: DOCTOR_TOKEN, transport });
  await screen.findByText("Request patient consent");
  type("Patient's Health ID", MOCK_HEALTH_ID);
  fireEvent.click(screen.getByLabelText("Code in the patient's app, read out to you"));
  const send = screen.getByRole("button", { name: "Send consent request" }) as HTMLButtonElement;
  await waitFor(() => expect(send.disabled).toBe(false));
  fireEvent.click(send);
  fireEvent.change(await screen.findByLabelText("Code from the patient"), { target: { value: MOCK_CODE } });
  click("Confirm with the code");
  await screen.findByText(/Medications recorded/);
}
async function tell(transport: Transport, kind: string, what: string) {
  patient("/patient/own-history", transport);
  await screen.findByText(/Nothing is written down yet|Told on/);
  fireEvent.click(screen.getByRole("radio", { name: kind }));
  type("What it is", what);
  click("Save");
  await screen.findByText("Saved.");
  cleanup();
}

describe("the symptom diary", () => {
  it("keeps the patient's words and number, is corrected with a reason, and says that nobody watches it", async () => {
    const { transport, posted } = spy();
    const { container } = patient("/patient/symptoms", transport);
    expect(await screen.findByText(/Nobody reads this diary as you write it/)).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Call 999" })[0].getAttribute("href")).toBe("tel:999");
    click("Save");
    expect(screen.getByRole("alert").textContent).toBe("Write what is wrong.");
    expect(posted("/symptoms")).toHaveLength(0);
    type("What is wrong", "SYNTH headache");
    fireEvent.click(screen.getByRole("radio", { name: "6" }));
    click("Save");
    expect(await screen.findByText("Written in the diary.")).toBeTruthy();
    const today = new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);
    expect(posted("/symptoms")[0].body).toEqual({ symptom_text: "SYNTH headache", severity: 6, date: today, date_precision: "day" });
    expect(await axeViolations(container)).toEqual([]);

    fireEvent.click(await screen.findByRole("button", { name: "Correct: SYNTH headache" }));
    expect((screen.getByRole("radio", { name: "6" }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "Leave out" }));
    click("Save");
    expect(screen.getByRole("alert").textContent).toMatch(/reason/i);
    type("Reason for the correction", "SYNTH typo");
    click("Save");
    await waitFor(() => expect(posted("/symptoms/")).toHaveLength(1));
    expect(posted("/symptoms/")[0].body).toMatchObject({ severity: null, reason: "SYNTH typo" });
    await waitFor(() => expect(screen.queryByText("6/10")).toBeNull());
    expect(within(screen.getByRole("region", { name: "Earlier entries" })).getAllByRole("listitem")).toHaveLength(1);
  });
});

describe("what the patient knows about their own health", () => {
  it("needs a kind, and shows an allergy as told, never as checked, wherever allergies are shown", async () => {
    const { transport, posted } = spy();
    const { container } = patient("/patient/own-history", transport);
    expect(await screen.findByText(/is not used in the app's safety check/)).toBeTruthy();
    type("What it is", "SYNTH-ALLERGEN-77");
    click("Save");
    expect(screen.getByRole("alert").textContent).toBe("Choose what kind of information it is.");
    expect(await axeViolations(container)).toEqual([]);
    fireEvent.click(screen.getByRole("radio", { name: "Allergy" }));
    click("Save");
    expect(await screen.findByText("Saved.")).toBeTruthy();
    expect(posted("/own-history")[0].body).toEqual({ history_kind: "allergy", history_text: "SYNTH-ALLERGEN-77", since_text: null });
    cleanup();

    patient("/patient", transport);
    expect((await within(await screen.findByRole("region", { name: "Emergency information" })).findByText("SYNTH-ALLERGEN-77")).closest("p")!.textContent).toContain("Told by you (not verified)");
    cleanup();
    patient("/patient/summary", transport);
    const row = within(await screen.findByRole("region", { name: "Allergies" })).getByText("SYNTH-ALLERGEN-77").closest("li")!;
    expect(row.textContent).toContain("Patient-reported · not verified");
    cleanup();
    patient("/patient/timeline", transport);
    const card = (await screen.findByText("SYNTH-ALLERGEN-77")).closest("article")!;
    expect(card.textContent).toContain("Allergy");
    expect(card.textContent).not.toContain("history_kind");
  });

  it("the doctor sees a told allergy beside the verified ones, marked, and what each told entry is", async () => {
    const { transport } = spy();
    await tell(transport, "Allergy", "SYNTH-ALLERGEN-77");
    await tell(transport, "Operation", "SYNTH operation");
    await asDoctor(transport);
    const allergies = screen.getByRole("region", { name: /Allergies/ });
    expect(allergies.textContent).toMatch(/Told by the patient\. Not verified, and not used in the automatic medicine check:SYNTH-ALLERGEN-77/);
    expect(screen.getByRole("region", { name: /Reported by patient/ }).textContent).toContain("Operation: SYNTH operation");
  });
});

describe("what is new since the doctor last looked", () => {
  it("is shown from the second consent on, and is not made up on the first", async () => {
    const { transport } = spy();
    await asDoctor(transport);
    expect(screen.queryByText(/New since you last looked/)).toBeNull();
    cleanup();
    await tell(transport, "Operation", "SYNTH operation");
    // the patient ends the first consent; the doctor asks again
    const consents = (await transport({ method: "GET", path: "/consents", headers: { Authorization: "Bearer mock" } })).body as Array<{ id: string; status: string }>;
    if (Array.isArray(consents)) for (const c of consents.filter((x) => x.status === "active")) await transport({ method: "POST", path: `/consents/${c.id}/revoke`, headers: {} });
    await asDoctor(transport);
    const fresh = await screen.findByRole("region", { name: /New since you last looked/ });
    expect(within(fresh).getAllByRole("listitem")).toHaveLength(1);
    expect(fresh.textContent).toContain("Operation: SYNTH operation");
    expect(fresh.textContent).toContain("Patient-reported · not verified");
  });
});

describe("the medicine record and count", () => {
  const at = (day: string, hour = "03") => `${day}T${hour}:00:00Z`;

  it("counts what was tapped, by the day in Bangladesh, and calls a day without a tap only empty", () => {
    const now = new Date("2026-12-26T06:00:00Z");
    const log: Reminder["log"] = [{ action: "taken", at: at("2026-12-26") }, { action: "skipped", at: at("2026-12-24") }, { action: "taken", at: at("2026-12-22", "19") },
      { action: "snoozed", at: at("2026-12-22") }];
    const got = tally(log, now);
    expect([got.days.length, got.days[0].date, got.days.at(-1)!.date]).toEqual([30, "2026-11-27", "2026-12-26"]);
    expect([got.taken, got.skipped]).toEqual([2, 1]);
    expect(got.days.find((d) => d.taken && d.date !== "2026-12-26")!.date).toBe("2026-12-23"); // 01:00 the next morning in Dhaka
    expect(got.blank).toBe(2); // the 22nd, when it was only put off, and the 25th; nothing before the first tap
    expect(tally([{ action: "taken", at: at("2026-10-01") }], now)).toMatchObject({ taken: 0, blank: 30 });
  });

  it("the page shows the counts and can be printed", async () => {
    const { transport } = spy();
    const { container } = patient("/patient/medicine-log", transport);
    const card = await screen.findByRole("region", { name: /SYNTH-DRUG-001/ });
    expect(card.textContent).toMatch(/Taken: 1 times · Skipped: 0 times/);
    expect(card.textContent).toMatch(/whether you took it is not known/);
    expect(screen.getByRole("button", { name: "Print or save as PDF for a doctor" })).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("the patient's own count goes down with each dose and leaves one notice that does not name the medicine", async () => {
    const { seen, transport } = spy();
    const { container } = patient("/patient/reminders", transport);
    fireEvent.click(await screen.findByRole("button", { name: "Count how many are left" }));
    for (const label of ["How many you have now", "How many you take each time", "Tell me when this many are left"]) {
      expect((screen.getByLabelText(label) as HTMLInputElement).value).toBe(""); // nothing is suggested from the prescription
    }
    type("How many you have now", "৭");
    type("How many you take each time", "0");
    type("Tell me when this many are left", "5");
    click("Save");
    expect(screen.getByRole("alert").textContent).toMatch(/all three boxes/);
    expect(seen.some((r) => r.method === "PATCH")).toBe(false);
    type("How many you take each time", "1");
    click("Save");
    expect(await screen.findByText("By your count, 7 left.")).toBeTruthy();
    expect(seen.find((r) => r.method === "PATCH")!.body).toEqual({ stock: { left: 7, each: 1, warn_at: 5 } });
    click("Taken");
    expect(await screen.findByText("By your count, 6 left.")).toBeTruthy();
    click("Taken");
    expect(await screen.findByText(/5 left\. Running low/)).toBeTruthy();
    click("Taken");
    expect(await screen.findByText(/4 left\. Running low/)).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
    cleanup();
    patient("/patient/inbox", transport);
    const notes = await screen.findAllByText(/A medicine you count is running low/);
    expect(notes).toHaveLength(1);
    expect(notes[0].textContent).not.toContain("SYNTH");
  });
});

describe("other help and the FHIR file", () => {
  it("999 stays first; the health line and the map say nothing of the record", async () => {
    const { container } = renderApp("/patient/emergency", { lang: "bn", signedIn: true });
    const calls = (await screen.findAllByRole("link")).map((a) => a.getAttribute("href")).filter((h) => h?.startsWith("tel:"));
    expect(calls.at(-1)).toBe("tel:16263");
    expect(calls.indexOf("tel:999")).toBe(0);
    const map = screen.getByRole("link", { name: "কাছের হাসপাতাল খুঁজুন" });
    expect([map.getAttribute("href"), map.getAttribute("rel")]).toEqual(["https://www.google.com/maps/search/?api=1&query=hospital", "noopener noreferrer"]);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("the patient saves the FHIR file from More", async () => {
    const saved: Blob[] = [];
    const names: string[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => (saved.push(b), "blob:synthetic"));
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { names.push(this.download); });
    renderApp("/patient/more", { lang: "en", signedIn: true });
    fireEvent.click(await screen.findByRole("button", { name: "Download a FHIR file" }));
    expect(await screen.findByText("File downloaded.")).toBeTruthy();
    expect(names).toEqual(["swasthyoid-fhir.json"]);
    expect(JSON.parse(await saved[0].text())).toMatchObject({ resourceType: "Bundle", type: "collection" });
  });
});
