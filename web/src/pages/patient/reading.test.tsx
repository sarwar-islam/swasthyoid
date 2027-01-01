import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockTransport } from "../../api/mock";
import type { ApiRequest, Transport } from "../../api/client";
import type { DocStatus, DocumentView, ExtractionResponse, Reading, ReadingItem, ReviewResponse } from "../../api/types";
import { axeViolations, renderApp } from "../../test-utils";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const ITEMS: ReadingItem[] = [
  { id: "i1", category: "date", label: "Date", original_text: "10/05/2018", normalized: "2018-05-10", status: "present",
    source: { page: 1, box: null }, attributes: {} },
  { id: "i3", category: "medication", label: "Cap. SYNTH-DRUG 20", original_text: "Cap. SYNTH-DRUG 20 ১+০+১", normalized: null,
    status: "present", source: { page: 2, box: [0.1, 0.2, 0.6, 0.3] }, attributes: {} },
];
const EN = `Prescription Information
Date: 10/05/2018

Doctor Information
Dr. SYNTH Prescriber

Prescribed Medicines, Dosage and Instructions
1. Cap. SYNTH-DRUG 20
- How often: ১+০+১
- How long: [Differs: ৭ দিন | ১ দিন]

2. Tab. SYNTH-TWO [Unclear]
- Dose: [Differs: nothing written | ২ চামচ]
- How often: ০+০+১`;
const TEXT = { en: EN, bn: "প্রেসক্রিপশনের তথ্য\nতারিখ: 10/05/2018" };
const SUMMARY = { bn: "১০/০৫/২০১৮ তারিখের প্রেসক্রিপশন, একটি ওষুধ।", en: "Prescription of 10/05/2018 with one medicine." };
const LINES = [{ page: 1, text: "Tab. SYNTH 500 mg", confidence: 0.914, box: null }, { page: 1, text: "১+০+১ ৭ দিন", confidence: null, box: null }];
const PAGE = { content_type: "image/png", size_bytes: 1, sha256: "0".repeat(64), quality_warnings: [] };

type Given = { status?: DocStatus; text?: ExtractionResponse["text"]; reading?: Partial<Reading> | null; provider?: string; more?: Partial<ExtractionResponse>;
  put?: (text: string) => { status: number; body: unknown } };
/** The mock with this document read as given (two pages), recording every request. */
function open({ status, text = TEXT, reading = {}, provider = "synthetic", more = {}, put }: Given = {}, lang: "en" | "bn" = "en", id = "d-review") {
  const inner = mockTransport();
  const seen: ApiRequest[] = [];
  const now = { status };
  const transport: Transport = async (r) => {
    seen.push(r);
    if (r.method === "PUT" && put) return put((r.body as { text: string }).text);
    const res = await inner(r);
    if (r.method !== "GET" || res.status !== 200) return res;
    if (r.path === `/documents/${id}`) {
      const doc = res.body as DocumentView;
      return { ...res, body: { ...doc, status: now.status ?? doc.status, images: [{ n: 1, ...PAGE }, { n: 2, ...PAGE }] } };
    }
    if (r.path !== `/documents/${id}/extraction`) return res;
    return { ...res, body: { ...(res.body as object), text, summary: text?.en ? SUMMARY : null, ...more,
      reading: reading && { version: 3, provider, model: "synthetic/model:free", created_at: "2026-12-17T00:00:00Z",
        reading: { version: "reading/1", items: ITEMS, dropped: [], stripped: [], summary: SUMMARY, ...reading } } } };
  };
  renderApp(`/patient/documents/${id}`, { lang, signedIn: true, transport });
  return { seen, now };
}
const box = () => screen.findByRole("textbox", { name: "Information read from the paper" }) as Promise<HTMLTextAreaElement>;
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;
const press = (name: string | RegExp) => fireEvent.click(button(name));
const steps = () => within(screen.getByRole("list", { name: "Processing status" })).getAllByRole("listitem").map((li) => li.textContent);
const sent = (seen: ApiRequest[]) => seen.filter((r) => r.method === "PUT").map((r) => (r.body as { text: string }).text);
const confirmed = (seen: ApiRequest[]) => seen.some((r) => r.path.endsWith("/confirm"));
const CLEAN = "Date: 10/05/2018\n1. Cap. SYNTH-DRUG 20\n- How often: 1+0+1";

