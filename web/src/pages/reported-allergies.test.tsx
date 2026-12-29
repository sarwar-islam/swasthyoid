import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ReportedAllergies } from "../api/types";
import { mockTransport } from "../api/mock";
import type { Transport } from "../api/client";
import { axeViolations, renderApp } from "../test-utils";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const drug = { event_id: "m1", name_as_written: "SYNTH-DRUG-001 500 mg" };
const got = (over: Partial<ReportedAllergies>): ReportedAllergies => ({ verified: false, checking: false, checked_at: "2026-12-27T01:00:00Z", reason: null,
  allergies: [], unchecked_medicines: [], ...over });
const answering = (body: ReportedAllergies): Transport => {
  const inner = mockTransport();
  return async (r) => (r.path.endsWith("/reported-allergies") ? { status: 200, body } : inner(r));
};
const one = (status: ReportedAllergies["allergies"][number]["status"], more = {}) =>
  ({ event_id: `a-${status}`, text: `SYNTH ${status}`, since_text: null, status, partly: false, medicines: [], ...more });

describe("allergies the patient told of (3.1)", () => {
  it("one typed by the patient is compared, labelled as not verified, and only says to ask", async () => {
    renderApp("/patient/own-history", { lang: "en", signedIn: true });
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("region", { name: /Allergies you told us/ })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Allergy" }));
    fireEvent.change(screen.getByLabelText("What it is"), { target: { value: "SYNTH-INGREDIENT-C" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    const part = within(await screen.findByRole("region", { name: /Allergies you told us/ }));
    expect(await part.findByText(/fits this medicine on your papers: .*SYNTH-DRUG-003.*Ask a doctor or pharmacist before you take it/)).toBeTruthy();
    expect(part.getByText(/not verified\./)).toBeTruthy();
    expect(part.queryByText(/stop/i)).toBeNull();
  });

  it("says what could not be checked, and never calls anything safe", async () => {
    const { container } = renderApp("/patient/own-history", { lang: "en", signedIn: true, transport: answering(got({ checking: true, unchecked_medicines: [drug],
      allergies: [one("match", { medicines: [drug], partly: true }), one("no_match"), one("not_checked")] })) });
    const part = within(await screen.findByRole("region", { name: /Allergies you told us/ }));
    for (const said of [/Some of the words are not known names/, /That doesn't mean they are safe/, /could not be checked automatically\. Tell the doctor yourself/,
                        /We don't know the ingredients of these medicines.*SYNTH-DRUG-001/, /New information is being checked/]) expect(part.getByText(said)).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("the reminders page shows it only when something fits; no list means nothing was checked", async () => {
    const { unmount } = renderApp("/patient/reminders", { lang: "en", signedIn: true, transport: answering(got({ allergies: [one("not_checked")] })) });
    await screen.findByRole("heading", { level: 1 });
    await screen.findAllByRole("listitem");
    expect(screen.queryByRole("region", { name: /Allergies you told us/ })).toBeNull();
    unmount();
    const fits = renderApp("/patient/reminders", { lang: "en", signedIn: true, transport: answering(got({ allergies: [one("match", { medicines: [drug] })] })) });
    expect(await screen.findByRole("region", { name: /Allergies you told us/ })).toBeTruthy();
    fits.unmount();
    renderApp("/patient/own-history", { lang: "bn", signedIn: true, transport: answering(got({ reason: "catalog_unavailable", allergies: [one("not_checked")] })) });
    expect(await screen.findByText(/তাই কিছুই মিলিয়ে দেখা হয়নি/)).toBeTruthy();
  });
});
