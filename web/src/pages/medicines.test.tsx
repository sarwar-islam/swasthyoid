import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ApiRequest, Transport } from "../api/client";
import { mockTransport } from "../api/mock";
import { axeViolations, renderApp } from "../test-utils";

// "Know your medicine" (2026-12-23): general facts from public sources. In-memory mock with made-up products only.
afterEach(() => { cleanup(); localStorage.clear(); });

function open(path: string, lang: "bn" | "en" = "en", fail?: (r: ApiRequest) => boolean) {
  const inner = mockTransport();
  const seen: ApiRequest[] = [];
  const transport: Transport = (r) => {
    seen.push(r);
    return fail?.(r) ? Promise.resolve({ status: 503, body: { code: "medicine_source_unavailable", message: "down" } }) : inner(r);
  };
  return { seen, ...renderApp(path, { lang, signedIn: true, transport }) };
}
const search = async (name: string) => {
  fireEvent.change(await screen.findByLabelText("Medicine name (in English)"), { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
};

describe("know your medicine", () => {
  it("is reached from primary care, asks nothing by itself, and warns before anything else", async () => {
    const { seen } = open("/patient/care");
    fireEvent.click(await screen.findByRole("link", { name: /Know your medicine/ }));
    expect(await screen.findByText(/Do not start, stop or change a medicine without asking your doctor/)).toBeTruthy();
    expect(seen.some((r) => r.path.startsWith("/medicines"))).toBe(false);
  });

  it("lists every matching product and explains only the one that is opened, with its source", async () => {
    const { seen, container } = open("/patient/medicines");
    await search("synth-drug");
    const cards = within(await screen.findByRole("region", { name: "Matching medicines" })).getAllByRole("listitem");
    expect(cards.map((c) => within(c).getByRole("heading").textContent)).toEqual([
      "SYNTH-DRUG-003 · Tablet · 500 mg", "SYNTH-DRUG-003 · Syrup · 120 mg/5 ml", "SYNTH-DRUG-004 · Tablet · 500 mg + 65 mg"]);
    expect(seen.some((r) => r.path === "/medicines/about")).toBe(false);

    fireEvent.click(within(cards[2]).getByRole("button", { name: "What it is used for" }));
    const known = await within(cards[2]).findByRole("region", { name: "Synthol" });
    expect(within(known).getByText(/SYNTHETIC TEXT/).getAttribute("lang")).toBe("en");
    expect(within(known).getByRole("link", { name: /MedlinePlus/ }).getAttribute("href")).toMatch(/^https:\/\/medlineplus\.gov\//);
    expect(within(within(cards[2]).getByRole("region", { name: "Othersynth" })).getByText(/no description for this ingredient/)).toBeTruthy();
    expect(within(cards[2]).queryByRole("button", { name: "More medicines with this ingredient" })).toBeNull(); // two ingredients
    expect(await axeViolations(container)).toEqual([]);

    fireEvent.click(within(cards[0]).getByRole("button", { name: "More medicines with this ingredient" }));
    expect((screen.getByLabelText("Medicine name (in English)") as HTMLInputElement).value).toBe("Synthol");
    expect(within(await screen.findByRole("region", { name: "Matching medicines" })).getAllByRole("listitem").length).toBe(3);
  });

  it("opens from a timeline medicine with its name searched, and never puts the name in an address", async () => {
    const { seen } = open("/patient/timeline");
    const card = (await screen.findByRole("heading", { name: "SYNTH-DRUG-003" })).closest("article") as HTMLElement;
    const link = within(card).getByRole("link", { name: "What is this medicine?" });
    expect(link.getAttribute("href")).toBe("/patient/medicines");
    fireEvent.click(link);
    expect((await screen.findAllByRole("heading", { name: /SYNTH-DRUG-003 · / })).length).toBe(2);
    expect(seen.filter((r) => r.path.startsWith("/medicines")).map((r) => [r.method, r.path, r.body]))
      .toEqual([["POST", "/medicines/search", { query: "SYNTH-DRUG-003" }]]);
  });

  it("says when nothing is found, and when the source is down it says so and can be asked again", async () => {
    let down = false;
    open("/patient/medicines", "en", (r) => down && r.path === "/medicines/search");
    await search("nothing-like-it");
    expect(await screen.findByText(/No registered medicine was found/)).toBeTruthy();
    down = true;
    await search("synth-drug-003");
    expect((await screen.findByRole("alert")).textContent).toContain("The medicine source is not answering now");
    down = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("region", { name: "Matching medicines" })).toBeTruthy();
  });

  it("is in Bangla, with the warning", async () => {
    open("/patient/medicines", "bn");
    expect(await screen.findByRole("heading", { level: 1, name: "ওষুধ চিনুন" })).toBeTruthy();
    expect(screen.getByText(/এটি সাধারণ তথ্য, পরামর্শ নয়/)).toBeTruthy();
  });
});
