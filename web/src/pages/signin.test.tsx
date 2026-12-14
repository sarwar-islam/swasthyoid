import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ApiRequest, Transport } from "../api/client";
import { MOCK_CODE, MOCK_PHONE, MOCK_VERIFIER_PHONE, mockTransport } from "../api/mock";
import { axeViolations, DOCTOR_TOKEN, PATIENT_TOKEN, renderApp } from "../test-utils";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

/** The mock, recording requests; `answer` may replace a response. */
function server(answer: (r: ApiRequest) => { status: number; body: unknown } | undefined = () => undefined) {
  const inner = mockTransport();
  const seen: ApiRequest[] = [];
  const transport: Transport = async (r) => {
    seen.push(r);
    return answer(r) ?? inner(r);
  };
  return { seen, transport, sent: (path: string) => seen.filter((r) => r.path === path) };
}
const refuse = (path: string, status: number, code: string) => (r: ApiRequest) =>
  (r.path === path ? { status, body: { code, message: "x", details: {} } } : undefined);

async function enterCode(button: string, code = MOCK_CODE) {
  await screen.findByLabelText("One-time code");
  type("One-time code", code);
  click(button);
}

describe("sign up", () => {
  it("a patient gives the details and the number once, and one code opens the account", async () => {
    const { sent, transport } = server();
    renderApp("/patient/register", { lang: "en", transport });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Create patient account");
    expect((screen.getByLabelText("Sex") as HTMLSelectElement).value).toBe("");
    type("Full name", "Synthetic Person");
    type("Date of birth", "1990-01-01");
    type("Mobile number", "+8801799999999");
    expect((screen.getByRole("button", { name: "Send code" }) as HTMLButtonElement).disabled).toBe(true);
    type("Sex", "M");
    click("Send code");
    await enterCode("Create account");
    expect(await screen.findByText("Your Health ID")).toBeTruthy();
    expect(sent("/auth/otp/request")).toHaveLength(1);
    const devices = [...sent("/auth/otp/request"), ...sent("/auth/otp/verify")].map((r) => (r.body as { device_id: string }).device_id);
    expect(devices[0]).toBeTruthy();
    expect(devices[1]).toBe(devices[0]); // the server accepts a code only from the device that asked for it
    expect(sent("/auth/otp/verify").map((r) => (r.body as { profile: object }).profile))
      .toEqual([{ name: "Synthetic Person", dob: "1990-01-01", sex: "M", language: "en" }]);
  });

  it.each(["2999-01-01", "1899-12-31"])("a date of birth of %s is stopped before a code is sent", async (dob) => {
    const { sent, transport } = server();
    renderApp("/patient/register", { lang: "en", transport });
    type("Full name", "Synthetic Person");
    type("Date of birth", dob);
    type("Sex", "O");
    type("Mobile number", "01799999999");
    click("Send code");
    expect((await screen.findByRole("alert")).textContent).toMatch("That date of birth isn't right");
    expect(screen.getByLabelText("Date of birth").getAttribute("aria-invalid")).toBe("true");
    expect(sent("/auth/otp/request")).toHaveLength(0);
  });

  it("a doctor applies with a name and a number; the console has no sign-up", async () => {
    const { sent, transport } = server();
    renderApp("/doctor/register", { lang: "en", transport });
    type("Full name", "Dr. New Synthetic");
    type("Mobile number", "+8801900000099");
    click("Send code");
    await enterCode("Create account");
    expect(await screen.findByText(/Submit your BMDC registration number/)).toBeTruthy();
    expect((sent("/auth/otp/verify")[0].body as { staff: object }).staff).toEqual({ role: "doctor", name: "Dr. New Synthetic" });
    cleanup();
    renderApp("/console/login", { lang: "en" });
    expect(screen.queryByText("New here?")).toBeNull();
  });
});

