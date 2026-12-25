import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApiRequest, Transport } from "../api/client";
import { MOCK_CODE, MOCK_HEALTH_ID, MOCK_PASSWORD, mockTransport } from "../api/mock";
import type { AuditEntry } from "../api/types";
import { ADMIN_TOKEN, axeViolations, DOCTOR_TOKEN, renderApp } from "../test-utils";
import { auditCsv } from "./console/Admin";
import { readDate } from "./patient/Vaccinations";

// What the patient writes themself: vaccinations, the note for the doctor, a new sign-in number; and the console's audit file.
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});
function spy() {
  const inner = mockTransport();
  const seen: ApiRequest[] = [];
  const transport: Transport = (r) => (seen.push(r), inner(r));
  return { seen, transport };
}
const type = (label: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** A doctor asks for the patient's timeline, types the code they were told, and lands on the summary. */
async function asDoctor(transport: Transport) {
  renderApp("/doctor", { lang: "en", token: DOCTOR_TOKEN, transport });
  await screen.findByText("Request patient consent");
  type("Patient's Health ID", MOCK_HEALTH_ID);
  fireEvent.click(screen.getByLabelText("Code in the patient's app, read out to you"));
  const send = screen.getByRole("button", { name: "Send consent request" }) as HTMLButtonElement;
  await waitFor(() => expect(send.disabled).toBe(false));
  fireEvent.click(send);
  fireEvent.change(await screen.findByLabelText("Code from the patient"), { target: { value: MOCK_CODE } });
  fireEvent.click(screen.getByRole("button", { name: "Confirm with the code" }));
  await screen.findByRole("region", { name: "Patient record" });
}

describe("vaccinations", () => {
  it("reads a date as far as it is known, in both digits, and never one after today", () => {
    expect(readDate("17/08/2021")).toEqual({ date: "2021-08-17", date_precision: "day" });
    expect(readDate("০৮/২০২১")).toEqual({ date: "2021-08-01", date_precision: "month" });
    expect(readDate(" 2021 ")).toEqual({ date: "2021-01-01", date_precision: "year" });
    for (const bad of ["", "31/02/2021", "13/2021", "1899", "21", String(new Date().getFullYear() + 2), "soon"]) expect(readDate(bad)).toBeNull();
  });

  it("are saved as the patient's own word, corrected with a reason, and shown with no made-up day", async () => {
    const { seen, transport } = spy();
    const { container } = renderApp("/patient/vaccinations", { lang: "en", signedIn: true, transport });
    expect(await screen.findByText(/That doesn't mean you had none/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert").textContent).toBe("Write the vaccine's name.");
    type("Vaccine name", "SYNTH-VACCINE-1");
    type("When you had it", "32/2021");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert").textContent).toMatch(/valid date/);
    expect(seen.some((r) => r.method === "POST")).toBe(false);
    type("When you had it", "08/2021");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Vaccination saved.")).toBeTruthy();
    const item = (await screen.findByText("SYNTH-VACCINE-1")).closest("li")!;
    expect(item.textContent).toContain("August 2021");
    expect(item.textContent).not.toMatch(/\b0?1 August/);
    expect(item.textContent).toMatch(/not verified/i);
    fireEvent.click(screen.getByRole("button", { name: "Correct: SYNTH-VACCINE-1" }));
    expect((screen.getByLabelText("When you had it") as HTMLInputElement).value).toBe("08/2021");
    type(/Which dose/, "SYNTH second");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert").textContent).toBe("Write a reason.");
    type("Reason for the correction", "SYNTH typed wrongly");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/SYNTH second/)).toBeTruthy();
    expect(screen.getAllByText("SYNTH-VACCINE-1")).toHaveLength(1); // the newest version only
    expect(await axeViolations(container)).toEqual([]);
  });

  it("a year alone gets no month or day on the timeline or the summary", async () => {
    const inner = mockTransport();
    const transport: Transport = async (r) => (r.path.includes("/timeline") ? { status: 200, body: [
      { event_id: "v-1", event_type: "vaccination", date: "2021-01-01", date_precision: "year", verification_status: "patient_reported", checked_by: null,
        source_document_id: null, recorded_at: "2026-11-01T00:00:00Z", version: 1, supersedes: null, payload: { name_as_written: "SYNTH-VACCINE-1" } }] } : inner(r));
    for (const path of ["/patient/timeline", "/patient/summary"]) {
      const { container } = renderApp(path, { lang: "en", signedIn: true, transport });
      const entry = (await screen.findByText("SYNTH-VACCINE-1")).closest("li, article")!;
      expect(entry.textContent).toContain("2021");
      expect(entry.textContent).not.toMatch(/January/);
      expect(container.textContent).not.toMatch(/January 2021/); // nor in a month heading
      cleanup();
    }
  });
});

describe("the note for the doctor", () => {
  it("is saved, printed with the summary, read by the doctor, and gone once cleared", async () => {
    const { transport } = spy();
    const { container } = renderApp("/patient/visit-note", { lang: "en", signedIn: true, transport });
    await screen.findByLabelText("What to tell or ask");
    type("What to tell or ask", "SYNTH question one\nSYNTH question two");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Your text is saved.")).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
    cleanup();
    renderApp("/patient/summary", { lang: "en", signedIn: true, transport });
    expect(within(await screen.findByRole("region", { name: "What I want to tell the doctor" })).getByText(/SYNTH question two/)).toBeTruthy();
    cleanup();
    await asDoctor(transport);
    const card = within(await screen.findByRole("region", { name: "What the patient wants to say" }));
    expect(card.getByText(/SYNTH question one/) && card.getByText(/Not verified/)).toBeTruthy();
    cleanup();
    renderApp("/patient/visit-note", { lang: "en", signedIn: true, transport });
    await screen.findByDisplayValue(/SYNTH question one/);
    type("What to tell or ask", "  ");
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Your text was removed.")).toBeTruthy();
    cleanup();
    await asDoctor(transport);
    await screen.findByText(/Medications recorded/);
    expect(screen.queryByRole("region", { name: "What the patient wants to say" })).toBeNull();
  });
});

describe("a new sign-in number", () => {
  it("needs the current password, shows its last digits and leaves a notice", async () => {
    const { seen, transport } = spy();
    renderApp("/patient/account", { lang: "en", signedIn: true, transport });
    const form = within(await screen.findByRole("form", { name: "Mobile number" }));
    const fill = (phone: string, password: string) => {
      fireEvent.change(form.getByLabelText("New mobile number"), { target: { value: phone } });
      fireEvent.change(form.getByLabelText("Current password"), { target: { value: password } });
      fireEvent.click(form.getByRole("button", { name: "Save new number" }));
    };
    fill("০১৭০০০০০০৭৭", "not the password");
    expect(await form.findByText("The current password isn't right.")).toBeTruthy();
    fill("০১৭০০০০০০৭৭", MOCK_PASSWORD);
    await waitFor(() => expect(screen.getByText(/Last four digits of the current number: 0077/)).toBeTruthy());
    expect((seen.filter((r) => r.path === "/me/phone").at(-1)!.body as { new_phone: string }).new_phone).toBe("01700000077");
    cleanup();
    renderApp("/patient/inbox", { lang: "en", signedIn: true, transport });
    expect(await screen.findByText(/mobile number was changed/)).toBeTruthy();
  });
});

describe("the audit file", () => {
  it("holds the entries on the screen, and no cell runs as a formula", async () => {
    const entry: AuditEntry = { id: "1", at: "2026-12-23T00:00:00Z", actor_role: "admin", actor_ref: "a", action: "=HYPERLINK(1)", purpose: null, result: "allow",
      reason: 'say "x", y', patient_ref: null, consent_ref: null, prev_hash: "0", entry_hash: "1" };
    const [head, row] = auditCsv([entry]).split("\r\n");
    expect(head).toBe("id,at,actor_role,actor_ref,action,purpose,result,reason,patient_ref,prev_hash,entry_hash");
    expect(row).toBe('"1","2026-12-23T00:00:00Z","admin","a","\'=HYPERLINK(1)","","allow","say ""x"", y","","0","1"');
    const saved: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => (saved.push(b), "blob:synthetic"));
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderApp("/console/audit", { lang: "en", token: ADMIN_TOKEN });
    fireEvent.click(await screen.findByRole("button", { name: "Download this list as a CSV file" }));
    expect((await saved[0].text()).split("\r\n").length).toBe(screen.getAllByRole("row").length);
  });
});
