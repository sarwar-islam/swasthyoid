import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ApiRequest, Transport } from "../api/client";
import { MOCK_OTHERS, mockTransport } from "../api/mock";
import { appointmentFile } from "../components/AddToCalendar";
import { formatSlot, formatTime } from "../i18n/i18n";
import { axeViolations, DOCTOR_TOKEN, PATIENT_TOKEN, PENDING_DOCTOR_TOKEN, renderApp } from "../test-utils";

// Appointments (owner decision 2026-12-26): the patient asks, the doctor approves; the record stays closed. Synthetic people only.
afterEach(() => { cleanup(); localStorage.clear(); });

const click = (name: string | RegExp, within_: { getByRole: typeof screen.getByRole } = screen) => fireEvent.click(within_.getByRole("button", { name }));
const call = async (api: Transport, method: ApiRequest["method"], path: string, token: string, body?: unknown) =>
  (await api({ method, path, body, headers: { Authorization: `Bearer ${token}` } })) as { status: number; body: any };

describe("appointments", () => {
  it("says a time as people do in Bangladesh, wherever the phone is", () => {
    expect(formatTime("2026-12-28T04:30:00Z", "bn")).toBe("সকাল ১০:৩০");
    expect(formatTime("2026-12-28T12:05:00Z", "bn")).toBe("সন্ধ্যা ৬:০৫");
    expect(formatTime("2026-12-28T18:00:00Z", "en")).toBe("12:00 am");
    expect(formatSlot("2026-12-28T18:00:00Z", "en")).toContain("29 December"); // already the next day in Bangladesh
  });

  it("puts nothing about the doctor or the reason in the calendar file", () => {
    const file = appointmentFile("apt-1", "2026-12-28T04:30:00Z", "2026-12-28T04:50:00Z", "Doctor's appointment", new Date("2026-12-26T00:00:00Z"));
    expect(file).toContain("DTSTART:20261228T043000Z\r\nDTEND:20261228T045000Z\r\nSUMMARY:Doctor's appointment\r\n");
    expect(file).toContain("TRIGGER:-PT1H");
  });

  for (const [lang, send, waiting, sees, approve, approved] of [
    ["bn", "অনুরোধ পাঠান", "উত্তরের অপেক্ষায়", /আপনার রেকর্ড দেখতে পাবেন না/, "অনুমোদন দিন", "অনুমোদিত"],
    ["en", "Send request", "Waiting for an answer", /They do not see your record/, "Approve", "Approved"]] as const) {
    it(`goes from the patient's request to the doctor's approval and back (${lang})`, async () => {
      const transport = mockTransport();
      const patient = renderApp("/patient/appointments", { lang, signedIn: true, transport });
      const times = within(await screen.findByRole("group", { name: /ডা. সিনথেটিক চিকিৎসক/ })).getAllByRole("button");
      expect(times).toHaveLength(3); // the fourth is held by someone else's request
      expect(screen.queryByRole("button", { name: send })).toBeNull(); // no time picked yet
      fireEvent.click(times[0]);
      expect(screen.getByText(sees)).toBeTruthy();
      fireEvent.change(screen.getByRole("textbox"), { target: { value: "SYNTH cough" } });
      expect(await axeViolations(patient.container)).toEqual([]);
      click(send);
      expect(await screen.findByText(waiting)).toBeTruthy();
      expect(screen.getByText("SYNTH cough", { selector: "p" })).toBeTruthy(); // kept, and the form is empty again
      expect(screen.queryByRole("textbox")).toBeNull();
      cleanup();

      const doctor = renderApp("/doctor/appointments", { lang, token: DOCTOR_TOKEN, transport });
      const card = (await screen.findByText(/SYNTH cough/)).closest("li")!;
      expect(await axeViolations(doctor.container)).toEqual([]);
      fireEvent.click(within(card).getByRole("button", { name: approve }));
      await waitFor(() => expect(within(screen.getByText(/SYNTH cough/).closest("li")!).getByText(approved)).toBeTruthy());
      cleanup();

      renderApp("/patient", { lang, signedIn: true, transport });
      expect(await screen.findByText(new RegExp(`চিকিৎসক · ${approved}`))).toBeTruthy();
      cleanup();
      renderApp("/patient/inbox", { lang, signedIn: true, transport });
      expect((await screen.findAllByText(lang === "bn" ? /অ্যাপয়েন্টমেন্ট অনুমোদন করেছেন/ : /approved your appointment/))[0]).toBeTruthy();
    });
  }

  it("asks before cancelling, and a cancelled time is free again", async () => {
    const transport = mockTransport();
    expect((await call(transport, "POST", "/appointments", PATIENT_TOKEN, { slot_id: "slot-2" })).status).toBe(201);
    renderApp("/patient/appointments", { lang: "en", signedIn: true, transport });
    fireEvent.click(await screen.findByRole("button", { name: "Cancel appointment" }));
    click("Yes, cancel it", within(await screen.findByRole("alertdialog")));
    expect(await screen.findByText("You have no upcoming appointments.")).toBeTruthy();
    expect(screen.getByText(/You cancelled it/)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /10:20 am/ })).toHaveLength(1);
  });

  it("tells the doctor when someone was faster, and shows a second request with one doctor why not", async () => {
    const transport = mockTransport();
    renderApp("/patient/appointments", { lang: "en", signedIn: true, transport });
    fireEvent.click(await screen.findByRole("button", { name: "10:20 am" }));
    await call(transport, "POST", "/appointments", PATIENT_TOKEN, { slot_id: "slot-3" }); // another tab
    click("Send request");
    expect(await screen.findByText(/already have a request or an appointment with this doctor/)).toBeTruthy();
  });

  it("opens and removes the doctor's times, and hands the Health ID to the consent form", async () => {
    const transport = mockTransport();
    renderApp("/doctor/appointments", { lang: "en", token: DOCTOR_TOKEN, transport });
    const day = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
    fireEvent.change(await screen.findByLabelText("Date"), { target: { value: day } });
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "15:00" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "16:00" } });
    await waitFor(() => expect(screen.getByRole<HTMLButtonElement>("button", { name: "Open these times" }).disabled).toBe(false));
    click("Open these times");
    expect(await screen.findByText("Times opened: 3.")).toBeTruthy();
    fireEvent.click(await screen.findByRole("button", { name: /Remove this time: .*3:20 pm/ }));
    expect(await screen.findByText("The time is removed.")).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole("button", { name: /3:20 pm/ })).toBeNull());
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    fireEvent.click(await screen.findByRole("link", { name: "Ask for the record" }));
    expect((await screen.findByLabelText<HTMLInputElement>(/Health ID/)).value).toBe(MOCK_OTHERS.full.health_id);
  });

  it("says what is wrong with times that cannot be opened", async () => {
    renderApp("/doctor/appointments", { lang: "en", token: DOCTOR_TOKEN });
    const day = (ahead: number) => new Date(Date.now() + ahead * 86_400_000).toISOString().slice(0, 10);
    for (const [date, from, to, why] of [[day(5), "15:00", "14:00", /The end must come after the start/], [day(5), "15:00", "15:05", /The end must come after the start/],
      [day(-3), "15:00", "16:00", /This time has already passed/], [day(200), "15:00", "16:00", /at most 90 days ahead/]] as const) {
      fireEvent.change(await screen.findByLabelText("Date"), { target: { value: date } });
      fireEvent.change(screen.getByLabelText("From"), { target: { value: from } });
      fireEvent.change(screen.getByLabelText("To"), { target: { value: to } });
      await waitFor(() => expect(screen.getByRole<HTMLButtonElement>("button", { name: "Open these times" }).disabled).toBe(false));
      click("Open these times");
      await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(why));
    }
  });

  it("gives a booking no way into the record, and an unverified doctor no list", async () => {
    const api = mockTransport();
    await call(api, "POST", "/appointments", PATIENT_TOKEN, { slot_id: "slot-2" });
    const consents = (await call(api, "GET", "/consents", PATIENT_TOKEN)).body as Array<{ id: string; purpose: string; status: string }>;
    for (const c of consents.filter((x) => x.purpose === "TIMELINE" && x.status === "active")) await call(api, "POST", `/consents/${c.id}/revoke`, PATIENT_TOKEN);
    expect((await call(api, "GET", "/patients/11111111-1111-4111-8111-111111111111/timeline", DOCTOR_TOKEN)).body.code).toBe("consent_required");
    expect((await call(api, "GET", "/appointments", DOCTOR_TOKEN)).body).toHaveLength(2);
    await call(api, "POST", `/consents/${consents.find((c) => c.purpose === "APPOINTMENT")!.id}/revoke`, PATIENT_TOKEN);
    expect((await call(api, "GET", "/appointments", DOCTOR_TOKEN)).body).toHaveLength(1);
    expect((await call(api, "GET", "/appointments", PATIENT_TOKEN)).body[0].status).toBe("cancelled_by_patient");
    expect((await call(api, "GET", "/appointments", PENDING_DOCTOR_TOKEN)).body.code).toBe("user_not_verified");
  });
});