describe("who is signed in already", () => {
  it("a verifier who signs in on the doctor page is told so, and can go to their own page", async () => {
    const { container } = renderApp("/doctor/login", { lang: "en" });
    type("Mobile number", MOCK_VERIFIER_PHONE);
    click("Send code");
    await enterCode("Sign in");
    expect(await screen.findByText("You are signed in as “Verifier”. This page is for “Doctor” accounts.")).toBeTruthy();
    const go = screen.getByRole("button", { name: "Go to my pages" }); // the form is gone: focus moves here, with the message
    expect(document.activeElement).toBe(go);
    expect(document.getElementById(go.getAttribute("aria-describedby")!)!.textContent).toMatch("You are signed in as");
    expect(await axeViolations(container)).toEqual([]);
    click("Go to my pages");
    expect(await screen.findByRole("heading", { name: "Start with the patient present" })).toBeTruthy();
  });

  it("or can sign out there and enter another number", async () => {
    renderApp("/verifier/login", { lang: "en", token: DOCTOR_TOKEN });
    click("Sign out and use another number");
    expect((await screen.findByLabelText("Mobile number") as HTMLInputElement).value).toBe("");
  });

  it("someone with a live session goes straight to their page, also after a reload", async () => {
    renderApp("/patient/login", { lang: "en", signedIn: true });
    expect(await screen.findByText("Your Health ID")).toBeTruthy();
    cleanup();
    const { transport } = server((r) => (r.path === "/auth/refresh" ? { status: 200, body: { access_token: PATIENT_TOKEN } } : undefined));
    renderApp("/patient/login", { lang: "en", transport });
    expect(await screen.findByText("Your Health ID")).toBeTruthy();
  });

  it("opening another account on the same phone says who is signed in, and keeps what was typed", async () => {
    let answer = () => {};
    const inner = mockTransport();
    const transport: Transport = (r) => (r.path !== "/auth/refresh" ? inner(r)
      : new Promise((ok) => { answer = () => ok({ status: 200, body: { access_token: PATIENT_TOKEN } }); }));
    const { container } = renderApp("/patient/register", { lang: "en", transport });
    type("Full name", "Synthetic Mother");
    answer(); // the server finds the live session while the form is being filled in
    expect(await screen.findByText(/You are already signed in/)).toBeTruthy();
    expect(screen.queryByText("Your Health ID")).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
    click("Sign out and use another number");
    expect((await screen.findByLabelText("Full name") as HTMLInputElement).value).toBe("Synthetic Mother");
    type("Date of birth", "1960-01-01");
    type("Sex", "F");
    type("Mobile number", "01799999999");
    click("Send code");
    await enterCode("Create account");
    expect(await screen.findByText("Your Health ID")).toBeTruthy(); // after the code, straight to the new account
  });
});

describe("errors say what happened", () => {
  it("a locked code asks for a new one, not for another try", async () => {
    renderApp("/patient/login", { lang: "en", transport: server(refuse("/auth/otp/verify", 429, "too_many_attempts")).transport });
    type("Mobile number", MOCK_PHONE);
    click("Send code");
    await enterCode("Sign in");
    expect((await screen.findByRole("alert")).textContent).toMatch("Too many wrong codes, so this code no longer works.");
    expect(screen.queryByText(/Enter the six-digit code/)).toBeNull();
  });

  it("with SMS off it says so, and does not blame the number", async () => {
    renderApp("/patient/login", { lang: "en", transport: server(refuse("/auth/otp/request", 503, "code_delivery_unavailable")).transport });
    type("Mobile number", MOCK_PHONE);
    click("Send code");
    expect((await screen.findByRole("alert")).textContent).toMatch("SMS is not switched on yet");
    expect(screen.queryByText(/Enter an 11-digit/)).toBeNull();
    expect(screen.getByLabelText("Mobile number").getAttribute("aria-invalid")).toBe("false");
  });
});

describe("the page around the form", () => {
  for (const lang of ["bn", "en"] as const) {
    it(`has a way home, steps, help, the other portals and its own tab title (${lang})`, async () => {
      for (const path of ["/patient/login", "/patient/register", "/doctor/register", "/verifier/register"]) {
        const { container } = renderApp(path, { lang });
        expect(screen.getByRole("link", { name: /SwasthyoID/ }).getAttribute("href")).toBe("/");
        expect(container.querySelectorAll(".auth-steps [aria-current=step]")).toHaveLength(1);
        expect(screen.getByText(lang === "en" ? "Not getting the code?" : "কোড পাচ্ছেন না?")).toBeTruthy();
        expect(screen.getByRole("navigation").querySelectorAll("a")).toHaveLength(3);
        expect(document.title).toBe(`${screen.getByRole("heading", { level: 1 }).textContent} · ${
          { patient: lang === "en" ? "Patient" : "রোগী", doctor: lang === "en" ? "Doctor" : "ডাক্তার",
            verifier: lang === "en" ? "Verifier / CHW" : "যাচাইকারী / স্বাস্থ্যকর্মী" }[path.split("/")[1]]} · SwasthyoID`);
        expect(await axeViolations(container)).toEqual([]);
        cleanup();
      }
      await waitFor(() => expect(document.title).toBe("SwasthyoID"));
    });
  }
});
