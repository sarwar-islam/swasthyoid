import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Transport } from "../api/client";
import { mockTransport } from "../api/mock";
import type { DocumentView, TimelineEvent } from "../api/types";
import { axeViolations, renderApp } from "../test-utils";
import { issuesOf } from "./patient/RecordCheck";
import { trendsOf } from "./patient/Trends";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

let n = 0;
const ev = (event_type: TimelineEvent["event_type"], date: string, payload: Record<string, string>, extra: Partial<TimelineEvent> = {}): TimelineEvent =>
  ({ event_id: `t-${++n}`, event_type, date, date_precision: "day", verification_status: event_type === "vital_reading" ? "patient_reported" : "document_verified",
     checked_by: event_type === "vital_reading" ? null : "patient", source_document_id: null, recorded_at: `${date}T10:00:00Z`, version: 1, supersedes: null, payload, ...extra });
const bp = (date: string, value: string, extra: Partial<TimelineEvent> = {}, more: Record<string, string> = {}) =>
  ev("vital_reading", date, { vital_type: "bp", value, unit: "mmHg", context: "home", ...more }, extra);
const lab = (date: string, result: string, unit?: string, extra: Partial<TimelineEvent> = {}) =>
  ev("lab_result", date, { test_name: "SYNTH-TEST-Z", result, ...(unit ? { unit } : {}) }, extra);
const doc = (id: string, status: DocumentView["status"], sha256: string): DocumentView =>
  ({ id, patient_id: "p", doc_type: "lab_report", status, uploaded_by: "p", created_at: "2026-11-01T00:00:00Z",
     images: [{ n: 1, content_type: "image/png", size_bytes: 1, sha256, quality_warnings: [] }] });
const withRecord = (events: TimelineEvent[], documents: DocumentView[] = []): Transport => {
  const inner = mockTransport();
  return async (r) => (r.path.endsWith("/timeline") ? { status: 200, body: events } : r.path.endsWith("/documents") ? { status: 200, body: documents } : inner(r));
};

