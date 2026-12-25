import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Transport } from "../api/client";
import { mockTransport } from "../api/mock";
import { dailyFile, followUpFile } from "../components/AddToCalendar";
import { axeViolations, renderApp } from "../test-utils";

let saved: Blob[] = [];
let clicked: string[] = [];
beforeEach(() => {
  saved = [];
  clicked = [];
  URL.createObjectURL = vi.fn((b: Blob) => (saved.push(b), "blob:synthetic"));
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { clicked.push(this.download); });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});
const DATE = `${new Date().getUTCFullYear() + 1}-02-05`;

describe("follow-up date in the phone's calendar", () => {
  it("is a valid all-day entry, and every line fits the 75 bytes the format allows", () => {
    for (const title of ["ফলো-আপের দিন (SwasthyoID)", "Follow-up day (SwasthyoID)"]) {
      const lines = followUpFile("2027-02-05", title, new Date("2026-12-23T10:11:12.345Z")).split("\r\n");
      expect(lines).toContain("DTSTART;VALUE=DATE:20270205");
      expect(lines).toContain("DTSTAMP:20261223T101112Z");
      expect(lines.filter((l) => /^(BEGIN|END):/.test(l))).toEqual(["BEGIN:VCALENDAR", "BEGIN:VEVENT", "BEGIN:VALARM", "END:VALARM", "END:VEVENT", "END:VCALENDAR"]);
      for (const l of lines) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    }
  });

  it("from the summary it holds the date and nothing about the patient's health", async () => {
    const inner = mockTransport();
    const transport: Transport = async (r) => (r.path.endsWith("/timeline") ? { status: 200, body: [
      { event_id: "f-1", event_type: "follow_up", date: DATE, date_precision: "day", verification_status: "document_verified", checked_by: "patient",
        source_document_id: null, recorded_at: "2026-11-01T00:00:00Z", version: 1, supersedes: null, payload: { follow_up_date: DATE } }] } : inner(r));
    const { container } = renderApp("/patient/summary", { lang: "bn", signedIn: true, transport });
    fireEvent.click(await screen.findByRole("button", { name: /ফোনের ক্যালেন্ডারে যোগ করুন/ }));
    expect(clicked).toEqual([`follow-up-${DATE}.ics`]);
    expect(saved[0].type).toBe("text/calendar");
    const text = await saved[0].text();
    expect(text).toContain(DATE.replaceAll("-", ""));
    for (const secret of ["SYNTH", "SID-", "সিনথেটিক", "f-1"]) expect(text).not.toContain(secret);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("a medicine gets the times the patient picks, and its calendar file never names it", async () => {
    const { container } = renderApp("/patient/reminders", { lang: "en", signedIn: true });
    const input = await screen.findByLabelText(/What time should we remind you/); // only the active medicine asks; nothing is filled in
    expect((input as HTMLInputElement).value).toBe("");
    fireEvent.change(input, { target: { value: "07:30" } });
    fireEvent.click(screen.getByRole("button", { name: "Add time" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove 21:00" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Remove 21:00" })).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "Add to my phone's calendar" }));
    const text = await saved[0].text();
    expect(text).toMatch(/DTSTART:\d{8}T073000\r\n/);
    expect(text).not.toContain("T210000");
    expect(text).not.toContain("SYNTH");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("the daily file repeats each time with an alert, in lines the format allows", () => {
    const lines = dailyFile(`r-${"a".repeat(32)}`, ["08:00", "20:00"], "SwasthyoID রিমাইন্ডার", new Date(2026, 11, 5, 9)).split("\r\n");
    expect(lines.filter((l) => l.startsWith("DTSTART"))).toEqual(["DTSTART:20261205T080000", "DTSTART:20261205T200000"]);
    expect(lines.filter((l) => l === "RRULE:FREQ=DAILY" || l === "TRIGGER:PT0M")).toHaveLength(4);
    for (const l of lines) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
  });
});
