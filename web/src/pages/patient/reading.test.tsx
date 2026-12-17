import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { mockTransport } from "../../api/mock";
import type { ApiRequest, Transport } from "../../api/client";
import type { ReadingItem } from "../../api/types";
import { axeViolations, renderApp } from "../../test-utils";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const attr = (original_text: string | null) => ({ original_text, normalized: null, status: original_text ? "present" : "not_mentioned" });
const ITEMS: ReadingItem[] = [
  { id: "i1", category: "date", label: "Date", original_text: "10/05/2018", normalized: "2018-05-10", status: "present",
    source: { page: 1, box: null }, attributes: {} },
  { id: "i2", category: "medication", label: "Cap. SYNTH-DRUG 20", original_text: "Cap. SYNTH-DRUG 20 ১+০+১", normalized: null,
    status: "present", source: { page: 1, box: null },
    attributes: { dose: attr("১+০+১"), frequency: attr(null), duration: attr(null), route: attr(null), timing: attr("খাওয়ার আগে"),
                  food_instruction: attr(null), special_instruction: attr(null) } as ReadingItem["attributes"] },
  { id: "i3", category: "vaccination", label: "BCG", original_text: "BCG given", normalized: null, status: "ambiguous",
    source: { page: 1, box: null }, attributes: {} },
];

/** The mock, with an AI reading on the document in review, recording every request. */
function withReading() {
  const inner = mockTransport();
  const seen: ApiRequest[] = [];
  const transport: Transport = async (r) => {
    seen.push(r);
    const res = await inner(r);
    if (r.method !== "GET" || r.path !== "/documents/d-review/extraction") return res;
    return { ...res, body: { ...(res.body as object), reading: { version: 1, provider: "synthetic", model: "synthetic/model:free",
      created_at: "2026-12-17T00:00:00Z", reading: { version: "reading/1", items: ITEMS, dropped: [], stripped: [],
        summary: { bn: "১০/০৫/২০১৮ তারিখের প্রেসক্রিপশন, একটি ওষুধ।", en: "Prescription of 10/05/2018 with one medicine." } } } } };
  };
  return { transport, seen };
}

describe("M3 for a dynamic AI reading (DECISIONS Q5a)", () => {
  it("shows the summary as unchecked and only the items the AI found, grouped, with no empty boxes", async () => {
    renderApp("/patient/documents/d-review", { lang: "en", signedIn: true, transport: withReading().transport });
    expect(await screen.findByText("Prescription of 10/05/2018 with one medicine.")).toBeTruthy();
    expect(screen.getByText("AI summary (not checked)").closest("[role=note]")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Medicines" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Other" })).toBeTruthy(); // an unknown category is kept, shown under Other
    expect(screen.queryByRole("heading", { name: "Diagnosis" })).toBeNull(); // nothing written, no box
    expect(screen.queryByLabelText("Doctor's name")).toBeNull(); // the fixed-field form is not shown
    const med = screen.getByRole("group", { name: "Cap. SYNTH-DRUG 20" });
    expect((within(med).getByLabelText("Dose") as HTMLInputElement).value).toBe("১+০+১");
    expect((within(med).getByLabelText("How long") as HTMLInputElement).value).toBe("");
    expect((within(med).getByLabelText("How long: status") as HTMLSelectElement).value).toBe("not_mentioned");
    expect(within(med).getByRole("link", { name: "See page 1" }).getAttribute("href")).toBe("#page-1");
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("confirm stays off until every item is ticked, then sends the checked items and confirms", async () => {
    const { transport, seen } = withReading();
    renderApp("/patient/documents/d-review", { lang: "en", signedIn: true, transport });
    const confirm = await screen.findByRole("button", { name: "All correct, confirm" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText("3 items still to check")).toBeTruthy();
    const med = screen.getByRole("group", { name: "Cap. SYNTH-DRUG 20" });
    fireEvent.change(within(med).getByLabelText("How long"), { target: { value: "০১ মাস" } }); // typed in: now written
    expect((within(med).getByLabelText("How long: status") as HTMLSelectElement).value).toBe("present");
    fireEvent.click(within(screen.getByRole("group", { name: "BCG" })).getByRole("button", { name: "Delete this item" }));
    for (const box of screen.getAllByRole("checkbox", { name: "I checked this against the photo" })) fireEvent.click(box);
    expect((confirm as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => expect(seen.some((r) => r.method === "POST" && r.path === "/documents/d-review/confirm")).toBe(true));
    const put = seen.find((r) => r.method === "PUT" && r.path === "/documents/d-review/review")!;
    const sent = (put.body as { reading: { items: Array<Record<string, unknown>> } }).reading.items;
    expect(sent.map((i) => i.category)).toEqual(["date", "medication"]);
    expect(sent.every((i) => !("checked" in i))).toBe(true);
    expect((sent[1].attributes as Record<string, { original_text: string }>).duration.original_text).toBe("০১ মাস");
    expect(await screen.findByText(/Confirmed\. The details are now on your timeline\./)).toBeTruthy();
  });

  it("the patient can add an item the AI missed", async () => {
    const { transport, seen } = withReading();
    renderApp("/patient/documents/d-review", { lang: "en", signedIn: true, transport });
    fireEvent.change(await screen.findByLabelText("Kind of item"), { target: { value: "allergy" } });
    fireEvent.click(screen.getByRole("button", { name: "Add an item" }));
    const added = screen.getByRole("group", { name: "Allergy" });
    fireEvent.change(within(added).getByLabelText("As written on the paper"), { target: { value: "SYNTH-ALLERGEN" } });
    for (const box of screen.getAllByRole("checkbox", { name: "I checked this against the photo" }))
      if (!(box as HTMLInputElement).checked) fireEvent.click(box);
    fireEvent.click(screen.getByRole("button", { name: "All correct, confirm" }));
    await waitFor(() => expect(seen.some((r) => r.method === "PUT")).toBe(true));
    const sent = (seen.find((r) => r.method === "PUT")!.body as { reading: { items: ReadingItem[] } }).reading.items;
    expect(sent.at(-1)).toMatchObject({ category: "allergy", original_text: "SYNTH-ALLERGEN", status: "present" });
  });

  it("is in Bangla for a Bangla reader", async () => {
    renderApp("/patient/documents/d-review", { lang: "bn", signedIn: true, transport: withReading().transport });
    expect(await screen.findByRole("heading", { name: "AI-এর পড়া মিলিয়ে দেখুন" })).toBeTruthy();
    expect(screen.getByText("১০/০৫/২০১৮ তারিখের প্রেসক্রিপশন, একটি ওষুধ।")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "ওষুধ" })).toBeTruthy();
  });
});
