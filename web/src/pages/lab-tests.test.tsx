import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ApiRequest, Transport } from "../api/client";
import { mockTransport } from "../api/mock";
import type { LabTest } from "../api/types";
import { axeViolations, renderApp } from "../test-utils";
import { matching } from "./patient/LabTests";

// Lab tests, brands with the same content, the antibiotic mark and shared ingredients (2026-12-26). Made-up names only.
afterEach(() => { cleanup(); localStorage.clear(); });

function open(path: string, lang: "bn" | "en" = "en", answer?: (r: ApiRequest) => { status: number; body: unknown } | undefined) {
  const inner = mockTransport();
  const seen: ApiRequest[] = [];
  const transport: Transport = async (r) => { seen.push(r); return answer?.(r) ?? inner(r); };
  return { seen, ...renderApp(path, { lang, signedIn: true, transport }) };
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("know your lab test", () => {
  it("finds a test by a part of its name and by what a report prints, and never by a stray letter", () => {
    const test = (id: string, name: string, also: string[] = []): LabTest => ({ id, name, name_bn: `বাংলা ${id}`, also });
    const tests = [test("cre", "Creatinine"), test("k", "Potassium", ["k"]), test("alt", "ALT (SGPT)"), test("hb", "Hemoglobin", ["hb"])];
    const ids = (text: string) => matching(tests, text).map((x) => x.id);
    expect(ids("")).toHaveLength(4);
    expect(ids("creat")).toEqual(["cre"]);
    expect(ids("S. Creatinine (Jaffe)")).toEqual(["cre"]);
    expect(ids("SGPT")).toEqual(["alt"]);
    expect(ids("Hb%")).toEqual(["hb"]);
    expect(ids("বাংলা k")).toEqual(["k"]);
    expect(ids("Urine ketone")).toEqual([]);
  });

  for (const [lang, what, warning] of [["bn", "এই পরীক্ষাটি কী?", /ফলের মানে ডাক্তারের কাছে জেনে নিন/], ["en", "What is this test?", /ask your doctor what a result means/]] as const) {
    it(`opens from a result on the timeline and explains only the picked test (${lang})`, async () => {
      const { seen, container } = open("/patient/timeline", lang);
      const link = (await screen.findAllByRole("link", { name: what }))[0];
      expect(link.getAttribute("href")).toBe("/patient/lab-tests"); // the name is in no address
      fireEvent.click(link);
      const card = (await screen.findByRole("heading", { level: 2, name: /SYNTH-TEST-A/ })).closest("li")!;
      expect(screen.queryByRole("heading", { level: 2, name: /SYNTH-TEST-B/ })).toBeNull();
      expect(screen.getByText(warning)).toBeTruthy();
      expect(seen.some((r) => r.path === "/lab-tests/about")).toBe(false);
      fireEvent.click(within(card).getByRole("button"));
      expect((await within(card).findByText(/SYNTHETIC TEXT/)).closest("[lang]")!.getAttribute("lang")).toBe("en");
      expect(seen.filter((r) => r.path === "/lab-tests/about").map((r) => r.body)).toEqual([{ id: "synth-a" }]);
      expect(await axeViolations(container)).toEqual([]);
    });
  }

  it("says so when there is no description, and when no test has the name", async () => {
    open("/patient/lab-tests");
    fireEvent.click(await screen.findByRole("button", { name: "What is this test?: SYNTH-TEST-B" }));
    expect(await screen.findByText(/no description for this test/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Name of the test"), { target: { value: "zzz" } });
    expect(screen.getByText(/No test with this name/)).toBeTruthy();
  });
});

describe("a medicine's other brands and the antibiotic mark", () => {
  it("lists the same content with the warning, and marks only an antibiotic", async () => {
    const { seen, container } = open("/patient/medicines");
    fireEvent.change(await screen.findByLabelText("Medicine name (in English)"), { target: { value: "synth-drug-004" } });
    click("Search");
    fireEvent.click(await screen.findByRole("button", { name: "Other brands with the same content" }));
    const list = await screen.findByRole("region", { name: "Other brands with the same content" });
    expect(await within(list).findByText("SYNTH-SAME-1")).toBeTruthy();
    expect(within(list).getByText(/Ask your doctor or pharmacist before you change brand/)).toBeTruthy();
    expect(seen.find((r) => r.path === "/medicines/brands")!.body).toEqual({ ingredients: ["Synthol", "Othersynth"], strength: "500 mg + 65 mg", form: "Tablet" });
    click("What it is used for");
    expect(within(await screen.findByRole("region", { name: "Othersynth" })).getByText("This is an antibiotic.")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Synthol" })).queryByText("This is an antibiotic.")).toBeNull();
    expect(screen.getByText(/without the mark may still be an antibiotic/)).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe("one ingredient under two names", () => {
  const med = (id: string, name: string, date: string) => ({ event_id: id, event_type: "medication", date, date_precision: "day", version: 1, supersedes: null,
    recorded_at: `${date}T00:00:00Z`, source_document_id: null, verification_status: "document_verified", payload: { name_as_written: name, dose_instruction: "SYNTH" } });
  const withMeds = (...events: unknown[]) => (r: ApiRequest) => (r.method === "GET" && r.path.endsWith("/timeline") ? { status: 200, body: events } : undefined);

  it("asks only on a tap, links both entries, and names what was not compared", async () => {
    const { seen, container } = open("/patient/check", "en", withMeds(med("m1", "SYNTH-DRUG-003 500 mg", "2026-10-01"), med("m2", "SYNTH-DRUG-004", "2026-10-05"), med("m3", "Nosuch", "2026-10-06")));
    const look = await screen.findByRole("button", { name: "Compare them" });
    expect(seen.some((r) => r.path === "/medicines/shared")).toBe(false);
    fireEvent.click(look);
    expect(await screen.findByRole("heading", { name: "Contains: Synthol" })).toBeTruthy();
    expect([...container.querySelectorAll('a[href^="/patient/timeline#event-m"]')].map((a) => a.getAttribute("href"))).toEqual(["/patient/timeline#event-m2", "/patient/timeline#event-m1"]);
    expect(screen.getByText(/Do not stop a medicine on your own/)).toBeTruthy();
    expect(screen.getByText(/they were not compared/).textContent).toContain("Nosuch");
    expect(seen.filter((r) => r.path === "/medicines/shared").map((r) => r.body)).toEqual([{ names: ["Nosuch", "SYNTH-DRUG-004", "SYNTH-DRUG-003 500 mg"] }]);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("nothing found is never called safe, and a silent source is an error", async () => {
    const meds = withMeds(med("m1", "SYNTH-DRUG-003 5 mg", "2026-10-01"), med("m2", "SYNTH-DRUG-003 10 mg", "2026-10-05"));
    open("/patient/check", "en", meds);
    fireEvent.click(await screen.findByRole("button", { name: "Compare them" }));
    expect(await screen.findByText(/does not mean the medicines are safe together/)).toBeTruthy();
    cleanup();
    open("/patient/check", "en", withMeds(med("m1", "SYNTH-DRUG-003", "2026-10-01"), med("m2", "Other", "2026-10-05")));
    fireEvent.click(await screen.findByRole("button", { name: "Compare them" }));
    expect(await screen.findByText(/nothing was compared/)).toBeTruthy();
    expect(screen.queryByText(/share no ingredient/)).toBeNull();
    cleanup();
    open("/patient/check", "en", (r) => (r.path === "/medicines/shared" ? { status: 503, body: { code: "medicine_source_unavailable", message: "x", details: {} } } : meds(r)));
    fireEvent.click(await screen.findByRole("button", { name: "Compare them" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText(/share no ingredient/)).toBeNull();
    expect(screen.getByRole("button", { name: "Compare them" })).toBeTruthy(); // can be tried again
  });

  it("is not offered for a single name", async () => {
    open("/patient/check", "en", withMeds(med("m1", "SYNTH-DRUG-003", "2026-10-01"), med("m2", "SYNTH-DRUG-003", "2026-10-05")));
    await screen.findByText(/things to look at/);
    expect(screen.queryByRole("button", { name: "Compare them" })).toBeNull();
  });
});
