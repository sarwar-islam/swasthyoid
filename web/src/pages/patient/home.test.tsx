import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ApiRequest, Transport } from "../../api/client";
import { mockTransport } from "../../api/mock";
import type { DocumentView, TimelineEvent } from "../../api/types";
import { axeViolations, renderApp } from "../../test-utils";
import { answerFrom, lastOf, papersFor } from "./Ask";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const event = (event_id: string, event_type: TimelineEvent["event_type"], date: string, payload: Record<string, string>, extra: Partial<TimelineEvent> = {}): TimelineEvent =>
  ({ event_id, event_type, date, date_precision: "day", verification_status: "document_verified", checked_by: "patient", source_document_id: null,
     recorded_at: `${date}T00:00:00Z`, version: 1, supersedes: null, payload, ...extra });

/** The mock with some answers replaced, recording every request. */
function server(bodies: Record<string, unknown> = {}) {
  const inner = mockTransport();
  const seen: ApiRequest[] = [];
  const transport: Transport = async (r) => {
    seen.push(r);
    const key = Object.keys(bodies).find((k) => r.method === "GET" && r.path.endsWith(k));
    return key ? { status: 200, body: bodies[key] } : inner(r);
  };
  return { seen, transport };
}
const section = async (name: string) => within((await screen.findByRole("heading", { level: 2, name })).closest("section")!);
const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