describe("one text instead of a form (DECISIONS Q5c)", () => {
  it("fills one text box with everything that was read; there is no other box to fill", async () => {
    open();
    expect((await box()).value).toBe(EN);
    expect(screen.getAllByRole("textbox")).toHaveLength(1);
    expect(screen.queryByRole("combobox", { name: /status|Kind/ })).toBeNull();
    expect(steps()).toEqual(["Uploading (done)", "Processing (done)", "Extracting (done)", "Completed (done)"]);
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it.each([["uploaded", ["Uploading (done)", "Processing (in progress)", "Extracting (to come)", "Completed (to come)"]],
    ["extracting", ["Uploading (done)", "Processing (done)", "Extracting (in progress)", "Completed (to come)"]],
    ["extraction_failed", ["Uploading (done)", "Processing (done)", "Extracting (done)", "Failed"]]] as const)(
    "says where the reading really is (%s) and shows no text before there is one", async (status, words) => {
      open({ status, text: null });
      await screen.findByRole("list", { name: "Processing status" });
      expect(steps()).toEqual(words);
      expect(screen.queryByRole("textbox")).toBeNull();
      expect(screen.queryByRole("button", { name: "Save to patient history" })).toBeNull();
      expect(button(status === "extraction_failed" ? "Try reading again" : "Check again")).toBeTruthy();
      expect(await axeViolations(document.body)).toEqual([]);
    });

  it("a paper nothing was read from is a failure, never \"completed\": it says what to do and offers an empty page to type on", async () => {
    open({ text: { bn: "", en: "" }, reading: null });
    expect((await screen.findByText(/Nothing could be read from the photo/)).getAttribute("role")).toBe("alert");
    expect(steps().at(-1)).toBe("Failed");
    expect((await box()).value).toBe("");
    expect(screen.getByText(/one thing on each line/)).toBeTruthy(); // how to type it, with an example
    expect(button("Save to patient history").disabled).toBe(true);
    expect(button("Reprocess").disabled).toBe(false);
  });

  it("the summary is a second view that never replaces the text", async () => {
    open();
    const text = await box();
    fireEvent.change(text, { target: { value: `${EN}\nmy own line` } });
    press("Simplified summary");
    expect(screen.getByText(SUMMARY.en)).toBeTruthy();
    expect(screen.getByText(/AI-generated.*Not a medical diagnosis/)).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(await axeViolations(document.body)).toEqual([]);
    press("Complete extraction");
    expect((await box()).value).toBe(`${EN}\nmy own line`);
  });

  it("copies the text as edited, clears it and brings it back", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    open();
    const text = await box();
    fireEvent.change(text, { target: { value: "edited" } });
    press("Copy text");
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("edited"));
    press("Bring back the text");
    expect(text.value).toBe(EN);
    press("Clear");
    expect(text.value).toBe("");
    expect(button("Save to patient history").disabled).toBe(true);
    press("Bring back the text");
    expect(text.value).toBe(EN);
  });

  it("reads the paper again only after saying that the changes will be lost", async () => {
    const { seen, now } = open({ more: { cloud_ai: { opted_in: false, available: false, can_reread: true } } });
    await box();
    press("Reprocess");
    expect(screen.getByRole("alertdialog").textContent).toMatch("your changes here will be lost");
    press("No, go back");
    expect(seen.some((r) => r.method === "POST")).toBe(false);
    press("Reprocess");
    now.status = "extracting";
    press("Yes, read it again");
    expect(await screen.findByText(/The document is being read/)).toBeTruthy();
    expect(seen.filter((r) => r.method === "POST").map((r) => r.path)).toEqual(["/documents/d-review/retry-extraction"]);
    cleanup();
    open({ more: { cloud_ai: { opted_in: false, available: false, can_reread: false } } });
    await box();
    expect(button("Reprocess").disabled).toBe(true); // every try is used
  });

  it("an untouched text follows the language; one the patient edited stays theirs", async () => {
    open();
    const text = await box();
    press(/বাংলা/);
    expect(text.value).toBe(TEXT.bn);
    press(/English/);
    fireEvent.change(text, { target: { value: "edited" } });
    press(/বাংলা/);
    expect(text.value).toBe("edited");
  });

  it("is in Bangla for a Bangla reader", async () => {
    open({}, "bn");
    expect(((await screen.findByRole("textbox", { name: "কাগজ থেকে পড়া তথ্য" })) as HTMLTextAreaElement).value).toBe(TEXT.bn);
    press("সহজ সারাংশ");
    expect(screen.getByText(SUMMARY.bn)).toBeTruthy();
    expect(screen.getByText("পাতা ১/২")).toBeTruthy();
  });
});

