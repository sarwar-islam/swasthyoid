import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { createClient } from "../api/client";
import { mockTransport } from "../api/mock";
import type { Rule } from "../api/types";
import { axeViolations, PATIENT_TOKEN, renderApp, REVIEWER_TOKEN } from "../test-utils";

// 6.3: from a clinician's draft to the patient's page and away again. Every text is made up.
afterEach(() => { cleanup(); localStorage.clear(); });
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

it("a card is written with fields, not JSON, and another clinician must approve it", async () => {
  const transport = mockTransport();
  const { container } = renderApp("/console/rules", { lang: "en", token: REVIEWER_TOKEN, transport });
  await screen.findAllByText("SYNTH-DDI-0001");
  type("Rule type", "first_aid");
  fireEvent.click(screen.getByRole("button", { name: "Draft a new rule" }));
  const save = screen.getByRole("button", { name: "Save draft" }) as HTMLButtonElement;
  expect(screen.queryByLabelText("Definition (JSON)")).toBeNull();
  type("Title (Bangla)", "সিনথেটিক"); type("Title (English)", "SYNTH card");
  type("Bangla", "সিনথেটিক ধাপ"); type("English", "SYNTH step");
  type("When to use it (Bangla)", "সিনথেটিক"); type("When to use it (English)", "SYNTH when");
  expect(save.disabled).toBe(true); // no source yet
  type("Name of the source", "SYNTH source"); type("Date of the source", "2026-01-02");
  expect(await axeViolations(container)).toEqual([]);
  fireEvent.click(save);
  const card = (await screen.findByText("SYNTH step")).closest("li.card") as HTMLElement;
  fireEvent.click(within(card).getByRole("button", { name: "Approve" }));
  fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Approve" }));
  expect((await screen.findByRole("alert")).textContent).toContain("You can't approve a draft you wrote.");
});

it("patients see an approved card with its source, and no longer once it is withdrawn", async () => {
  const transport = mockTransport();
  const reviewer = createClient(transport, () => REVIEWER_TOKEN);
  const both = (en: string) => ({ en, bn: "সিনথেটিক" });
  const rule = await reviewer.request<Rule>("POST", "/rules", { body: { rule_type: "first_aid", severity: null, explanation: both("SYNTH when"),
    definition: { schema: 1, title: both("SYNTH card"), steps: [both("SYNTH step")], source: { name: "SYNTH source", date: "2026-01-02", url: null } } } });
  // the mock has one reviewer; the server's four-eyes rule is tested in test_first_aid.py
  const list = await reviewer.request<Rule[]>("GET", "/rules?type=first_aid");
  Object.assign(list.find((r) => r.id === rule.id)!, { status: "approved", reviewed_at: new Date().toISOString(), reviewed_by_name: "SYNTH" });

  const { container } = renderApp("/patient/more", { lang: "en", token: PATIENT_TOKEN, transport });
  fireEvent.click(await screen.findByRole("link", { name: /First aid/ }));
  expect(await screen.findByText("SYNTH step")).toBeTruthy();
  expect(screen.getByText(/SYNTH source/)).toBeTruthy();
  expect(await axeViolations(container)).toEqual([]);
  cleanup();

  renderApp("/console/rules", { lang: "en", token: REVIEWER_TOKEN, transport });
  fireEvent.click(await screen.findByRole("button", { name: "Withdraw" }));
  type("Reason for withdrawing", "SYNTH old");
  fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));
  expect(await screen.findByText("Withdrawn because: SYNTH old")).toBeTruthy();
  expect(await createClient(transport, () => PATIENT_TOKEN).request("GET", "/first-aid")).toEqual([]);
});
