import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiRequest, Transport } from "../../api/client";
import { MOCK_CODE, MOCK_DOCTOR_PHONE, MOCK_HEALTH_ID, MOCK_PASSWORD, MOCK_PATIENT_ID, mockTransport } from "../../api/mock";
import { axeViolations, DOCTOR_TOKEN, PENDING_DOCTOR_TOKEN, renderApp, secondStep } from "../../test-utils";
import { clock } from "./doctor";

// jsdom has no layout engine: the 375px and desktop checks happen in the browser. Every flow here runs on the in-memory mock.
let fetchSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => { fetchSpy = vi.spyOn(globalThis, "fetch"); });
afterEach(() => {
  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
  vi.unstubAllEnvs();
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
});

function spy() {
  const inner = mockTransport();
  const seen: ApiRequest[] = [];
  const transport: Transport = (r) => { seen.push(r); return inner(r); };
  return { seen, transport };
}
const type = (label: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole("button", { name }));
const asDoctor = (path: string, lang: "bn" | "en" = "en", transport?: Transport, token = DOCTOR_TOKEN) =>
  renderApp(path, { lang, token, transport });

/** Request consent for the synthetic patient with these categories and confirm it with the code: lands in the workspace. */
async function openPatient(categories: Array<"Timeline" | "Documents" | "Safety information"> = ["Timeline", "Documents", "Safety information"]) {
  await screen.findByText("Request patient consent");
  type("Patient's Health ID", MOCK_HEALTH_ID.toLowerCase()); // case does not matter
  for (const c of ["Documents", "Safety information"] as const) if (categories.includes(c)) fireEvent.click(screen.getByLabelText(c.toLowerCase())); // English category labels are lowercase
  if (!categories.includes("Timeline")) fireEvent.click(screen.getByLabelText("timeline"));
  fireEvent.click(screen.getByLabelText("Code in the patient's app, read out to you")); // QR is the default; this test uses the code
  await waitFor(() => expect((screen.getByRole("button", { name: "Send consent request" }) as HTMLButtonElement).disabled).toBe(false));
  click("Send consent request");
  type(await screen.findByLabelText("Code from the patient") && "Code from the patient", MOCK_CODE);
  click("Confirm with the code");
  await screen.findByRole("region", { name: "Patient record" });
}