describe("the patient's home", () => {
  it("comes in the agreed order, and a new patient sees why each part is empty and what to do, never a made-up value", async () => {
    const { transport } = server({ "/timeline": [], "/documents": [], "/reminders": [], "/consents": [], "/me/access-history": [], "/notifications": [] });
    const { container } = renderApp("/patient", { lang: "en", signedIn: true, transport });
    expect(await screen.findAllByText("No reading yet.")).toHaveLength(4);
    expect(await screen.findByText(/No documents yet/)).toBeTruthy();
    expect(await screen.findByText(/switch on medicine reminders here/)).toBeTruthy();
    expect(screen.getByText(/follow-up date, it shows here/)).toBeTruthy();
    expect(await screen.findByText("Nobody has looked yet.")).toBeTruthy();
    expect([...container.querySelectorAll(".section > h2")].map((h) => h.textContent)).toEqual(["Everyday care", "To do", "Your readings",
      "Upcoming doctor visits", "Medicines today", "Recent documents", "Your timeline", "Emergency information",
      screen.getByRole("heading", { level: 2, name: /who can see/i }).textContent]);
    expect(container.querySelector(".metric-now")).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("shows the newest reading and the one before it measured the same way, with no word on whether it is good", async () => {
    const bp = (id: string, date: string, value: string, context: string) => event(id, "vital_reading", date,
      { vital_type: "bp", value, unit: "mmHg", context, source: "manual_entry" }, { verification_status: "patient_reported", checked_by: null });
    renderApp("/patient", { lang: "en", signedIn: true, transport: server({ "/timeline": [bp("a", "2026-12-01", "111/71", "home"),
      bp("b", "2026-12-03", "122/82", "resting"), bp("c", "2026-12-05", "133/93", "home")] }).transport });
    const card = within((await screen.findByRole("heading", { level: 3, name: "Blood pressure" })).closest("li")!);
    expect(card.getByText("133/93")).toBeTruthy();
    expect(card.getByText("111/71")).toBeTruthy();
    expect(card.queryByText("122/82")).toBeNull();
    expect(card.queryByText(/normal|high|low|good/i)).toBeNull();
  });

  it("a medicine shows the written words and is marked taken; a dose nobody noted is not called missed", async () => {
    const { seen, transport } = server();
    renderApp("/patient", { lang: "en", signedIn: true, transport });
    const meds = await section("Medicines today");
    expect(await meds.findByRole("heading", { level: 3, name: "SYNTH-DRUG-001" })).toBeTruthy();
    expect(meds.getByText("0+0+1 (as written)")).toBeTruthy();
    expect(meds.queryByText("SYNTH-DRUG-003")).toBeNull(); // only proposed: never runs before the patient's OK
    fireEvent.click(meds.getByRole("button", { name: "Taken: SYNTH-DRUG-001" }));
    expect((await meds.findByRole("status")).textContent).toMatch(/Taken \d\d:\d\d/);
    expect(seen.filter((r) => r.method === "POST").map((r) => [r.path, (r.body as { action: string }).action])).toEqual([["/reminders/r-active/log", "taken"]]);
  });

  it("an upcoming visit is the date a checked prescription gives, with its doctor, and says it is no booking", async () => {
    const at = (id: string, date: string, extra: Partial<TimelineEvent> = {}) => event(id, "follow_up", date, { follow_up_date: date }, { source_document_id: "d-verified", ...extra });
    renderApp("/patient", { lang: "en", signedIn: true, transport: server({ "/timeline": [at("past", day(-3)), at("next", day(9)),
      event("rx", "prescription", day(-20), { prescriber_name: "Dr. Synthetic Prescriber" }, { source_document_id: "d-verified" })] }).transport });
    const visits = await section("Upcoming doctor visits");
    expect(await visits.findByText("Dr. Synthetic Prescriber")).toBeTruthy();
    expect(visits.getAllByRole("listitem")).toHaveLength(1);
    expect(visits.getByText(/It isn't a booking/)).toBeTruthy();
  });

  it("a paper's photo is asked for only when the patient opens it", async () => {
    const { seen, transport } = server();
    renderApp("/patient", { lang: "en", signedIn: true, transport });
    const papers = await section("Recent documents");
    const show = (await papers.findAllByRole("button", { name: /^Show photo/ }))[0];
    const photos = () => seen.filter((r) => /\/images\//.test(r.path)).length;
    expect(photos()).toBe(0);
    fireEvent.click(show);
    await waitFor(() => expect(photos()).toBe(1));
    expect(papers.getAllByRole("button", { name: /^Hide photo/ })).toHaveLength(1);
  });
});

describe("heart rate and weight", () => {
  it("the home card opens the form on that kind, and the reading is saved with its unit", async () => {
    const { seen, transport } = server();
    renderApp("/patient/vitals?type=weight", { lang: "en", signedIn: true, transport });
    expect((await screen.findByLabelText("Body weight") as HTMLInputElement).checked).toBe(true);
    fireEvent.change(screen.getByLabelText("Value"), { target: { value: "61.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/wasn't checked against an approved range/)).toBeTruthy(); // no rule exists for it
    expect(seen.find((r) => r.method === "POST")!.body).toMatchObject({ vital_type: "weight", value: "61.5", unit: "kg", context: "home" });
  });
});

describe("ask your record", () => {
  const events = [
    event("bp-old", "vital_reading", "2026-11-01", { vital_type: "bp", value: "120/80", unit: "mmHg" }),
    event("bp-new", "vital_reading", "2026-12-01", { vital_type: "bp", value: "130/85", unit: "mmHg" }),
    event("sugar", "vital_reading", "2026-12-02", { vital_type: "glucose", value: "6.1", unit: "mmol/L" }),
    event("med-a", "medication", "2026-10-01", { name_as_written: "Synthol 250 mg", duration: "7 days" }),
    event("med-b", "medication", "2026-10-02", { name_as_written: "Madeupin" }, { source_document_id: "rx-read" }),
    event("hb", "lab_result", "2026-09-01", { test_name: "Synthoglobin", result: "12" }),
  ];
  const ids = (q: string) => lastOf(q, answerFrom(q, events)).map((e) => e.event_id);
  it.each([["আমার শেষ প্রেশার কত ছিল?", ["bp-new"]], ["What was my last blood pressure?", ["bp-new"]], ["my latest blood pressure", ["bp-new"]], ["my BP", ["bp-new", "bp-old"]],
    ["আমার প্রেসার", ["bp-new", "bp-old"]], ["লেটেস্ট প্রেসার", ["bp-new"]], ["amar oshud ki ki", ["med-b", "med-a"]], ["বিশেষ কোন ওষুধ?", ["med-b", "med-a"]],
    ["আমাকে কী কী ওষুধ দেওয়া হয়েছে?", ["med-b", "med-a"]], ["how long do I take Synthol", ["med-a"]], ["Synthol-এর ওষুধ কত দিন", ["med-a"]],
    ["do I have an allergy", []], ["কেমন আছি", []], ["250 mg", []]])("%s", (q, expected) => expect(ids(q)).toEqual(expected));

  it("names the checked papers whose medicines or results are not entries of their own", () => {
    const doc = (id: string, doc_type: DocumentView["doc_type"], status: DocumentView["status"] = "verified") => ({ id, doc_type, status }) as DocumentView;
    const docs = [doc("rx-read", "prescription"), doc("rx-text", "prescription"), doc("rx-new", "prescription", "needs_review"), doc("lab-text", "lab_report"), doc("out", "discharge_summary")];
    const papers = (q: string) => papersFor(q, events, docs).map((d) => d.id);
    expect(papers("আমাকে কী কী ওষুধ দেওয়া হয়েছে?")).toEqual(["rx-text", "out"]);
    expect(papers("my test reports")).toEqual(["lab-text"]);
    expect(papers("my latest blood pressure")).toEqual([]);
  });

  it("shows the entries as written with their source, says what is missing, sends the question nowhere", async () => {
    const { seen, transport } = server();
    const { container } = renderApp("/patient/ask", { lang: "en", signedIn: true, transport });
    fireEvent.click(await screen.findByRole("button", { name: "Do I have an allergy on record?" }));
    expect((await screen.findByRole("link", { name: /SYNTH-ALLERGEN-01/ })).getAttribute("href")).toBe("/patient/timeline#event-e-allergy");
    expect(screen.getByText(/Documents not checked yet: 3/)).toBeTruthy();
    expect(screen.getByText(/Ask a doctor what this means/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("What do you want to know?"), { target: { value: "vaccine zzz" } });
    fireEvent.click(screen.getByRole("button", { name: "Find" }));
    expect(await screen.findByText(/That doesn't mean there is nothing/)).toBeTruthy();
    expect(seen.some((r) => JSON.stringify([r.path, r.body]).includes("zzz"))).toBe(false);
    expect(await axeViolations(container)).toEqual([]);
  });
});
