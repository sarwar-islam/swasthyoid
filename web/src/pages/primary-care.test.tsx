import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ApiRequest, Transport } from "../api/client";
import { MOCK_CODE, MOCK_HEALTH_ID, MOCK_PATIENT_ID, mockTransport } from "../api/mock";
import { axeViolations, renderApp, VERIFIER_TOKEN } from "../test-utils";

// Primary care (2026-12-22): the patient's page that gathers their care tools, and a verifier recording vitals and running the
// symptom guide with the present patient. In-memory mock only.
afterEach(() => { cleanup(); localStorage.clear(); });

const type = (label: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole("button", { name }));

function spy(fail?: (r: ApiRequest) => boolean) {
  const inner = mockTransport();
  const seen: ApiRequest[] = [];
  const transport: Transport = (r) => {
    seen.push(r);
    return fail?.(r) ? Promise.resolve({ status: 500, body: { code: "internal", message: "down" } }) : inner(r);
  };
  return { seen, transport };
}

async function openSession() {
  type(await screen.findByLabelText("Patient's Health ID") && "Patient's Health ID", MOCK_HEALTH_ID);
  click("Send a code to the patient's phone");
  type(await screen.findByLabelText("Code from the patient") && "Code from the patient", MOCK_CODE);
  click("Start with the code");
  await screen.findByRole("region", { name: "Current session" });
}

describe("patient primary care page", () => {
  it.each(["/patient", "/patient/more"])("is reached from %s and links the existing care tools", async (from) => {
    const { container } = renderApp(from, { lang: "en", signedIn: true });
    fireEvent.click(await screen.findByRole("link", { name: /Primary health care/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Primary health care" })).toBeTruthy();
    for (const [name, href] of [[/Feeling unwell/, "/patient/help"], [/Home vitals/, "/patient/vitals"], [/Reminders/, "/patient/reminders"],
      [/My health summary/, "/patient/summary"], [/Emergency card/, "/patient/emergency"]] as const) {
      expect(screen.getByRole("link", { name }).getAttribute("href")).toBe(href);
    }
    expect(screen.getByRole("heading", { name: "At a community clinic" })).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
  });

  it("has a Bangla page", async () => {
    renderApp("/patient/care", { signedIn: true });
    expect(await screen.findByRole("heading", { level: 1, name: "প্রাথমিক স্বাস্থ্যসেবা" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /অসুস্থ বোধ করছেন/ })).toBeTruthy();
  });

  it("a failed symptom check says it could not run, and still shows the emergency card", async () => {
    const { transport } = spy((r) => r.path === "/triage/sessions");
    renderApp("/patient/help", { lang: "en", signedIn: true, transport });
    type(await screen.findByLabelText("Describe your problem") && "Describe your problem", "headache");
    click("Start");
    expect(await screen.findByText(/could not be checked just now/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Emergency help" })).toBeTruthy();
  });

  it("a warning sign shows the emergency card without the could-not-run line", async () => {
    renderApp("/patient/help", { lang: "en", signedIn: true });
    type(await screen.findByLabelText("Describe your problem") && "Describe your problem", "SYNTH-RED-FLAG");
    click("Start");
    expect(await screen.findByRole("heading", { name: "Emergency help" })).toBeTruthy();
    expect(screen.queryByText(/could not be checked just now/)).toBeNull();
  });
});

describe("verifier primary care", () => {
  it("records a reading for the present patient, saved as measured by a health worker, with no list of earlier readings", async () => {
    const { seen, transport } = spy();
    const { container } = renderApp("/verifier", { lang: "en", token: VERIFIER_TOKEN, transport });
    await openSession();
    fireEvent.click(screen.getByRole("link", { name: "Record vitals" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Record vitals" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: /history|readings/i })).toBeNull();
    type("Top number (systolic)", "120");
    type("Bottom number (diastolic)", "80");
    click("Save");
    const result = await screen.findByText("Saved.");
    expect(within(result.closest(".result") as HTMLElement).getByText(/Measured by a health worker/)).toBeTruthy();
    expect(seen.some((r) => r.method === "POST" && r.path === `/patients/${MOCK_PATIENT_ID}/vitals`)).toBe(true);
    expect(seen.some((r) => r.method === "GET" && r.path === "/vitals")).toBe(false);
    expect(await axeViolations(container)).toEqual([]);
  });

  it("runs the symptom guide with the present patient", async () => {
    const { seen, transport } = spy();
    renderApp("/verifier", { lang: "en", token: VERIFIER_TOKEN, transport });
    await openSession();
    fireEvent.click(screen.getByRole("link", { name: "Symptom check" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Symptom check" })).toBeTruthy();
    type("Describe your problem", "cough");
    click("Start");
    click(await screen.findByRole("button", { name: "No" }) && "No");
    click(await screen.findByRole("button", { name: "No" }) && "No");
    expect(await screen.findByRole("heading", { name: "Where you could go" })).toBeTruthy();
    expect(seen.filter((r) => r.path.startsWith(`/patients/${MOCK_PATIENT_ID}/triage/sessions`)).length).toBe(3);
  });

  it("without a session the new pages only point back to the start", async () => {
    renderApp("/verifier/vitals", { lang: "en", token: VERIFIER_TOKEN });
    expect(await screen.findByText("First start a session with the patient's code.")).toBeTruthy();
    expect(screen.queryByLabelText("Top number (systolic)")).toBeNull();
  });
});
