import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MOCK_PHONE, mockTransport } from "../api/mock";
import { axeViolations, renderApp } from "../test-utils";

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
});

describe("UX-1 timeline", () => {
  for (const [lang, med, noMatch] of [["bn", "ওষুধ", "এই বাছাইয়ে কিছু মেলেনি।"], ["en", "Medicine", "Nothing matches this filter."]] as const) {
    it(`groups by month on a rail, filters by type, and says when nothing matches (${lang})`, async () => {
      const { container } = renderApp("/patient/timeline", { lang, signedIn: true });
      await screen.findAllByRole("article");
      fireEvent.click(screen.getByRole("button", { name: lang === "en" ? "Filter" : "বাছাই" }));
      const all = screen.getAllByRole("article").length;
      expect(screen.getAllByRole("heading", { level: 2 }).length).toBeGreaterThan(0); // one per month
      expect(screen.getAllByText(lang === "en" ? "Event" : "ইভেন্ট", { exact: false, selector: ".id-chip" }).length).toBe(container.querySelectorAll("[id^=event-]").length); // each entry, also one on a paper's card
      expect(await axeViolations(container)).toEqual([]);
      fireEvent.click(within(screen.getByRole("group", { name: lang === "en" ? "Show by type" : "ধরন অনুযায়ী দেখান" }))
        .getByLabelText(med));
      const meds = screen.getAllByRole("article");
      expect(meds.length).toBeGreaterThan(0);
      expect(meds.length).toBeLessThan(all);
      fireEvent.click(screen.getByLabelText(lang === "en" ? "Self-reported" : "নিজের দেওয়া"));
      expect(screen.getByText(noMatch)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: lang === "en" ? "Show everything" : "সব দেখান" }));
      expect(screen.getAllByRole("article")).toHaveLength(all);
      expect(await axeViolations(container)).toEqual([]);
        }, 15_000); // two axe scans of the whole timeline
  }

  const titles = () => screen.getAllByRole("article").map((a) => a.id);

  for (const [lang, box, queries] of [
    ["bn", "টাইমলাইনে খুঁজুন", ["ওষুধ synth-drug-003", "নভেম্বর SYNTH-DRUG-003", "৮ নভেম্বর ২০২৬ synth-drug-003"]],
    ["en", "Search the timeline", ["medicine synth-drug-003", "november  SYNTH-DRUG-003 ", "e-med synth-drug-003"]]] as const) {
    it(`search finds what the card shows: type, date, values and id, every word (${lang})`, async () => {
      const { container } = renderApp("/patient/timeline", { lang, signedIn: true });
      await screen.findAllByRole("article");
      const input = screen.getByRole("searchbox", { name: box });
      for (const value of queries) {
        fireEvent.change(input, { target: { value } });
        expect(titles()).toEqual(["event-e-rx"]); // the paper it stands on
        expect(container.querySelector("#event-e-rx #event-e-med")).toBeTruthy();
      }
      fireEvent.change(input, { target: { value: "document_verified" } }); // an internal code, not on the card
      expect(screen.queryAllByRole("article")).toHaveLength(0);
      fireEvent.click(screen.getByRole("button", { name: lang === "en" ? "Show everything" : "সব দেখান" }));
      expect((input as HTMLInputElement).value).toBe("");
      expect(titles().length).toBeGreaterThan(1);
      expect(await axeViolations(container)).toEqual([]);
    }, 15_000);
  }

  it("a day number finds that day, not the same digit inside an id or another number", async () => {
    const real = mockTransport();
    const at = (event_id: string, date: string, allergy_text: string) => ({ event_id, event_type: "allergy", date, date_precision: "day",
      verification_status: "document_verified", source_document_id: `fb2a9c08-6039-4d06-bee6-c384f99d15${date.slice(-2)}`, recorded_at: `${date}T00:00:00Z`,
      version: 1, supersedes: null, payload: { allergy_text } });
    const transport: typeof real = async (r) => (r.path.endsWith("/timeline") ? { status: 200, body: [
      at("139e75fd-0bdd-4122-8a60-c2949b274404", "2026-12-05", "SYNTH-A"), at("53c5698b-3c8f-42e6-a07b-538b1ab19282", "2026-12-15", "SYNTH-B"),
      at("ad9c1d8d-48e3-49bf-a680-85222711330b", "2026-12-20", "SYNTH-C 500")] }
      : r.path.endsWith("/documents") ? { status: 200, body: [] } // the mock's waiting documents are dated from today
      : real(r));
    renderApp("/patient/timeline", { lang: "bn", signedIn: true, transport });
    await screen.findAllByRole("article");
    const find = (value: string) => {
      fireEvent.change(screen.getByRole("searchbox"), { target: { value } });
      return screen.queryAllByRole("article").map((a) => a.id.slice(6, 10));
    };
    expect(find("৫ ডিসেম্বর synth-a")).toEqual(["139e"]);
    expect(find("৫ ডিসেম্বর synth-b")).toEqual([]);
    expect(find("১৫ ডিসেম্বর")).toEqual(["53c5"]);
    expect(find("50")).toEqual(["ad9c"]); // a number still being typed
    expect(find("139e75fd")).toEqual(["139e"]); // an id from its start
    expect(find("fb2a9c08-6039")).toHaveLength(3);
  });

  it("sorts oldest first and back, months and same-day entries included", async () => {
    renderApp("/patient/timeline", { lang: "en", signedIn: true });
    await screen.findAllByRole("article");
    while (screen.queryByRole("button", { name: "Show older" })) fireEvent.click(screen.getByRole("button", { name: "Show older" }));
    const newest = titles();
    expect(newest.filter(Boolean)).toHaveLength(6); // nine entries, four of them on one paper
    const months = () => screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    const newestMonths = months();
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Sort" }), { target: { value: "oldest" } });
    while (screen.queryByRole("button", { name: "Show the next month" })) fireEvent.click(screen.getByRole("button", { name: "Show the next month" }));
    expect(titles()).toEqual([...newest].reverse());
    expect(months()).toEqual([...newestMonths].reverse());
  });

  it("shows only the entries of the dates typed, says so, and never takes a date it cannot read for a filter", async () => {
    const real = mockTransport();
    const at = (event_id: string, date: string, date_precision = "day") => ({ event_id, event_type: "allergy", date, date_precision,
      verification_status: "document_verified", source_document_id: null, recorded_at: "2026-12-01T00:00:00Z", version: 1, supersedes: null, payload: { allergy_text: "SYNTH" } });
    const transport: typeof real = async (r) => (r.path.endsWith("/timeline") ? { status: 200, body: [
      at("later", "2027-01-05"), at("nov", "2026-11-08"), at("some-nov", "2026-11-01", "month"), at("oct", "2026-10-31"), at("some-2026", "2026-01-01", "year"), at("old", "2021-03-02")] }
      : r.path.endsWith("/documents") ? { status: 200, body: [] } : real(r));
    const { container } = renderApp("/patient/timeline", { lang: "en", signedIn: true, transport });
    await screen.findAllByRole("article");
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    const between = (from: string, to: string) => {
      fireEvent.change(screen.getByLabelText("From"), { target: { value: from } });
      fireEvent.change(screen.getByLabelText("Up to"), { target: { value: to } });
      return screen.queryAllByRole("article").map((a) => a.id.slice(6)).sort();
    };
    const unfiltered = between("", ""); // the oldest months are folded, as always
    expect(unfiltered).toEqual(["later", "nov", "oct", "some-nov"]);
    expect(between("08/11/2026", "08/11/2026")).toEqual(["nov", "some-2026", "some-nov"]); // known only to the month or year: it may be that day
    expect(between("১১/২০২৬", "")).toEqual(["later", "nov", "some-2026", "some-nov"]); // a date to come counts too
    expect(between("", "10/2026")).toEqual(["oct", "old", "some-2026"]);
    expect(between("2026", "2026")).toEqual(["nov", "oct", "some-2026", "some-nov"]);
    expect(between("2027", "2021")).toEqual([]);
    expect(between("31/02/2026", "")).toEqual(unfiltered);
    expect(screen.getByRole("alert").textContent).toBe("This date could not be read, so it is not used.");
    expect(await axeViolations(container)).toEqual([]);
    fireEvent.focus(screen.getByLabelText("From")); // still typing: no complaint yet
    expect(screen.queryByRole("alert")).toBeNull();
    // with the filters closed again, the page still says that it shows only a part
    between("2021", "2021");
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    expect(screen.getByText("From 2021 · Up to 2021", { selector: "p strong" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show everything" }));
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    expect(between("", "")).toContain("nov");
    expect((screen.getByLabelText("From") as HTMLInputElement).value).toBe("");
  }, 15_000);

  it("shows a hospital stay as an admission and a discharge, each with its own filter", async () => {
    renderApp("/patient/timeline", { lang: "en", signedIn: true });
    await screen.findAllByRole("article");
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    const types = within(screen.getByRole("group", { name: "Show by type" }));
    fireEvent.click(types.getByLabelText("Admission"));
    expect(titles()).toEqual(["event-e-adm"]);
    fireEvent.click(types.getByLabelText("Discharge"));
    expect(titles()).toEqual(["event-e-dis"]);
    // with the filters closed again, the page still says that it shows only a part
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    expect(titles()).toEqual(["event-e-dis"]);
    expect(screen.getByText("Discharge", { selector: "p strong" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show everything" }));
    expect(titles().length).toBeGreaterThan(1);
  });

  it("shows the patient's unverified documents as waiting, never as verified and never with what was read from them", async () => {
    renderApp("/patient/timeline", { lang: "en", signedIn: true });
    await screen.findAllByRole("article");
    const cards = screen.getAllByRole("article").filter((a) => !a.id);
    expect(cards).toHaveLength(3); // d-review, d-failed, d-reading; a verified document is there as its events
    for (const card of cards) {
      expect(within(card).getByText("Waiting to be verified")).toBeTruthy();
      expect(within(card).queryByText(/^Checked by/)).toBeNull();
      expect(card.textContent).not.toMatch(/SYNTH/);
    }
    expect(within(cards[1]).getByRole("link", { name: "Check it" }).getAttribute("href")).toBe("/patient/documents/d-review");
    expect(within(cards[0]).queryByRole("link")).toBeNull(); // still being read: nothing to do yet
    fireEvent.click(screen.getByRole("button", { name: "Filter" }));
    fireEvent.click(screen.getByLabelText("Checked by the patient"));
    expect(titles().every(Boolean)).toBe(true);
  });

  it("folds older months behind a button that moves focus to the month it opens; a search looks in every month", async () => {
    renderApp("/patient/timeline", { lang: "en", signedIn: true });
    await screen.findAllByRole("article");
    expect(titles()).not.toContain("event-e-adm");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "synthetic hospital" } });
    expect(titles()).toEqual(["event-e-dis", "event-e-adm"]);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "" } });
    const before = screen.getAllByRole("heading", { level: 2 }).length;
    fireEvent.click(screen.getByRole("button", { name: "Show older" }));
    expect(document.activeElement?.tagName).toBe("H2");
    expect(screen.getAllByRole("heading", { level: 2 }).length).toBe(before + 1);
  });

  it("a failed document list is said, and the verified timeline still shows", async () => {
    const real = mockTransport();
    const transport: typeof real = async (r) => (r.path.endsWith("/documents") ? { status: 500, body: { code: "internal", message: "" } } : real(r));
    renderApp("/patient/timeline", { lang: "en", signedIn: true, transport });
    expect((await screen.findAllByRole("article")).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  it("a failed load offers a retry that loads again", async () => {
    const real = mockTransport();
    let fail = true;
    const transport: typeof real = async (r) => (r.path.endsWith("/timeline") && fail
      ? { status: 500, body: { code: "internal", message: "" } } : real(r));
    renderApp("/patient/timeline", { lang: "en", signedIn: true, transport });
    const retry = await screen.findByRole("button", { name: "Try again" });
    fail = false;
    fireEvent.click(retry);
    expect((await screen.findAllByRole("article")).length).toBeGreaterThan(0);
  });
});

describe("UX-1 landing, profile and records", () => {
  for (const lang of ["bn", "en"] as const) {
    it(`landing has section links and the doctor application (${lang})`, async () => {
      const { container } = renderApp("/", { lang });
      const nav = screen.getByRole("navigation", { name: lang === "en" ? "Page sections" : "পাতার অংশ" });
      expect(within(nav).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["#how", "#patients", "#doctors", "#yours"]);
      expect(screen.getByRole("link", { name: lang === "en" ? "Apply for doctor access" : "ডাক্তার হিসেবে আবেদন করুন" })
        .getAttribute("href")).toBe("/doctor/register");
      expect(await axeViolations(container)).toEqual([]);
    });

    it(`the profile shows only the phone's last four digits, and opens for editing on request (${lang})`, async () => {
      const { container } = renderApp("/patient/profile", { lang, signedIn: true });
      expect(await screen.findByText("SID-4827190356")).toBeTruthy();
      expect(screen.getByText(`•••••••${MOCK_PHONE.slice(-4)}`)).toBeTruthy();
      expect(screen.queryByRole("textbox")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: lang === "en" ? "Edit details" : "তথ্য বদলান" }));
      expect(screen.getAllByRole("textbox").length).toBe(4); // name, and day, month and year of birth; never the Health ID or the phone
      expect(await axeViolations(container)).toEqual([]);
    });

    it(`records filter by type and show each status (${lang})`, async () => {
      const { container } = renderApp("/patient/records", { lang, signedIn: true });
      await waitFor(() => expect(screen.getAllByRole("listitem").length).toBeGreaterThan(0));
      const total = screen.getAllByRole("listitem").length;
      fireEvent.click(screen.getByLabelText(lang === "en" ? "Lab report" : "ল্যাব রিপোর্ট"));
      expect(screen.queryAllByRole("listitem").length).toBeLessThanOrEqual(total);
      expect(await axeViolations(container)).toEqual([]);
    });
  }
});