describe("M1 doctor sign-in and BMDC status", () => {
  it("a verified doctor signs in as staff and lands on Find patient with no status banner", async () => {
    const { seen, transport } = spy();
    renderApp("/doctor/login", { lang: "en", transport });
    type("Mobile number", MOCK_DOCTOR_PHONE);
    type("Password", MOCK_PASSWORD);
    click("Sign in");
    await secondStep();
    expect(await screen.findByText("Request patient consent")).toBeTruthy();
    expect((seen.find((r) => r.path === "/auth/password/login")!.body as { account: string }).account).toBe("staff");
    await waitFor(() => expect(seen.some((r) => r.path === "/me")).toBe(true));
    expect(screen.queryByText(/registration is waiting|Submit your BMDC/)).toBeNull();
  });

  it("a new doctor registers with a name, sees why they can't request consent, and submits a BMDC number", async () => {
    const { seen, transport } = spy();
    renderApp("/doctor/login", { lang: "en", transport });
    fireEvent.click(screen.getByRole("link", { name: "Apply for doctor access" }));
    type(await screen.findByLabelText("Full name") && "Full name", "Dr. New Synthetic");
    type("Mobile number", "+8801900000099");
    type("Password", "a synthetic one");
    expect(screen.queryByLabelText("Day")).toBeNull(); // staff give a name only
    fireEvent.click(screen.getByRole("checkbox", { name: /I have read and accept/ }));
    click("Create account");
    await secondStep(); // the first time: setting it up
    fireEvent.click(await screen.findByRole("checkbox", { name: "I have kept these codes" }));
    click("Continue");
    expect(await screen.findByText(/Submit your BMDC registration number/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Send consent request" }) as HTMLButtonElement).disabled).toBe(true);
    expect((seen.filter((r) => r.path === "/auth/password/register").at(-1)!.body as { staff: object }).staff).toEqual({ role: "doctor", name: "Dr. New Synthetic" });
    fireEvent.click(screen.getByRole("link", { name: "View registration" }));
    type(await screen.findByLabelText("BMDC registration number") && "BMDC registration number", "SYNTH-BMDC-0099");
    click("Submit for verification");
    expect(await screen.findByText("Submitted. An admin will verify it.")).toBeTruthy();
    expect(await screen.findByText("SYNTH-BMDC-0099")).toBeTruthy();
  });

  it("a pending doctor sees the banner and cannot request consent", async () => {
    asDoctor("/doctor", "bn", undefined, PENDING_DOCTOR_TOKEN);
    expect(await screen.findByText(/যাচাই না হওয়া পর্যন্ত রোগীর সম্মতি চাইতে পারবেন না/)).toBeTruthy();
    expect((screen.getByRole("button", { name: /সম্মতির অনুরোধ পাঠান/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("a patient's session cannot open the doctor portal", () => {
    renderApp("/doctor", { lang: "en", signedIn: true });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sign in");
  });
});

describe("M1/C1 consent request and the patient context bar", () => {
  it("refuses a malformed Health ID before sending, and a wrong code says so", async () => {
    const { seen, transport } = spy();
    asDoctor("/doctor", "en", transport);
    await screen.findByText("Request patient consent");
    await waitFor(() => expect((screen.getByRole("button", { name: "Send consent request" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByLabelText("Code in the patient's app, read out to you")); // QR is the default; this test uses the code
    type("Patient's Health ID", "SID-123");
    click("Send consent request");
    expect(screen.getByText("A Health ID is SID- followed by ten digits.")).toBeTruthy();
    expect(seen.some((r) => r.path === "/consents/requests")).toBe(false);
    type("Patient's Health ID", MOCK_HEALTH_ID);
    click("Send consent request");
    type(await screen.findByLabelText("Code from the patient") && "Code from the patient", "000000");
    click("Confirm with the code");
    expect((await screen.findByRole("alert")).textContent).toMatch("That code is wrong or has expired.");
  });

  it("after the patient's code, the bar shows the Health ID, the categories and the exact time left", async () => {
    const { seen, transport } = spy();
    asDoctor("/doctor", "en", transport);
    await openPatient(["Timeline", "Safety information"]);
    const bar = screen.getByRole("region", { name: "Patient record" });
    expect(within(bar).getByText(MOCK_HEALTH_ID)).toBeTruthy();
    expect(bar.textContent).toMatch("Allowed: timeline, safety information");
    expect(bar.textContent).toMatch(/Consent ends in 2[34]:\d\d:\d\d/);
    expect(seen.find((r) => r.path === "/consents/requests")!.body).toEqual({ health_id: MOCK_HEALTH_ID, categories: ["timeline", "safety"] });
  });

  it("the request form starts on QR", async () => {
    asDoctor("/doctor");
    await screen.findByText("Request patient consent");
    expect((screen.getByLabelText("QR on this screen, approved in the patient's own app") as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Code in the patient's app, read out to you") as HTMLInputElement).checked).toBe(false);
  });

  it("a reload keeps the open patient: the record asks the server again and opens while the consent is active", async () => {
    const transport = mockTransport(); // one mock server for both page loads
    asDoctor("/doctor", "en", transport);
    await openPatient(["Timeline"]);
    cleanup(); // the reload: memory is gone, the tab's sessionStorage stays
    asDoctor(`/doctor/patients/${MOCK_PATIENT_ID}`, "en", transport);
    const bar = await screen.findByRole("region", { name: "Patient record" });
    expect(bar.textContent).toMatch(/Consent ends in 2[34]:\d\d:\d\d/);
  });

  // D-08: the bar asks the server again (every 15 s, and when the tab gets focus); the server decides, not the old countdown
  it("when the patient revokes, the bar says so and the record closes, without a reload", async () => {
    const inner = mockTransport();
    let revoked = false;
    const checks: string[] = [];
    const transport: Transport = async (r) => {
      const res = await inner(r);
      if (r.method === "GET" && /^\/consents\/requests\/[^/]+$/.test(r.path)) {
        checks.push(r.path);
        if (revoked) return { ...res, body: { ...(res.body as object), status: "revoked" } };
      }
      return res;
    };
    asDoctor("/doctor", "en", transport);
    await openPatient(["Timeline"]);
    expect(screen.getByRole("navigation", { name: "Record sections" })).toBeTruthy();
    fireEvent(window, new Event("focus")); // still active: nothing changes
    await waitFor(() => expect(checks.length).toBeGreaterThan(0));
    expect(screen.getByRole("region", { name: "Patient record" }).textContent).toMatch(/Consent ends in/);
    revoked = true;
    fireEvent(window, new Event("focus"));
    const bar = screen.getByRole("region", { name: "Patient record" });
    await waitFor(() => expect(bar.textContent).toMatch("The patient ended this access."));
    expect(bar.textContent).not.toMatch(/Consent ends in/);
    expect(screen.queryByRole("navigation", { name: "Record sections" })).toBeNull();
  });

  it("the list of opened patients also says when the patient revoked, instead of counting down", async () => {
    const inner = mockTransport();
    let revoked = false;
    const transport: Transport = async (r) => {
      const res = await inner(r);
      return revoked && r.method === "GET" && /^\/consents\/requests\/[^/]+$/.test(r.path)
        ? { ...res, body: { ...(res.body as object), status: "revoked" } } : res;
    };
    asDoctor("/doctor", "en", transport);
    await openPatient(["Timeline"]);
    fireEvent.click(screen.getAllByRole("link", { name: "Find patient" })[0]);
    const list = (await screen.findByRole("heading", { name: "Patients opened in this session" })).closest("section")!;
    expect(list.textContent).toMatch(/Consent ends in/);
    revoked = true;
    fireEvent(window, new Event("focus"));
    await waitFor(() => expect(list.textContent).toMatch("The patient ended this access."));
    expect(list.textContent).not.toMatch(/Consent ends in/);
  });

  it("a failed check keeps the bar as it was; the server still refuses reads on its own", async () => {
    const inner = mockTransport();
    let failing = false;
    const transport: Transport = async (r) => {
      if (failing && r.method === "GET" && /^\/consents\/requests\/[^/]+$/.test(r.path)) throw new TypeError("network down");
      return inner(r);
    };
    asDoctor("/doctor", "en", transport);
    await openPatient(["Timeline"]);
    failing = true;
    fireEvent(window, new Event("focus"));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByRole("region", { name: "Patient record" }).textContent).toMatch(/Consent ends in/);
  });

  it("the countdown is hours:minutes:seconds, in Bangla digits in Bangla", () => {
    expect(clock(3661, "en")).toBe("01:01:01");
    expect(clock(86399, "bn")).toBe("২৩:৫৯:৫৯");
    expect(clock(0, "en")).toBe("00:00:00");
  });
});

describe("M5 summary, timeline and search, filtered by consent", () => {
  it("shows the template mode, every section, clickable citations, and patient-reported vitals apart", async () => {
    asDoctor("/doctor", "en");
    await openPatient();
    expect(await screen.findByText(/Template summary: built straight from entries checked against a document, no AI/)).toBeTruthy();
    for (const s of ["Medications recorded", "Allergies", "Diagnoses", "Lab results, by test and date", "Visits", "Pending follow-ups"]) {
      expect(screen.getByRole("heading", { name: s })).toBeTruthy();
    }
    // one line each for the hospital stay, and which date is which
    expect(screen.getByText("Admission:").parentElement!.textContent).toContain("Synthetic Hospital · 2026-08-20");
    expect(screen.getByText("Discharge:").parentElement!.textContent).toContain("Synthetic Hospital · 2026-08-24");
    const meds = screen.getByRole("heading", { name: "Medications recorded" }).closest("section")!;
    expect(within(meds).getAllByRole("link", { name: "Source event 1" })[0].getAttribute("href")).toBe(`/doctor/patients/${MOCK_PATIENT_ID}/timeline#event-e-med`);
    expect(meds.textContent).not.toMatch(/active/i); // D3: recorded, never "active"
    const dx = screen.getByRole("heading", { name: "Diagnoses" }).closest("section")!;
    expect(within(dx).getByText("Diagnoses aren't kept as data here. See the source documents.")).toBeTruthy(); // D2
    const labs = screen.getByRole("heading", { name: "Lab results, by test and date" }).closest("section")!;
    expect([...labs.querySelectorAll("li")].map((li) => li.querySelector("bdi")!.textContent)).toEqual([
      "SYNTH-TEST-A · 5.4 · mg/dL · 2026-09-15", "SYNTH-TEST-A · 5.9 · mg/dL · 2026-11-01"]); // date order, no trend computed
    const reported = screen.getByRole("heading", { name: "Reported by patient, not verified" }).closest("section")!;
    expect(within(reported).getByText(/130\/85/)).toBeTruthy(); // P6: value, unit and context, each a cited fact as the server
    // audit C-05: every line says who checked it; the patient's own check never looks like a verifier's
    expect(meds.querySelectorAll("li").length).toBe(within(meds).getAllByText("Checked by the patient").length);
    expect(within(meds).queryByText("Checked by a verifier")).toBeNull();
    expect(within(labs).getAllByText("Checked by a verifier")).toHaveLength(2);
    expect(reported.textContent).toMatch(/mmHg/);
    expect(meds.textContent).not.toMatch(/mmHg/); // vitals never mix into verified sections
    expect(document.body.textContent).not.toMatch("150/95"); // the corrected reading is not summarised
  });

  it("a citation opens the timeline at that event", async () => {
    asDoctor("/doctor", "en");
    await openPatient();
    const meds = (await screen.findByRole("heading", { name: "Medications recorded" })).closest("section")!;
    fireEvent.click(within(meds).getAllByRole("link", { name: "Source event 1" })[0]);
    await waitFor(() => expect(document.activeElement?.id).toBe("event-e-med"));
  });

  it("without the documents or safety categories, no source link and no alerts tab; the server refuses the alerts too", async () => {
    asDoctor("/doctor", "en");
    await openPatient(["Timeline"]);
    const tabs = within(screen.getByRole("navigation", { name: "Record sections" }));
    expect(tabs.getAllByRole("link").map((a) => a.textContent)).toEqual(["Summary", "Timeline", "Changes over time", "Search"]);
    fireEvent.click(tabs.getByRole("link", { name: "Timeline" }));
    await screen.findAllByRole("article");
    expect(screen.queryByRole("link", { name: /^View (prescription|report|discharge summary|details)$/ })).toBeNull();
  });

  it("the graphs come with the timeline category and are read as the timeline is; without it they are not offered", async () => {
    const { seen, transport } = spy();
    asDoctor("/doctor", "en", transport);
    await openPatient(["Timeline"]);
    fireEvent.click(within(screen.getByRole("navigation", { name: "Record sections" })).getByRole("link", { name: "Changes over time" }));
    expect(await screen.findByRole("img", { name: /SYNTH-TEST-A \(mg\/dL\): graph of 2 values/ })).toBeTruthy();
    expect(seen.at(-1)!.path).toBe(`/patients/${MOCK_PATIENT_ID}/timeline`);
    cleanup();
    sessionStorage.clear();
    asDoctor("/doctor", "en");
    await openPatient(["Safety information"]);
    expect(screen.queryByRole("link", { name: "Changes over time" })).toBeNull();
  });

  it("with the documents category, a source link opens the photos, view only", async () => {
    asDoctor("/doctor", "en");
    await openPatient(["Timeline", "Documents"]);
    fireEvent.click(within(screen.getByRole("navigation", { name: "Record sections" })).getByRole("link", { name: "Timeline" }));
    fireEvent.click((await screen.findAllByRole("link", { name: "View prescription" }))[0]);
    expect(await screen.findByText(/Document photos \(view only\)/)).toBeTruthy();
    expect(screen.queryByText("What the paper says")).toBeNull(); // never the unverified extraction
  });

  it("search returns events inside the consent, linked to the timeline", async () => {
    asDoctor("/doctor", "en");
    await openPatient(["Timeline"]);
    fireEvent.click(within(screen.getByRole("navigation", { name: "Record sections" })).getByRole("link", { name: "Search" }));
    type(await screen.findByLabelText("Search the record") && "Search the record", "synth-test");
    click("Search");
    const links = await screen.findAllByRole("link", { name: "View the event on the timeline" });
    expect(links.map((a) => a.getAttribute("href"))).toEqual([ // newest first, as the server
      `/doctor/patients/${MOCK_PATIENT_ID}/timeline#event-e-lab-2`, `/doctor/patients/${MOCK_PATIENT_ID}/timeline#event-e-lab-1`]);
  });

  it("in Bangla, values as written keep their own digits; the UI's own numbers are Bangla (owner decision 2026-11-17)", async () => {
    asDoctor("/doctor", "en");
    await openPatient();
    fireEvent.click(screen.getByRole("button", { name: "Change language: বাংলা" }));
    const meds = (await screen.findByRole("heading", { name: "নথিভুক্ত ওষুধ" })).closest("section")!;
    expect(within(meds).getByText("SYNTH-DRUG-UNLISTED 250 mg · 2026-11-08")).toBeTruthy();
    expect(meds.textContent).not.toMatch(/[০-৯]{3}/); // no as-written value turned into Bangla digits
    expect(within(meds).getAllByRole("link", { name: "উৎস ঘটনা ১" }).length).toBeGreaterThan(0); // citation numbers are the UI's
    fireEvent.click(within(screen.getByRole("navigation", { name: "রেকর্ডের অংশ" })).getByRole("link", { name: "খুঁজুন" }));
    type(await screen.findByLabelText("রেকর্ডে খুঁজুন") && "রেকর্ডে খুঁজুন", "২৫০");
    fireEvent.click(screen.getByRole("button", { name: "খুঁজুন" }));
    expect(await screen.findByText("SYNTH-DRUG-UNLISTED 250 mg")).toBeTruthy(); // a Bangla-digit query finds "250"
  });
});

describe("M6 checks of verified prescriptions (P3)", () => {
  it("lists each check next to the alerts: its result, what was not recognised, and what cannot run", async () => {
    asDoctor("/doctor", "en");
    await openPatient(["Timeline", "Safety information"]);
    fireEvent.click(within(screen.getByRole("navigation", { name: "Record sections" })).getByRole("link", { name: "Safety alerts" }));
    const checks = (await screen.findByRole("heading", { name: "Safety checks of prescriptions" })).closest("section")!;
    expect(await within(checks).findByText("Checked: 2 alerts")).toBeTruthy();
    expect(within(checks).getByText("Not recognised, so not checked:")).toBeTruthy();
    expect(within(checks).getByText("SYNTH-DRUG-UNLISTED 250 mg")).toBeTruthy();
    expect(within(checks).getByText(/drug and condition \(diagnoses aren't recorded\), allergy by drug class/)).toBeTruthy();
  });

  it("without the timeline category the unrecognised name is hidden", async () => {
    asDoctor("/doctor", "en");
    await openPatient(["Safety information"]);
    fireEvent.click(within(screen.getByRole("navigation", { name: "Record sections" })).getByRole("link", { name: "Safety alerts" }));
    const checks = (await screen.findByRole("heading", { name: "Safety checks of prescriptions" })).closest("section")!;
    expect(await within(checks).findByText(/name hidden: the permission doesn't cover the timeline/)).toBeTruthy();
    expect(checks.textContent).not.toMatch("SYNTH-DRUG-UNLISTED");
  });
});

describe("M6 safety alerts", () => {
  it("acknowledge works; override needs a reason, here and in the request", async () => {
    const { seen, transport } = spy();
    asDoctor("/doctor", "en", transport);
    await openPatient(["Timeline", "Safety information"]);
    fireEvent.click(within(screen.getByRole("navigation", { name: "Record sections" })).getByRole("link", { name: "Safety alerts" }));
    expect(await screen.findByText("An alert is never a diagnosis, and no alert never means safe.")).toBeTruthy();
    const [first, second] = screen.getAllByRole("listitem").filter((li) => li.className.includes("alert-item"));
    expect(within(first).getByText("Major")).toBeTruthy();
    expect(within(first).getByText("SYNTH-DDI-0001")).toBeTruthy();
    expect(within(first).getByText(/\[REVIEWER-PENDING\]/)).toBeTruthy();
    expect(within(first).getAllByRole("link", { name: /Source event/ }).length).toBe(2);
    fireEvent.click(within(first).getByRole("button", { name: "Acknowledge" }));
    expect(await within(first).findByText("Acknowledged")).toBeTruthy();
    fireEvent.click(within(second).getByRole("button", { name: "Override with a reason" }));
    fireEvent.click(within(second).getByRole("button", { name: "Confirm override" }));
    expect(within(second).getByText("Write a reason to override.")).toBeTruthy();
    expect(seen.filter((r) => r.path.endsWith("/ack"))).toHaveLength(1); // nothing sent without a reason
    fireEvent.change(within(second).getByLabelText("Reason for the override (required)"), { target: { value: "Synthetic reason" } });
    fireEvent.click(within(second).getByRole("button", { name: "Confirm override" }));
    expect(await within(second).findByText("Overridden · reason: Synthetic reason")).toBeTruthy();
    expect(seen.filter((r) => r.path.endsWith("/ack")).map((r) => r.body)).toEqual([
      { action: "acknowledge" }, { action: "override", reason: "Synthetic reason" }]);
  });

  it("open alerts are counted beside the Health ID on every part of the record, and the most severe one tops the summary", async () => {
    asDoctor("/doctor", "en");
    await openPatient(["Timeline", "Safety information"]);
    const bar = screen.getByRole("region", { name: "Patient record" });
    const pill = await within(bar).findByRole("link", { name: "Open alerts: 2" });
    expect(pill.className).toMatch("pill-red"); // one of them is major
    const top = (await screen.findByRole("heading", { name: "Open alerts: 2" })).closest("section")!;
    expect(within(top).getByText("Major")).toBeTruthy();
    fireEvent.click(pill);
    const list = () => screen.getAllByRole("listitem").filter((li) => li.className.includes("alert-item"));
    await waitFor(() => expect(list()).toHaveLength(2));
    fireEvent.click(within(list().find((li) => within(li).queryByText("Major"))!).getByRole("button", { name: "Acknowledge" }));
    expect((await within(bar).findByRole("link", { name: "Open alerts: 1" })).className).toMatch("pill-amber");
  });

  it("alerts that could not be loaded are said beside the Health ID and on the summary: it never looks clean", async () => {
    const inner = mockTransport();
    const transport: Transport = async (r) => (r.path.endsWith("/safety-alerts") ? { status: 503, body: { code: "service_unavailable", message: "x" } } : inner(r));
    asDoctor("/doctor", "en", transport);
    await openPatient(["Timeline", "Safety information"]);
    await waitFor(() => expect(screen.getAllByText("Alerts could not be loaded")).toHaveLength(2));
  });

  it("without the safety category the alerts are neither read nor counted", async () => {
    const { seen, transport } = spy();
    asDoctor("/doctor", "en", transport);
    await openPatient(["Timeline"]);
    await screen.findByRole("heading", { name: "Medications recorded" });
    expect(seen.some((r) => r.path.endsWith("/safety-alerts"))).toBe(false);
    expect(screen.queryByText(/^Open alerts|could not be loaded/)).toBeNull();
  });

  it("the Safety alerts menu with nobody open leads to where consent is asked", async () => {
    asDoctor("/doctor/alerts");
    fireEvent.click(await within(await screen.findByRole("main")).findByRole("link", { name: "Find patient" }));
    expect(await screen.findByText("Request patient consent")).toBeTruthy();
  });

  it("the Safety alerts menu lists alerts for open patients with the safety category", async () => {
    asDoctor("/doctor", "en");
    await openPatient(["Timeline", "Safety information"]);
    fireEvent.click(screen.getAllByRole("link", { name: "Safety alerts" })[0]);
    expect(await screen.findByRole("heading", { name: MOCK_HEALTH_ID })).toBeTruthy();
  });
});

describe("M10 break-glass", () => {
  it("does not exist while the flag is off", async () => {
    asDoctor("/doctor/emergency", "en");
    expect(await screen.findByText("Request patient consent")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Emergency access" })).toBeNull();
  });

  it("needs a reason and a facility, then shows only the time-boxed card", async () => {
    vi.stubEnv("VITE_FEATURE_EMERGENCY_ACCESS", "1");
    const { seen, transport } = spy();
    asDoctor("/doctor/emergency", "en", transport);
    type(await screen.findByLabelText("Patient's Health ID") && "Patient's Health ID", MOCK_HEALTH_ID);
    click("Open the emergency card");
    expect(screen.getByText("Write both a reason and a facility.")).toBeTruthy();
    expect(seen.some((r) => r.path === "/emergency/access")).toBe(false);
    type("Reason", "Synthetic emergency reason");
    type("Facility", "Synthetic Clinic");
    click("Open the emergency card");
    expect(await screen.findByText("The patient's emergency profile is off. There's nothing to show.")).toBeTruthy();
    expect(screen.getByText(/Session ends in 0[12]:\d\d:\d\d/)).toBeTruthy();
    expect(seen.find((r) => r.path === "/emergency/access")!.body).toEqual({ health_id: MOCK_HEALTH_ID, reason: "Synthetic emergency reason", facility: "Synthetic Clinic" });
    // B8c: the server cannot end a session early, so the button only closes the card and says so; the intro promises no
    // notice to the emergency contact (not built)
    expect(screen.queryByRole("button", { name: "End session" })).toBeNull();
    click("Close the card");
    expect(await screen.findByLabelText("Reason")).toBeTruthy();
    expect(screen.getByText(/Telling the emergency contact is not built yet\./)).toBeTruthy();
  });

  it("an earlier refusal does not stay on screen next to a new message (B8c)", async () => {
    vi.stubEnv("VITE_FEATURE_EMERGENCY_ACCESS", "1");
    const inner = mockTransport();
    const refusing: Transport = async (r) => (r.path === "/emergency/access"
      ? { status: 403, body: { code: "emergency_not_enabled", message: "x", details: {} } } : inner(r));
    asDoctor("/doctor/emergency", "en", refusing);
    type(await screen.findByLabelText("Patient's Health ID") && "Patient's Health ID", MOCK_HEALTH_ID);
    type("Reason", "Synthetic emergency reason");
    type("Facility", "Synthetic Clinic");
    click("Open the emergency card");
    expect(await screen.findAllByRole("alert")).toHaveLength(1);
    type("Reason", " ");
    click("Open the emergency card");
    await waitFor(() => expect(screen.getAllByRole("alert").map((a) => a.textContent)).toEqual(["Write both a reason and a facility."]));
  });
});

describe("accessibility of the doctor portal, in Bangla and in English", () => {
  it.each([["bn"], ["en"]] as const)("login, find patient, every workspace section, alerts, registration and break-glass (%s)", async (lang) => {
    vi.stubEnv("VITE_FEATURE_EMERGENCY_ACCESS", "1");
    const login = renderApp("/doctor/login", { lang });
    expect(await axeViolations(login.container)).toEqual([]);
    cleanup();
    for (const path of ["/doctor/credentials", "/doctor/emergency", "/doctor/alerts"]) {
      const view = asDoctor(path, lang);
      await screen.findAllByRole("heading", { level: 1 });
      await waitFor(() => expect(screen.queryByRole("status", { name: "" })?.textContent ?? "").not.toMatch(/লোড হচ্ছে|Loading/));
      expect(await axeViolations(view.container), path).toEqual([]);
      cleanup();
    }
    const view = asDoctor("/doctor", "en"); // the shared flow helper speaks English; the language is switched after
    await openPatient();
    if (lang === "bn") fireEvent.click(screen.getByRole("button", { name: "Change language: বাংলা" }));
    for (const tab of lang === "bn" ? ["সারাংশ", "টাইমলাইন", "খুঁজুন", "নিরাপত্তা সতর্কতা"] : ["Summary", "Timeline", "Search", "Safety alerts"]) {
      fireEvent.click(within(screen.getByRole("navigation", { name: lang === "bn" ? "রেকর্ডের অংশ" : "Record sections" })).getByRole("link", { name: tab }));
      await waitFor(() => expect(screen.queryByText(lang === "bn" ? "লোড হচ্ছে…" : "Loading…")).toBeNull());
      expect(await axeViolations(view.container), tab).toEqual([]);
    }
  });
});
