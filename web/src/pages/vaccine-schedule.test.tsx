import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { createClient } from "../api/client";
import { mockTransport } from "../api/mock";
import type { Rule } from "../api/types";
import { axeViolations, PATIENT_TOKEN, renderApp, REVIEWER_TOKEN } from "../test-utils";

// 6.2: a schedule written with fields, and the patient's dates only once it is approved. Every vaccine and age is made up.
afterEach(() => { cleanup(); localStorage.clear(); });
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

it("a schedule is drafted with fields; the patient sees no date until it is approved, then writes down a dose of it", async () => {
  const transport = mockTransport();
  const { container } = renderApp("/console/rules", { lang: "en", token: REVIEWER_TOKEN, transport });
  await screen.findAllByText("SYNTH-DDI-0001");
  type("Rule type", "vaccine_schedule");
  fireEvent.click(screen.getByRole("button", { name: "Draft a new rule" }));
  type("Vaccine name (Bangla)", "সিনথেটিক-টিকা"); type("Vaccine name (English)", "SYNTH-VAX");
  type("Which dose (Bangla)", "সিনথেটিক"); type("Which dose (English)", "SYNTH dose");
  type("Who the schedule is for (Bangla)", "সিনথেটিক"); type("Who the schedule is for (English)", "SYNTH people");
  type("Name of the source", "SYNTH source"); type("Date of the source", "2026-01-02");
  const save = screen.getByRole("button", { name: "Save draft" }) as HTMLButtonElement;
  expect(save.disabled).toBe(true); // the age is the clinician's, never filled in
  type("How long after birth", "3");
  expect(await axeViolations(container)).toEqual([]);
  fireEvent.click(save);
  expect(await screen.findByText("3 weeks")).toBeTruthy();
  cleanup();

  renderApp("/patient/vaccinations", { lang: "en", token: PATIENT_TOKEN, transport });
  expect(await screen.findByText(/doesn't say when the next one is due/)).toBeTruthy();
  cleanup();

  const [rule] = await createClient(transport, () => REVIEWER_TOKEN).request<Rule[]>("GET", "/rules?type=vaccine_schedule");
  Object.assign(rule, { status: "approved", reviewed_at: new Date().toISOString() }); // four-eyes is tested on the server
  const page = renderApp("/patient/vaccinations", { lang: "en", token: PATIENT_TOKEN, transport });
  const schedule = await screen.findByRole("region", { name: "Vaccination schedule" });
  expect(schedule.textContent).toContain("22 January 1990"); // born on the 1st, three weeks later
  fireEvent.click(within(schedule).getByRole("button", { name: "I had it: SYNTH-VAX, SYNTH dose" }));
  expect((screen.getByLabelText("Vaccine name") as HTMLInputElement).value).toBe("SYNTH-VAX");
  expect(screen.getByText("This will be saved as a dose of the vaccination schedule.")).toBeTruthy();
  type("When you had it", "1990");
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await within(schedule).findByRole("heading", { name: "Written down by you" })).toBeTruthy();
  expect(within(schedule).queryByRole("button")).toBeNull();
  expect(await axeViolations(page.container)).toEqual([]);
});
