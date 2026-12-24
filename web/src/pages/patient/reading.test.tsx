import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockTransport } from "../../api/mock";
import type { ApiRequest, Transport } from "../../api/client";
import type { DocumentView, ExtractionResponse, Reading, ReadingItem } from "../../api/types";
import { axeViolations, renderApp } from "../../test-utils";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const attr = (original_text: string | null, status = original_text ? "present" : "not_mentioned") => ({ original_text, normalized: null, status });
const ITEMS: ReadingItem[] = [
  { id: "i1", category: "date", label: "Date", original_text: "10/05/2018", normalized: "2018-05-10", status: "present",
    source: { page: 1, box: null }, attributes: {} },
  { id: "i2", category: "doctor", label: "Doctor", original_text: "Dr. SYNTH Prescriber", normalized: null, status: "present",
    source: { page: 1, box: null }, attributes: {} },
  { id: "i3", category: "medication", label: "Cap. SYNTH-DRUG 20", original_text: "Cap. SYNTH-DRUG 20 ১+০+১", normalized: null,
    status: "present", source: { page: 2, box: [0.1, 0.2, 0.6, 0.3] },
    attributes: { dose: attr("১+০+১"), frequency: attr(null), duration: attr(null), route: attr(null), timing: attr("খাওয়ার আগে"),
                  food_instruction: attr("?", "illegible"), special_instruction: attr(null) } as ReadingItem["attributes"] },
  { id: "i4", category: "vaccination", label: "BCG", original_text: "BCG given", normalized: null, status: "ambiguous",
    source: { page: 1, box: null }, attributes: {} },
];
const PAGE = { content_type: "image/png", size_bytes: 1, sha256: "0".repeat(64), quality_warnings: [] };

/** The mock, with an AI reading (two pages) on a document, recording every request. */
function withReading(review: ReadingItem[] | null = null, path = "/documents/d-review", items: ReadingItem[] = ITEMS, more: Partial<ExtractionResponse> = {},
  extra: Partial<Reading> = {}, provider = "synthetic") {
  const inner = mockTransport();
  const seen: ApiRequest[] = [];
  const transport: Transport = async (r) => {
    seen.push(r);
    const res = await inner(r);
    if (r.method === "GET" && r.path === path) {
      return { ...res, body: { ...(res.body as DocumentView), images: [{ n: 1, ...PAGE }, { n: 2, ...PAGE }] } };
    }
    if (r.method !== "GET" || r.path !== `${path}/extraction`) return res;
    return { ...res, body: { ...(res.body as object), reading_review: review && { items: review }, ...more,
      reading: { version: 3, provider, model: "synthetic/model:free", created_at: "2026-12-17T00:00:00Z",
        reading: { version: "reading/1", items, dropped: [], stripped: [],
          summary: { bn: "১০/০৫/২০১৮ তারিখের প্রেসক্রিপশন, একটি ওষুধ।", en: "Prescription of 10/05/2018 with one medicine." }, ...extra } } } };
  };
  return { transport, seen };
}
const open = (lang: "en" | "bn" = "en") => {
  const t = withReading();
  renderApp("/patient/documents/d-review", { lang, signedIn: true, transport: t.transport });
  return t;
};
const card = (name: string) => screen.getByRole("article", { name });
const numberTicks = (within_: HTMLElement) => within(within_).queryAllByRole("checkbox", { name: /^Same on the paper:/ }) as HTMLInputElement[];
const tickAll = () => {
  for (const box of numberTicks(document.body)) if (!box.checked) fireEvent.click(box); // a medicine's numbers come first
  for (const box of screen.getAllByRole("checkbox", { name: "I checked this against the photo" }))
    if (!(box as HTMLInputElement).checked) fireEvent.click(box);
};