describe("what could not be read for certain", () => {
  const cards = () => within(screen.getByRole("region", { name: /^Medicines/ })).getAllByRole("listitem");
  const places = () => [...document.querySelectorAll<HTMLElement>(".unsettled .choose")];

  it("gives every medicine a card of its own, with each marked place on it; two readings are equal choices, and the text follows the choice", async () => {
    open();
    const text = await box();
    expect(places()).toHaveLength(3);
    expect(cards()).toHaveLength(2);
    expect(cards()[0].textContent).toMatch(/^Cap\. SYNTH-DRUG 20Correct itHow often: ১\+০\+১Correct itHow long:/);
    expect(cards()[1].textContent).toMatch(/^Tab\. SYNTH-TWO/);
    expect(within(places()[0]).getAllByRole("button").slice(0, 2).map((b) => [b.textContent, b.className])).toEqual([["৭ দিন", ""], ["১ দিন", ""]]);
    fireEvent.click(within(places()[0]).getByRole("button", { name: "৭ দিন" }));
    expect(text.value).toContain("- How long: ৭ দিন\n");
    fireEvent.click(within(places()[0]).getByRole("button", { name: /^The paper says this/ }));
    expect(text.value).toContain("2. Tab. SYNTH-TWO\n");
    fireEvent.click(within(places()[0]).getByRole("button", { name: "nothing written" })); // the line goes, nothing is made up
    expect(text.value).toMatch(/2\. Tab\. SYNTH-TWO\n- How often: ০\+০\+১$/);
    expect(screen.queryByText(/^Unclear places/)).toBeNull();
    expect(places()).toHaveLength(0);
    expect(cards()).toHaveLength(2); // still there to look over
  });

  it("asks which registered name it is, says what each one holds, and changes the text only when the patient picks", async () => {
    const { seen } = open({ text: { ...TEXT, en: EN.replace("Tab. SYNTH-TWO [Unclear]", "Tab. SYNTH-TWO 500 mg [Unclear]") } });
    const text = await box();
    expect(seen.some((r) => r.path === "/medicines/similar")).toBe(false); // nothing is sent before the patient asks
    press(/^See names like this: Tab\. SYNTH-TWO/);
    const names = await screen.findByRole("group", { name: "Is the name on the paper one of these?" });
    expect(seen.find((r) => r.path === "/medicines/similar")!.body).toEqual({ query: "Tab. SYNTH-TWO 500 mg" });
    expect(names.textContent).toMatch(/can be different medicines.*ask your doctor or a pharmacy/);
    const [first, second, none] = within(names).getAllByRole("button");
    expect(first.textContent).toContain("Synthol");
    expect(second.textContent).toMatch(/SYNTH-TOW.*Othersynth.*Not the form written on the paper/);
    expect(text.value).toContain("2. Tab. SYNTH-TWO 500 mg [Unclear]"); // none is chosen by itself
    expect(await axeViolations(document.body)).toEqual([]);
    fireEvent.click(none);
    expect(text.value).toContain("2. Tab. SYNTH-TWO 500 mg [Unclear]");
    expect(screen.getByText(/^No match from the national list/)).toBeTruthy();
    cleanup();
    open({ text: { ...TEXT, en: EN.replace("Tab. SYNTH-TWO [Unclear]", "Tab. SYNTH-TWO 500 mg [Unclear]") } });
    const again = await box();
    press(/^See names like this/);
    fireEvent.click(within(await screen.findByRole("group", { name: /one of these/ })).getAllByRole("button")[0]);
    expect(again.value).toContain("2. Tab. SYNTH-TOO 500 mg\n"); // the paper's form and strength stay
  });

  it("keeps bits nobody could read closed and out of the text, until the patient takes one in", async () => {
    const bit = { ...ITEMS[0], id: "i9", category: "unread", label: null, original_text: "satacias ast", normalized: null, status: "ambiguous" } as ReadingItem;
    open({ reading: { items: [...ITEMS, bit] } });
    const text = await box();
    const part = screen.getByText("Could not be read: 1").closest("details")!;
    expect(part.open).toBe(false);
    expect(text.value).not.toContain("satacias");
    fireEvent.click(within(part).getByRole("button", { name: "Take into the text: satacias ast", hidden: true }));
    expect(text.value).toMatch(/\n\nAdditional Notes\nsatacias ast$/);
    expect(screen.queryByText(/^Could not be read/)).toBeNull();
  });

  it("lets the patient correct any line on the spot; the mark goes, the label stays, and nothing else changes", async () => {
    open({ text: { ...TEXT, en: `${EN}\n- Special instruction: 107 x [Unclear]` } });
    const text = await box();
    const fix = (name: RegExp, words: string) => {
      press(name);
      fireEvent.change(screen.getByRole("textbox", { name: /^(What the paper says|How often|How long)$/ }), { target: { value: words } });
      press("This is right");
    };
    press(/^Correct it: Tab\. SYNTH-TWO/);
    expect((screen.getByRole("textbox", { name: "What the paper says" }) as HTMLInputElement).value).toBe("Tab. SYNTH-TWO");
    expect(await axeViolations(document.body)).toEqual([]);
    press("No, go back");
    expect(text.value).toContain("2. Tab. SYNTH-TWO [Unclear]"); // opening it settles nothing
    fix(/^Correct it: Tab\. SYNTH-TWO/, "Tab. SYNTH-TOO 5 mg");
    expect(text.value).toContain("2. Tab. SYNTH-TOO 5 mg\n- Dose: [Differs");
    fix(/^Correct it: How long/, "7 days"); // two readings differed: neither is filled in for the patient
    expect(text.value).toContain("- How long: 7 days\n");
    fix(/^Correct it: How often: ০/, "1+1+1"); // a line that was read as certain, but wrong
    expect(text.value).toContain("- How often: 1+1+1");
    fix(/^Correct it: 107 x/, "1+0+1 7 days"); // sorted by the server, so without the "special instruction" label
    expect(text.value).toMatch(/\n- 1\+0\+1 7 days$/);
  });

  it("removing a medicine removes its dose lines too, so they never stand under another one", async () => {
    open();
    const text = await box();
    fireEvent.click(within(places()[1]).getByRole("button", { name: /^Remove/ }));
    expect(text.value).not.toMatch(/SYNTH-TWO|২ চামচ|০\+০\+১/);
    expect(text.value).toContain("- How often: ১+০+১");
  });

  it("a save the server refuses says why and shows only the lines it named; nothing is confirmed", async () => {
    const { seen } = open({ put: () => ({ status: 422, body: { code: "unclear_left", message: "x", details: { lines: ["2. Tab. SYNTH-TWO [Unclear]", "- How often: ০+০+১"] } } }) });
    await box();
    press("Save to patient history");
    expect((await screen.findByRole("alert")).textContent).toMatch(/still unclear/);
    expect(screen.getByText("Settle these before saving: 2")).toBeTruthy();
    expect(places()).toHaveLength(2);
    expect(cards()[1].textContent).not.toMatch(/See names like this.*See names like this/);
    expect(within(places()[1]).getByText(/isn't clear which medicine this belongs to/)).toBeTruthy();
    expect(confirmed(seen)).toBe(false);
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("a place can be shown on the photo; the viewer pages, zooms and rotates", async () => {
    open();
    expect(await screen.findByText("Page 1 of 2")).toBeTruthy();
    fireEvent.click(within(places()[0]).getByRole("button", { name: /^See it on the photo/ }));
    expect(screen.getByText("Page 2 of 2")).toBeTruthy();
    expect(screen.getByText("Marked page: Cap. SYNTH-DRUG 20")).toBeTruthy();
    const page = document.querySelector(".viewer-page")!;
    expect(page.classList.contains("focused") && page.getAttribute("data-page")).toBe("2");
    expect(document.querySelector(".viewer-box")).toBeTruthy(); // the AI gave a box for this item
    press("Previous page");
    press("Zoom in");
    press("Rotate the photo");
    expect((document.querySelector(".viewer-page") as HTMLElement).style.cssText).toMatch(/width: 150%.*rotate\(90deg\)/);
  });

  it("brings the marked place into the small photo frame once, so typing never moves a photo the patient moved", async () => {
    const rect = (top: number, height: number) => ({ top, height, left: 0, width: 100 }) as DOMRect;
    const spy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return this.classList.contains("viewer-box") ? rect(500, 20) : rect(100, 200);
    });
    try {
      open();
      const text = await box();
      fireEvent.click(within(places()[0]).getByRole("button", { name: /^See it on the photo/ }));
      const frame = document.querySelector(".viewer-frame")!;
      expect(frame.scrollTop).toBe(310); // the box's middle (510) comes to the frame's middle (200)
      frame.scrollTop = 40; // the patient looks elsewhere on the page
      fireEvent.change(text, { target: { value: `${EN} x` } });
      expect(frame.scrollTop).toBe(40);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("into the history", () => {
  const FIELDS: ReviewResponse["fields"] = { prescription_date: "2018-05-10", prescriber_name: "Dr. SYNTH Prescriber", facility_name: null, allergy_text: "SYNTH-ALLERGEN",
    medications: [{ name_as_written: "Cap. SYNTH-DRUG 20", dose_instruction: "১+০+১", duration: "৭ দিন" }, { name_as_written: "Tab. SYNTH-TWO", dose_instruction: null, duration: null }] };
  const saved = (fields: ReviewResponse["fields"], dates = 1) => (text: string) => ({ status: 200, body: { document_id: "d-review", status: "needs_review", fields,
    reading: { items: Array.from({ length: dates }, (_, i) => ({ ...ITEMS[0], id: `d${i}` })) }, text } });

  it("saves the text as edited, shows exactly what would be written, and writes it only after each row is matched with the paper", async () => {
    const { seen } = open({ text: { bn: CLEAN, en: CLEAN }, put: saved(FIELDS) });
    fireEvent.change(await box(), { target: { value: `${CLEAN}\nAllergy: SYNTH-ALLERGEN` } });
    press("Save to patient history");
    const heading = await screen.findByRole("heading", { name: "What goes into the history" });
    await waitFor(() => expect(document.activeElement).toBe(heading)); // an effect moves it, a moment after the heading is there
    expect(sent(seen)).toEqual([`${CLEAN}\nAllergy: SYNTH-ALLERGEN`]);
    expect(confirmed(seen)).toBe(false); // saving the check is not saving to the history
    const panel = within(heading.closest("section")!);
    expect(panel.getAllByRole("listitem").map((li) => li.querySelector("p.item-number")!.textContent)).toEqual(
      ["10 May 2018", "Dr. SYNTH Prescriber", "SYNTH-ALLERGEN", "Cap. SYNTH-DRUG 20", "Tab. SYNTH-TWO"]);
    expect(panel.queryByRole("textbox")).toBeNull();
    const ticks = panel.getAllByRole("checkbox") as HTMLInputElement[];
    expect(ticks.map((b) => b.getAttribute("aria-label"))).toEqual(["Matches the paper: 10 May 2018", "Matches the paper: SYNTH-ALLERGEN",
      "Matches the paper: Cap. SYNTH-DRUG 20", "Matches the paper: Cap. SYNTH-DRUG 20, ১+০+১", "Matches the paper: Cap. SYNTH-DRUG 20, ৭ দিন",
      "Matches the paper: Tab. SYNTH-TWO"]); // each number on its own (PRESCRIPTION_READING_PLAN 7.7)
    expect(ticks.some((b) => b.checked)).toBe(false);
    expect(panel.getByText(/It is not a doctor's approval/)).toBeTruthy();
    expect(await axeViolations(document.body)).toEqual([]);
    for (const [i, tick] of ticks.entries()) {
      expect(button("They match, save").disabled).toBe(true);
      expect(panel.getByText(`${ticks.length - i} left to match`)).toBeTruthy();
      fireEvent.click(tick);
    }
    expect(button("They match, save").disabled).toBe(false);
  });

  it("general advice read as a medicine or as its rule goes to the notes in one press; not offered where a dose would go too", async () => {
    const text = `${CLEAN}\n- Special instruction: SYNTH fluids; SYNTH dust [Unclear]\n\n2. SYNTH rest [Unclear]\n- Special instruction: SYNTH sleep\n\n3. SYNTH-THREE [Unclear]\n- How often: 0+0+1`;
    open({ text: { bn: text, en: text } });
    const area = await box();
    const offered = () => screen.queryAllByRole("button", { name: /^This is general advice/ });
    expect(offered()).toHaveLength(2);
    fireEvent.click(offered()[1]);
    fireEvent.click(offered()[0]);
    expect(area.value).toBe(`${CLEAN}\n\n\n3. SYNTH-THREE [Unclear]\n- How often: 0+0+1\n\nAdditional Notes\nAdvice: SYNTH rest\nAdvice: SYNTH sleep\nAdvice: SYNTH fluids\nAdvice: SYNTH dust`);
    expect(offered()).toHaveLength(0);
  });

  it("a rule with no medicine's name asks whose it is", async () => {
    const text = `${CLEAN}\n\n2. [Unclear]\n- How often: As required`;
    open({ text: { bn: text, en: text } });
    await box();
    expect(screen.getByText(/It isn't clear which medicine this belongs to/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^The paper says this/ })).toBeNull();
  });

  it("through the mock's server: the confirmed medicine reaches the timeline", async () => {
    const { seen } = open({ text: { bn: CLEAN, en: CLEAN.replace("10/05/2018", "12/11/2026") } }); // a month the timeline does not fold
    await box();
    press("Save to patient history");
    await screen.findByRole("heading", { name: "What goes into the history" });
    screen.getAllByRole("checkbox").forEach((b) => fireEvent.click(b));
    press("They match, save");
    expect(await screen.findByText(/Confirmed\. The details are now on your timeline\./)).toBeTruthy();
    expect(confirmed(seen)).toBe(true);
    fireEvent.click(screen.getByRole("link", { name: "View timeline" }));
    expect((await screen.findAllByText(/Cap\. SYNTH-DRUG 20/)).length).toBeGreaterThan(0);
  });

  it("back to the text keeps it, and every tick is asked again after the next save", async () => {
    open({ text: { bn: CLEAN, en: CLEAN }, put: saved(FIELDS) });
    fireEvent.change(await box(), { target: { value: `${CLEAN} x` } });
    press("Save to patient history");
    fireEvent.click((await screen.findAllByRole("checkbox"))[0]);
    press("Back to the text");
    expect((await box()).value).toBe(`${CLEAN} x`);
    press("Save to patient history");
    expect((await screen.findAllByRole("checkbox") as HTMLInputElement[]).some((b) => b.checked)).toBe(false);
  });

  it("says so when no medicine was found, and keeps a refusal of the confirm on the page", async () => {
    const { seen } = open({ text: { bn: CLEAN, en: CLEAN }, put: saved({ ...FIELDS, medications: [] }) });
    await box();
    press("Save to patient history");
    expect(await screen.findByText(/No medicine was found in this text/)).toBeTruthy();
    screen.getAllByRole("checkbox").forEach((b) => fireEvent.click(b));
    press("They match, save"); // the mock has no saved check: 422 review_required
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(confirmed(seen)).toBe(true);
    expect(screen.queryByText(/Confirmed\./)).toBeNull();
  });

  it("with no date it can not go on; a button writes the date line to fill in", async () => {
    open({ text: { bn: CLEAN, en: CLEAN }, put: saved({ ...FIELDS, prescription_date: null }, 0) });
    const text = await box();
    press("Save to patient history");
    expect((await screen.findByRole("alert")).textContent).toMatch(/No date was found/);
    expect(screen.queryByRole("heading", { name: "What goes into the history" })).toBeNull();
    press("Write the date");
    expect(text.value).toBe(`Date: \n\n${CLEAN}`);
  });

  it("with several dates the code picks none: the patient keeps the one of the paper", async () => {
    open({ text: { bn: CLEAN, en: CLEAN }, put: saved({ ...FIELDS, prescription_date: null }, 3) });
    await box();
    press("Save to patient history");
    expect((await screen.findByRole("alert")).textContent).toMatch(/There are 3 dates/);
    expect(screen.queryByRole("heading", { name: "What goes into the history" })).toBeNull();
  });

  it("the verified state shows the checked text, read-only, and says it is not a doctor's approval", async () => {
    open({}, "en", "d-verified");
    const heading = await screen.findByRole("heading", { name: "What you checked" });
    expect(heading.closest("section")!.querySelector(".paper-text")!.textContent).toBe(EN);
    expect(screen.getByText(/This is not a doctor's approval/)).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /Reprocess|Clear|Save/ })).toBeNull();
    expect(await axeViolations(document.body)).toEqual([]);
  });
});

describe("who read it, and what helps when little was read", () => {
  it("says that an outside AI can help and where to allow it, when nothing or no medicine was found", async () => {
    open({ reading: null });
    const note = await screen.findByText(/If you allow it, an outside AI/);
    expect(note.getAttribute("role")).toBe("note");
    expect(within(note).getByRole("link").getAttribute("href")).toBe("/patient/consent?tab=past");
    cleanup();
    open({ more: { cloud_ai: { opted_in: true, available: true, can_reread: true } }, reading: { items: [ITEMS[0]] } });
    expect(await screen.findByText(/The outside AI couldn't read this paper/)).toBeTruthy();
    cleanup();
    open(); // a medicine was read
    await box();
    expect(screen.queryByText(/outside AI couldn't|If you allow it/)).toBeNull();
  });

  it("two readers: says in how many places they differ", async () => {
    open({ reading: { second: { state: "compared", differences: 2 }, lines: LINES }, provider: "on_server+synthetic" });
    expect(await screen.findByText(/They differ in 2 places/)).toBeTruthy();
  });

  it("shows the text as read, with the letters' certainty kept apart from whether the information is right", async () => {
    open({ reading: { lines: LINES }, provider: "on_server" });
    expect(await screen.findByText(/The photo was not sent anywhere else/)).toBeTruthy();
    expect(screen.getByText("The text as read from the paper (2 lines)")).toBeTruthy();
    expect(screen.getByText("91% sure of the letters")).toBeTruthy();
    expect(screen.getByText("certainty not known")).toBeTruthy(); // never a made-up number
    expect(screen.getByText(/It does not say whether the information is right/)).toBeTruthy();
  });

  it.each([["ProviderError:status_429", /its limit is used up/], ["ProviderError:status_403", /the service refused/],
    ["ProviderError:too_slow", /did not answer in time/], ["ReadingInvalid:no_pages", /gave no usable answer/]])(
    "says why the second reader failed (%s) and never claims two readings", async (reason, words) => {
      open({ reading: { second: { state: "failed", reason }, lines: LINES }, provider: "on_server" });
      expect((await screen.findByText(words)).textContent).toMatch("only our own server's reading");
      expect(screen.queryByText(/The photo was not sent/)).toBeNull();
    });

  it("photos already in the record are pointed out, with the way to the earlier document", async () => {
    open({ more: { duplicate_of: "d-verified" } });
    expect((await screen.findByRole("link", { name: "See the earlier one" })).getAttribute("href")).toBe("/patient/documents/d-verified");
  });

  it("keeps checking a slow reading past two minutes and shows it without a click", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { now } = open({ status: "extracting" });
      await screen.findByRole("button", { name: "Check again" });
      await act(() => vi.advanceTimersByTimeAsync(150_000));
      expect(screen.queryByRole("textbox")).toBeNull();
      now.status = undefined;
      await act(() => vi.advanceTimersByTimeAsync(3500));
      expect((await box()).value).toBe(EN);
    } finally { vi.useRealTimers(); }
  });
});