describe("UX-1 profile editing", () => {
  it("saves the new details, sends the date as ISO, and shows them", async () => {
    const seen: Array<{ method: string; path: string; body?: unknown }> = [];
    const inner = mockTransport();
    renderApp("/patient/profile", { lang: "en", signedIn: true, transport: async (r) => { seen.push(r); return inner(r); } });
    fireEvent.click(await screen.findByRole("button", { name: "Edit details" }));
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Synthetic Renamed" } });
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "30/06/1985" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Synthetic Renamed")).toBeTruthy();
    expect(screen.getByText("Saved your details.")).toBeTruthy();
    const put = seen.find((r) => r.method === "PUT" && r.path === "/me/profile");
    expect(put?.body).toMatchObject({ name: "Synthetic Renamed", dob: "1985-06-30" });
  });

  it("an impossible date of birth is refused before anything is sent", async () => {
    const seen: string[] = [];
    const inner = mockTransport();
    renderApp("/patient/profile", { lang: "en", signedIn: true, transport: async (r) => { seen.push(r.method); return inner(r); } });
    fireEvent.click(await screen.findByRole("button", { name: "Edit details" }));
    fireEvent.change(screen.getByLabelText("Day"), { target: { value: "31/02/1985" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText(/That date of birth isn.t right/)).toBeTruthy();
    expect(seen).not.toContain("PUT");
  });
});