describe("the reading verification screen (docs/PRESCRIPTION_READING_PLAN.md 7)", () => {
  it("shows the summary with its version and limits, a header, and compact cards of only what was found", async () => {
    open();
    expect(await screen.findByText("Prescription of 10/05/2018 with one medicine.")).toBeTruthy();
    expect(screen.getByText(/AI-generated · Version 3 · Not a medical diagnosis/)).toBeTruthy();
    expect(screen.getByText(/10\/05\/2018 · Dr\. SYNTH Prescriber/).textContent).toMatch("not checked yet");
    expect(screen.getByRole("heading", { name: "Medicines" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Other" })).toBeTruthy(); // an unknown category is kept, under Other
    expect(screen.queryByRole("heading", { name: "Diagnosis" })).toBeNull(); // nothing written, no card
    expect(screen.queryByLabelText("Doctor's name")).toBeNull(); // not the fixed-field form
    expect(screen.queryByRole("textbox", { name: "Dose" })).toBeNull(); // a card, not a form, until Edit
    const med = card("Cap. SYNTH-DRUG 20");
    expect(within(med).getByText("Unclear · look closely")).toBeTruthy(); // one attribute cannot be read
    expect(within(card("Doctor")).getByText("Needs review")).toBeTruthy();
    expect(within(med).getByText("১+০+১")).toBeTruthy();
    expect(within(med).getAllByText("Not mentioned")).toHaveLength(5); // never "No"
    expect(within(med).queryByText(/^No$/)).toBeNull();
    expect(within(med).getByText("Can't be read")).toBeTruthy();
    expect(within(card("BCG")).getAllByText(/Unclear/).length).toBeGreaterThan(0);
    expect(screen.getByText(/It is not a doctor's approval/)).toBeTruthy();
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("tap-to-verify shows the item's page and marks it; the viewer pages, zooms and rotates", async () => {
    open();
    expect(await screen.findByText("Page 1 of 2")).toBeTruthy();
    fireEvent.click(within(card("Cap. SYNTH-DRUG 20")).getByRole("button", { name: "See page 2" }));
    expect(screen.getByText("Page 2 of 2")).toBeTruthy();
    expect(screen.getByText("Marked page: Cap. SYNTH-DRUG 20")).toBeTruthy();
    const page = document.querySelector(".viewer-page")!;
    expect(page.classList.contains("focused") && page.getAttribute("data-page")).toBe("2");
    expect(document.querySelector(".viewer-box")).toBeTruthy(); // the AI gave a box for this item
    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));
    expect(screen.getByText("Page 1 of 2")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    fireEvent.click(screen.getByRole("button", { name: "Rotate the photo" }));
    expect((document.querySelector(".viewer-page") as HTMLElement).style.cssText).toMatch(/width: 150%.*rotate\(90deg\)/);
  });

  it("brings the marked place into the small photo frame once per item, so a tick never moves a photo the patient moved", async () => {
    const rect = (top: number, height: number) => ({ top, height, left: 0, width: 100 }) as DOMRect;
    const spy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return this.classList.contains("viewer-box") ? rect(500, 20) : rect(100, 200);
    });
    try {
      open();
      const drug = await screen.findByRole("article", { name: "Cap. SYNTH-DRUG 20" });
      fireEvent.click(drug);
      const frame = document.querySelector(".viewer-frame")!;
      expect(frame.scrollTop).toBe(310); // the box's middle (510) comes to the frame's middle (200)
      frame.scrollTop = 40; // the patient looks elsewhere on the page
      fireEvent.click(numberTicks(drug)[0]);
      expect(frame.scrollTop).toBe(40);
    } finally {
      spy.mockRestore();
    }
  });

  it("without an AI reading the form has the same photo viewer, with no page buttons for a single page", async () => {
    renderApp("/patient/documents/d-review", { lang: "en", signedIn: true });
    expect(await screen.findByRole("button", { name: "Zoom in" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Check against the photo" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Next page" })).toBeNull();
  });

  it("confirm stays off until every item is ticked, then sends the edited items with their ids and confirms", async () => {
    const { seen } = open();
    const confirm = await screen.findByRole("button", { name: "All correct, confirm" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("4 items still to check")).toBeTruthy();
    const med = card("Cap. SYNTH-DRUG 20");
    fireEvent.click(within(med).getByRole("button", { name: "Edit" }));
    fireEvent.change(within(med).getByLabelText("How long"), { target: { value: "০১ মাস" } }); // typed in: now written
    expect((within(med).getByLabelText("How long: status") as HTMLSelectElement).value).toBe("present");
    fireEvent.click(within(med).getByRole("button", { name: "Done editing" }));
    expect(within(card("Cap. SYNTH-DRUG 20")).getByText("০১ মাস")).toBeTruthy();
    fireEvent.click(within(card("BCG")).getByRole("button", { name: "Delete this item" }));
    tickAll();
    expect(within(card("Cap. SYNTH-DRUG 20")).getByText("Checked by you")).toBeTruthy();
    expect((confirm as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(seen.some((r) => r.method === "POST" && r.path === "/documents/d-review/confirm")).toBe(true));
    const put = seen.find((r) => r.method === "PUT" && r.path === "/documents/d-review/review")!;
    const sent = (put.body as { reading: { items: Array<Record<string, unknown>> } }).reading.items;
    expect(sent.map((i) => i.id)).toEqual(["i1", "i2", "i3"]); // ids kept: the server records what changed per item
    expect(sent.every((i) => !("checked" in i) && !("ticks" in i))).toBe(true);
    expect((sent[2].attributes as Record<string, { original_text: string }>).duration.original_text).toBe("০১ মাস");
    expect(await screen.findByText(/Confirmed\. The details are now on your timeline\./)).toBeTruthy();
  });

  it("a medicine can be ticked only after each of its numbers is matched with the paper, and again when one changes", async () => {
    const med: ReadingItem = { ...ITEMS[2], attributes: { ...ITEMS[2].attributes, duration: attr("০৯ দিন"), frequency: attr("daily"),
      food_instruction: attr("খাওয়ার ৩০মি. আগে") } as ReadingItem["attributes"] };
    const t = withReading(null, "/documents/d-review", [ITEMS[0], med]);
    renderApp("/patient/documents/d-review", { lang: "en", signedIn: true, transport: t.transport });
    const here = await screen.findByRole("article", { name: "Cap. SYNTH-DRUG 20" });
    const whole = () => within(here).getByRole("checkbox", { name: "I checked this against the photo" }) as HTMLInputElement;
    expect(numberTicks(here).map((b) => b.getAttribute("aria-label"))) // dose, quantity, how often and how long; only where a number is written
      .toEqual(["Same on the paper: Dose ১+০+১", "Same on the paper: How long ০৯ দিন"]);
    expect(whole().disabled).toBe(true);
    expect(within(here).getByText("First match each number with the paper: 2 left")).toBeTruthy();
    expect(numberTicks(card("Date"))).toEqual([]); // only medicines ask number by number
    numberTicks(here).forEach((b) => fireEvent.click(b));
    expect(within(here).queryByText(/First match each number/)).toBeNull();
    fireEvent.click(whole());
    expect(within(here).getByText("Checked by you")).toBeTruthy();
    fireEvent.click(within(here).getByRole("button", { name: "Edit" }));
    fireEvent.change(within(here).getByLabelText("How long"), { target: { value: "০৭ দিন" } });
    fireEvent.click(within(here).getByRole("button", { name: "Done editing" }));
    expect(numberTicks(here).map((b) => b.checked)).toEqual([true, false]); // only the changed number is asked again
    expect(whole().checked || whole().disabled === false).toBe(false);
    tickAll();
    expect((screen.getByRole("button", { name: "All correct, confirm" }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(numberTicks(here)[0]); // taking a number's tick back takes the medicine's back too
    expect(whole().checked).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(whole().checked).toBe(true);
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("a review saved before comes back with its numbers ticked", async () => {
    const t = withReading([ITEMS[0], ITEMS[2]]);
    renderApp("/patient/documents/d-review", { lang: "en", signedIn: true, transport: t.transport });
    await screen.findByRole("article", { name: "Cap. SYNTH-DRUG 20" });
    expect(numberTicks(document.body).map((b) => b.checked)).toEqual([true]);
    expect((screen.getByRole("button", { name: "All correct, confirm" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("undo brings back a deleted item; a changed item shows what the AI read", async () => {
    open();
    fireEvent.click(within(await screen.findByRole("article", { name: "BCG" })).getByRole("button", { name: "Delete this item" }));
    expect(screen.queryByRole("article", { name: "BCG" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(card("BCG")).toBeTruthy();
    fireEvent.click(within(card("Doctor")).getByRole("button", { name: "Edit" }));
    fireEvent.change(within(card("Doctor")).getByLabelText("As written on the paper"), { target: { value: "Dr. SYNTH Other" } });
    expect(within(card("Doctor")).getByText("The AI read: Dr. SYNTH Prescriber")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo" })); // the whole edit is one step
    expect(within(card("Doctor")).getByText("Dr. SYNTH Prescriber")).toBeTruthy();
  });

  it("the patient can add an item the AI missed", async () => {
    const { seen } = open();
    fireEvent.change(await screen.findByLabelText("Kind of item"), { target: { value: "allergy" } });
    fireEvent.click(screen.getByRole("button", { name: "Add an item" }));
    const added = card("Allergy");
    expect(within(added).getByText("Added by you")).toBeTruthy();
    fireEvent.change(within(added).getByLabelText("As written on the paper"), { target: { value: "SYNTH-ALLERGEN" } });
    tickAll();
    fireEvent.click(screen.getByRole("button", { name: "All correct, confirm" }));
    await waitFor(() => expect(seen.some((r) => r.method === "PUT")).toBe(true));
    const sent = (seen.find((r) => r.method === "PUT")!.body as { reading: { items: ReadingItem[] } }).reading.items;
    expect(sent.at(-1)).toMatchObject({ category: "allergy", original_text: "SYNTH-ALLERGEN", status: "present" });
    expect(sent.at(-1)!.id).toMatch(/^new-\d+$/);
  });

  it("filters by medicines or what needs review, and searches", async () => {
    open();
    await screen.findByRole("article", { name: "BCG" });
    fireEvent.click(screen.getByRole("button", { name: "Medicines" }));
    expect(screen.getAllByRole("article").map((a) => a.getAttribute("aria-labelledby"))).toEqual(["h-i3"]);
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    fireEvent.click(within(card("Date")).getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Needs review" }));
    expect(screen.queryByRole("article", { name: "Date" })).toBeNull(); // checked and clear: nothing to review
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    fireEvent.change(screen.getByRole("searchbox", { name: "Search the items" }), { target: { value: "bcg" } });
    expect(screen.getAllByRole("article")).toHaveLength(1);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "nothing like this" } });
    expect(screen.getByText("No items match.")).toBeTruthy();
  });

  it("with no reading, the page says the AI reading is off and where to turn it on; the field check stays", async () => {
    renderApp("/patient/documents/d-review", { lang: "en", signedIn: true });
    const note = await screen.findByText(/AI reading is off/);
    expect(note.getAttribute("role")).toBe("note");
    expect(within(note).getByRole("link", { name: "Go to the consent page" }).getAttribute("href")).toBe("/patient/consent?tab=past");
    expect(await screen.findByLabelText("Doctor's name")).toBeTruthy();
  });

  it("after a failed AI reading the patient can ask for another; the button shows only when the server allows it", async () => {
    const start = (can_reread: boolean) => {
      const inner = mockTransport();
      const seen: ApiRequest[] = [];
      const transport: Transport = async (r) => {
        seen.push(r);
        if (r.method === "POST" && r.path.endsWith("/retry-extraction")) {
          can_reread = false;
          return { status: 200, body: { document_id: "d-review", status: "extracting" } };
        }
        const res = await inner(r);
        if (r.path === "/documents/d-review" && seen.some((s) => s.method === "POST")) return { ...res, body: { ...(res.body as DocumentView), status: "extracting" } };
        return r.path !== "/documents/d-review/extraction" ? res
          : { ...res, body: { ...(res.body as object), cloud_ai: { opted_in: true, available: true, can_reread } } };
      };
      renderApp("/patient/documents/d-review", { lang: "en", signedIn: true, transport });
      return seen;
    };
    start(false);
    expect(await screen.findByText(/The AI did not or could not read this document/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Read again with AI" })).toBeNull();
    cleanup();
    const seen = start(true);
    const again = await screen.findByRole("button", { name: "Read again with AI" });
    expect(screen.getByText(/Anything you typed below will be lost/).id).toBe(again.getAttribute("aria-describedby"));
    expect(await axeViolations(document.body)).toEqual([]);
    fireEvent.click(again);
    expect(await screen.findByText(/The document is being read/)).toBeTruthy();
    expect(seen.filter((r) => r.method === "POST").map((r) => r.path)).toEqual(["/documents/d-review/retry-extraction"]);
  });

  it("the verified state shows what the patient checked, read-only, and says it is not a doctor's approval", async () => {
    const t = withReading([ITEMS[0], ITEMS[2]], "/documents/d-verified");
    renderApp("/patient/documents/d-verified", { lang: "en", signedIn: true, transport: t.transport });
    expect(await screen.findByRole("heading", { name: "What you checked" })).toBeTruthy();
    expect(screen.getByText(/This is not a doctor's approval/)).toBeTruthy();
    expect(screen.getAllByRole("article")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("with several dates the code picks none: the page warns and confirm waits until one date is left", async () => {
    const date = (id: string, text: string): ReadingItem => ({ ...ITEMS[0], id, label: text, original_text: text, normalized: null });
    const t = withReading(null, "/documents/d-review", [date("d1", "1 NOV 71"), date("d2", "23 JAN 99"), date("d3", "12/02"), ITEMS[1]]);
    renderApp("/patient/documents/d-review", { lang: "en", signedIn: true, transport: t.transport });
    expect((await screen.findByText(/3 dates were found/)).getAttribute("role")).toBe("note");
    expect(screen.queryByText(/1 NOV 71 ·/)).toBeNull(); // the header shows no date while there are several
    tickAll();
    const confirm = screen.getByRole("button", { name: "All correct, confirm" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(within(card("1 NOV 71")).getByRole("button", { name: "Delete this item" }));
    fireEvent.click(within(card("12/02")).getByRole("button", { name: "Delete this item" }));
    expect(screen.queryByText(/dates were found/)).toBeNull();
    expect(screen.getByText(/23 JAN 99 · Dr\. SYNTH Prescriber/)).toBeTruthy();
    expect(confirm.disabled).toBe(false);
  });

  it("shows a supplied quantity apart from the dose", async () => {
    const t = withReading(null, "/documents/d-review", [ITEMS[0], { ...ITEMS[2], attributes: { ...ITEMS[2].attributes, dose: attr(null), quantity: attr("15 ml") } as ReadingItem["attributes"] }]);
    renderApp("/patient/documents/d-review", { lang: "en", signedIn: true, transport: t.transport });
    await screen.findByText("Total quantity (not the dose)");
    const facts = [...card("Cap. SYNTH-DRUG 20").querySelectorAll(".item-attrs > div")].map((d) => d.textContent);
    expect(facts).toContainEqual(expect.stringMatching(/^Total quantity \(not the dose\)15 ml/));
    expect(facts).toContainEqual(expect.stringMatching(/^DoseNot mentioned/));
  });

  it("keeps checking a slow reading past two minutes and shows it without a click", async () => {
    const t = withReading();
    let reading = true;
    const transport: Transport = async (r) => {
      const res = await t.transport(r);
      return reading && r.method === "GET" && r.path === "/documents/d-review"
        ? { ...res, body: { ...(res.body as DocumentView), status: "extracting" } } : res;
    };
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      renderApp("/patient/documents/d-review", { lang: "en", signedIn: true, transport });
      await screen.findByRole("button", { name: "Check again" });
      await act(() => vi.advanceTimersByTimeAsync(150_000));
      reading = false;
      await act(() => vi.advanceTimersByTimeAsync(3500));
      expect(await screen.findByText("Total quantity (not the dose)")).toBeTruthy();
    } finally { vi.useRealTimers(); }
  });

  it("with no date the page asks for one and confirm waits", async () => {
    const t = withReading(null, "/documents/d-review", [ITEMS[1]]);
    renderApp("/patient/documents/d-review", { lang: "en", signedIn: true, transport: t.transport });
    expect(await screen.findByText(/No document date was found/)).toBeTruthy();
    tickAll();
    expect((screen.getByRole("button", { name: "All correct, confirm" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("is in Bangla for a Bangla reader", async () => {
    open("bn");
    expect(await screen.findByRole("heading", { name: "AI-এর পড়া মিলিয়ে দেখুন" })).toBeTruthy();
    expect(screen.getByText("১০/০৫/২০১৮ তারিখের প্রেসক্রিপশন, একটি ওষুধ।")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "ওষুধ" })).toBeTruthy();
    expect(screen.getByText("পাতা ১/২")).toBeTruthy();
    expect(within(screen.getByRole("article", { name: "Cap. SYNTH-DRUG 20" })).getAllByText("উল্লেখ নেই")).toHaveLength(5);
  });
});

describe("two readers of one prescription (DECISIONS Q5b)", () => {
  const MED: ReadingItem = { ...ITEMS[2], label: "Tab. SYNTH 500 mg", original_text: "Tab. SYNTH 500 mg", status: "conflicting", second: "Tab. SYNTH 50 mg",
    attributes: { frequency: attr("১+০+১"), duration: { ...attr("৭ দিন", "conflicting"), second: "১ দিন" },
      dose: { ...attr(null, "conflicting"), second: "২ চামচ" } } as ReadingItem["attributes"] };
  const LINES = [{ page: 1, text: "Tab. SYNTH 500 mg", confidence: 0.914, box: null }, { page: 1, text: "১+০+১ ৭ দিন", confidence: null, box: null }];
  const show = (items: ReadingItem[], extra: Partial<Reading>, provider = "on_server+synthetic", more: Partial<ExtractionResponse> = {}) => {
    const t = withReading(null, "/documents/d-review", items, more, extra, provider);
    renderApp("/patient/documents/d-review", { lang: "en", signedIn: true, transport: t.transport });
    return t;
  };
  const whole = (at: HTMLElement) => within(at).getByRole("checkbox", { name: "I checked this against the photo" }) as HTMLInputElement;

  it("shows both texts as equal choices and lets nothing be ticked until the patient settles each difference", async () => {
    const { seen } = show([ITEMS[0], MED], { second: { state: "compared", differences: 3 }, lines: LINES });
    expect(await screen.findByText(/They differ in 3 places/)).toBeTruthy();
    let med = card("Tab. SYNTH 500 mg");
    expect(within(med).getByText("First settle where the two readers differ: 3 left")).toBeTruthy();
    expect(whole(med).disabled).toBe(true);
    expect(numberTicks(med).map((b) => b.getAttribute("aria-label"))).toEqual(["Same on the paper: How often ১+০+১"]); // a disputed number has no tick
    expect(await axeViolations(document.body)).toEqual([]);
    const choice = (name: string) => within(within(med).getByRole("group", { name: `${name}: what the two readers read` }));
    expect(choice("How long").getAllByRole("button").map((b) => b.textContent)).toEqual(["৭ দিন", "১ দিন"]);
    fireEvent.click(choice("How long").getByRole("button", { name: "৭ দিন" }));
    fireEvent.click(choice("Dose").getByRole("button", { name: "Nothing written" }));
    fireEvent.click(choice("Name").getByRole("button", { name: "Tab. SYNTH 50 mg" }));
    med = card("Tab. SYNTH 50 mg");
    expect(within(med).queryByRole("group")).toBeNull();
    expect(within(med).getByText("First match each number with the paper: 1 left")).toBeTruthy(); // a number chosen against the paper is matched
    tickAll();
    fireEvent.click(screen.getByRole("button", { name: "All correct, confirm" }));
    await waitFor(() => expect(seen.some((r) => r.method === "PUT")).toBe(true));
    const sent = JSON.parse(JSON.stringify((seen.find((r) => r.method === "PUT")!.body as { reading: { items: ReadingItem[] } }).reading.items[1])) as ReadingItem;
    expect([sent.label, sent.original_text, sent.status]).toEqual(["Tab. SYNTH 50 mg", "Tab. SYNTH 50 mg", "present"]);
    expect([sent.attributes.duration.original_text, sent.attributes.dose.original_text]).toEqual(["৭ দিন", null]);
    expect(JSON.stringify(sent)).not.toMatch("second");
  });

  it("typing the right text settles a difference too, and a medicine only one reader found is asked about", async () => {
    show([ITEMS[0], { ...MED, second: null, attributes: { duration: MED.attributes.duration } }], {});
    const med = await screen.findByRole("article", { name: "Tab. SYNTH 500 mg" });
    expect(within(med).getByText(/Only one of the two readers found this medicine/)).toBeTruthy();
    fireEvent.click(within(med).getByRole("button", { name: "It is on the paper" }));
    fireEvent.click(within(med).getByRole("button", { name: "Edit" }));
    fireEvent.change(within(med).getByLabelText("How long"), { target: { value: "১৭ দিন" } });
    fireEvent.click(within(med).getByRole("button", { name: "Done editing" }));
    expect(within(med).queryByText(/two readers/)).toBeNull();
    tickAll();
    expect(whole(med).checked).toBe(true);
  });

  it("shows the text as read, with the letters' certainty kept apart from whether the information is right", async () => {
    show([ITEMS[0]], { lines: LINES }, "on_server");
    expect(await screen.findByText(/The photo was not sent anywhere else/)).toBeTruthy();
    expect(screen.getByText("The text as read from the paper (2 lines)")).toBeTruthy();
    expect(screen.getByText("91% sure of the letters")).toBeTruthy();
    expect(screen.getByText("certainty not known")).toBeTruthy(); // never a made-up number
    expect(screen.getByText(/It does not say whether the information is right/)).toBeTruthy();
  });

  it.each([["ProviderError:status_429", /its limit is used up/], ["ProviderError:status_403", /the service refused/],
    ["ProviderError:too_slow", /did not answer in time/], ["ReadingInvalid:no_pages", /gave no usable answer/]])(
    "says why the second reader failed (%s) and never claims two readings", async (reason, words) => {
      show([ITEMS[0]], { second: { state: "failed", reason }, lines: LINES }, "on_server");
      expect((await screen.findByText(words)).textContent).toMatch("only our own server's reading");
      expect(screen.queryByText(/The photo was not sent/)).toBeNull();
    });

  it("photos already in the record are pointed out, with the way to the earlier document", async () => {
    show([ITEMS[0]], {}, "on_server", { duplicate_of: "d-verified" });
    expect((await screen.findByRole("link", { name: "See the earlier one" })).getAttribute("href")).toBe("/patient/documents/d-verified");
  });
});