describe("trends", () => {
  it("never puts different units or contexts on one line, and uses a correction in place of the original", () => {
    const wrong = bp("2026-10-01", "150/95");
    const trends = trendsOf([bp("2026-11-01", "130/85"), wrong, bp("2026-10-01", "120/80", { supersedes: wrong.event_id }), bp("2026-11-02", "125/82", {}, { context: "resting" }),
      lab("2026-10-01", "5.4", "mg/dL"), lab("2026-11-01", "0.3", "mmol/L"), lab("2026-11-02", "৫.৯", "mg/dL"),
      lab("2026-11-03", "9", "mg/dL", { verification_status: "patient_reported" })]);
    expect(trends.map((g) => [g.unit, g.context, g.points.map((p) => p.values)])).toEqual([
      ["mmHg", "home", [[120, 80], [130, 85]]], ["mmHg", "resting", [[125, 82]]],
      ["mg/dL", "", [[5.4], [5.9]]], ["mmol/L", "", [[0.3]]]]);
  });

  it("a result that is not a number stays in the table and is said to be off the graph", async () => {
    const { container } = renderApp("/patient/trends", { lang: "en", signedIn: true,
      transport: withRecord([lab("2026-10-01", "5.4", "mg/dL"), lab("2026-10-05", "Trace", "mg/dL"), lab("2026-11-01", "5.9", "mg/dL")]) });
    expect(await screen.findByRole("img", { name: /SYNTH-TEST-Z \(mg\/dL\): graph of 2 values/ })).toBeTruthy();
    expect(screen.getByText(/1 results aren't written as numbers/)).toBeTruthy();
    expect(within(screen.getByRole("table", { hidden: true })).getByText("Trace mg/dL")).toBeTruthy();
    expect(screen.getByText("A graph needs at least two values of the same kind.")).toBeTruthy(); // no home readings
    expect(await axeViolations(container)).toEqual([]);
  });

  it("identical values and times still draw a finite graph", async () => {
    const same = { measured_at: "2026-10-01T00:00:00Z" };
    const { container } = renderApp("/patient/trends", { lang: "bn", signedIn: true,
      transport: withRecord([bp("2026-10-01", "120/80", {}, same), bp("2026-10-01", "120/80", {}, same)]) });
    await screen.findByRole("img", { name: /রক্তচাপ/ });
    expect(container.querySelector("svg.trend, .trend svg")!.outerHTML).not.toMatch(/NaN|Infinity/);
  });
});

describe("record check", () => {
  it("finds blanks, repeats and differences, once each", () => {
    const med = { name_as_written: "SYNTH-DRUG-009" };
    const issues = issuesOf(
      [ev("medication", "2026-10-01", med), ev("medication", "2026-10-01", med), ev("medication", "2026-10-02", { ...med, dose_instruction: "SYNTH" }),
       lab("2026-10-01", "5.4", "mg/dL"), lab("2026-10-01", "6.4", "mg/dL"), lab("2026-10-02", "5.4", "mg/dL"), lab("2026-10-03", "7"), lab("2026-10-04", "Negative"),
       bp("2026-10-01", "120/80"), bp("2026-10-01", "120/80")],
      [doc("a", "verified", "x"), doc("b", "needs_review", "x"), doc("c", "rejected", "x"), doc("d", "extraction_failed", "y")]);
    expect(issues.map((i) => i.kind)).toEqual(["review", "failed", "sameFile", "sameEntry", "differ", "noUnit", "noDose", "noDose"]);
    expect(issues[2].docs.map((d) => d.id)).toEqual(["a", "b"]);
  });

  for (const [lang, title, clean] of [["bn", "রেকর্ড যাচাই", /আসল নথির সঙ্গে মিলিয়ে নিন/], ["en", "Check my record", /Still compare important information/]] as const) {
    it(`links to what needs a look; a clean result is never called correct (${lang})`, async () => {
      const { container } = renderApp("/patient/check", { lang, signedIn: true });
      expect(await screen.findByRole("heading", { level: 1, name: title })).toBeTruthy();
      await waitFor(() => expect(container.querySelector('a[href="/patient/documents/d-review"]')).toBeTruthy());
      expect(await axeViolations(container)).toEqual([]);
      cleanup();
      renderApp("/patient/check", { lang, signedIn: true, transport: withRecord([lab("2026-10-01", "5.4", "mg/dL")]) });
      expect(await screen.findByText(clean)).toBeTruthy();
    });
  }

  it("a failed load is an error, never a clean result", async () => {
    const inner = mockTransport();
    renderApp("/patient/check", { lang: "en", signedIn: true,
      transport: async (r) => (r.path.endsWith("/documents") ? { status: 500, body: { code: "internal", message: "x", details: {} } } : inner(r)) });
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText(/These checks found nothing/)).toBeNull();
  });
});

describe("summary on paper", () => {
  it("names the patient, lists allergies and prints", async () => {
    const print = vi.spyOn(window, "print").mockImplementation(() => {});
    const { container } = renderApp("/patient/summary", { lang: "en", signedIn: true });
    expect(await screen.findByText("SYNTH-ALLERGEN-01")).toBeTruthy();
    await waitFor(() => expect(container.querySelector(".print-only")?.textContent).toContain("SID-4827190356"));
    fireEvent.click(screen.getByRole("button", { name: "Print or save as PDF for a doctor" }));
    expect(print).toHaveBeenCalledOnce();
  });

  it("cannot be printed while the record is missing, and an empty allergy list is not 'no allergy'", async () => {
    const inner = mockTransport();
    renderApp("/patient/summary", { lang: "en", signedIn: true,
      transport: async (r) => (r.path.endsWith("/timeline") ? { status: 500, body: { code: "internal", message: "x", details: {} } } : inner(r)) });
    await screen.findByRole("alert");
    expect((screen.getByRole("button", { name: /Print or save/ }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    renderApp("/patient/summary", { lang: "en", signedIn: true, transport: withRecord([]) });
    expect(await screen.findByText("No allergy is recorded. That doesn't mean there is none.")).toBeTruthy();
  });
});
