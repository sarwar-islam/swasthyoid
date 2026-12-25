import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ApiRequest, Transport } from "../api/client";
import { MOCK_ADMIN_PHONE, MOCK_CODE, MOCK_DOCTOR_PHONE, MOCK_PASSWORD, MOCK_PHONE, MOCK_REVIEWER_PHONE, MOCK_VERIFIER_PHONE, mockTransport } from "../api/mock";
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
  it("a patient gives the details, the number and a password, and is in at once: no code", async () => {
    const { sent, transport } = server();
    const { container } = renderApp("/patient/register", { lang: "en", transport });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Create patient account");
    expect((screen.getByLabelText("Sex") as HTMLSelectElement).value).toBe("");
    type("Full name", "Synthetic Person");
    type("Date of birth", "01/01/1990");
    type("Mobile number", "+8801799999999");
    type("Password", "01799999999"); // their own number
    expect((screen.getByRole("button", { name: "Create account" }) as HTMLButtonElement).disabled).toBe(true);
    type("Sex", "M");
    click("Create account");
    expect((await screen.findByRole("alert")).textContent).toMatch("too short or too easy");
    expect(screen.getByLabelText("Password").getAttribute("aria-invalid")).toBe("true");
    type("Email (optional)", "not an email");
    type("Password", "a synthetic one");
    click("Create account");
    expect((await screen.findByRole("alert")).textContent).toMatch("That email address isn't right");
    expect(screen.getByLabelText("Email (optional)").getAttribute("aria-invalid")).toBe("true");
    expect(await axeViolations(container)).toEqual([]);
    expect(sent("/auth/password/register")).toHaveLength(0);
    type("Email (optional)", "synthetic@example.test");
    click("Create account");
    expect(await screen.findByText("Your Health ID")).toBeTruthy();
    expect(sent("/auth/password/register").map((r) => r.body)).toEqual([{ phone: "+8801799999999", password: "a synthetic one",
      device_id: expect.any(String), account: "patient", profile: { name: "Synthetic Person", dob: "1990-01-01", sex: "M", language: "en", email: "synthetic@example.test" } }]);
  });

  it("a number that has an account already is told so, under the number", async () => {
    renderApp("/patient/register", { lang: "en" });
    type("Full name", "Synthetic Person");
    type("Date of birth", "01/01/1990");
    type("Sex", "F");
    type("Mobile number", MOCK_PHONE);
    type("Password", "a synthetic one");
    click("Create account");
    expect((await screen.findByRole("alert")).textContent).toMatch("This number already has an account.");
    expect(screen.getByLabelText("Mobile number").getAttribute("aria-invalid")).toBe("false"); // not a typing mistake
    expect(screen.getByLabelText("Mobile number").getAttribute("aria-describedby")).toContain("phone-error");
  });

  // audit M-05: typed day first in every browser, never the browser's own date order
  it.each(["01/01/2999", "31/12/1899", "31/02/1990", "1990-01-01", "13/13/1990"])("a date of birth of %s is stopped before anything is sent", async (dob) => {
    const { sent, transport } = server();
    renderApp("/patient/register", { lang: "en", transport });
    type("Full name", "Synthetic Person");
    type("Date of birth", dob);
    type("Sex", "O");
    type("Mobile number", "01799999999");
    type("Password", "a synthetic one");
    click("Create account");
    expect((await screen.findByRole("alert")).textContent).toMatch("That date of birth isn't right");
    expect(screen.getByLabelText("Date of birth").getAttribute("aria-invalid")).toBe("true");
    expect(sent("/auth/password/register")).toHaveLength(0);
  });

  it("a doctor applies with a name, a number and a password, no code; the console has no sign-up", async () => {
    const { sent, transport } = server();
    renderApp("/doctor/register", { lang: "en", transport });
    type("Full name", "Dr. New Synthetic");
    type("Mobile number", "+8801900000099");
    type("Password", "12345678");
    click("Create account");
    expect((await screen.findByRole("alert")).textContent).toMatch("too short or too easy");
    type("Password", "a synthetic one");
    click("Create account");
    expect(await screen.findByText(/Submit your BMDC registration number/)).toBeTruthy();
    expect(sent("/auth/password/register").map((r) => r.body)).toEqual([{ phone: "+8801900000099", password: "a synthetic one",
      device_id: expect.any(String), account: "staff", staff: { role: "doctor", name: "Dr. New Synthetic" } }]);
    cleanup();
    renderApp("/console/login", { lang: "en" });
    expect(screen.queryByText("New here?")).toBeNull();
  });
});

describe("who is signed in already", () => {
  it("a verifier who signs in on the doctor page is told so, and can go to their own page", async () => {
    const { container } = renderApp("/doctor/login", { lang: "en" });
    type("Mobile number", MOCK_VERIFIER_PHONE);
    type("Password", MOCK_PASSWORD);
    click("Sign in");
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
    type("Date of birth", "1/1/1960");
    type("Sex", "F");
    type("Mobile number", "01799999999");
    type("Password", "a synthetic one");
    click("Create account");
    expect(await screen.findByText("Your Health ID")).toBeTruthy(); // straight to the new account
  });
});

describe("a patient's password", () => {
  const fill = (password: string) => { type("Mobile number", MOCK_PHONE); type("Password", password); click("Sign in"); };

  it("the number and the password sign in, on any device, with no code", async () => {
    const { sent, transport } = server();
    const { container } = renderApp("/patient/login", { lang: "en", transport });
    expect(container.querySelector(".auth-steps")).toBeNull(); // one step
    fill("not the password");
    expect((await screen.findByRole("alert")).textContent).toMatch("The number or the password isn't right.");
    expect(screen.getByLabelText("Password").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByLabelText("Mobile number").getAttribute("aria-invalid")).toBe("false");
    expect(await axeViolations(container)).toEqual([]);
    fill(MOCK_PASSWORD);
    expect(await screen.findByText("Your Health ID")).toBeTruthy();
    expect(sent("/auth/password/login").at(-1)!.body).toMatchObject({ phone: MOCK_PHONE, password: MOCK_PASSWORD });
  });

  it("a forgotten one is replaced with a code from the email", async () => {
    const { sent, transport } = server();
    const { container } = renderApp("/patient/login", { lang: "en", transport });
    type("Mobile number", MOCK_PHONE);
    click("Forgot your password?");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Set a new password");
    expect((screen.getByLabelText("Mobile number") as HTMLInputElement).value).toBe(MOCK_PHONE);
    click("Send code");
    expect(await screen.findByText(/If this number's account has an email, a code was sent there/)).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
    type("One-time code", MOCK_CODE);
    type("New password", "short");
    click("Save password and sign in");
    expect((await screen.findByRole("alert")).textContent).toMatch("too short or too easy");
    fireEvent.click(screen.getByLabelText("Show password"));
    expect(screen.getByLabelText("New password").getAttribute("type")).toBe("text");
    type("New password", "another synthetic");
    click("Save password and sign in");
    expect(await screen.findByText("Your Health ID")).toBeTruthy();
    expect(sent("/auth/password/forgot")).toHaveLength(1);
    expect(sent("/auth/password/reset")[0].body).toMatchObject({ phone: MOCK_PHONE, code: MOCK_CODE, new_password: "another synthetic" });
    expect(JSON.stringify({ ...localStorage })).not.toMatch("another synthetic");
  });
});

describe("every staff member signs in the same way", () => {
  it.each([["/doctor/login", MOCK_DOCTOR_PHONE], ["/verifier/login", MOCK_VERIFIER_PHONE], ["/console/login", MOCK_REVIEWER_PHONE],
    ["/console/login", MOCK_ADMIN_PHONE]])("%s %s: the number and the password, no code", async (path, phone) => {
    const { seen, sent, transport } = server();
    renderApp(path, { lang: "en", transport });
    expect(screen.getByText(/Ask an admin\. They set a new password/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send code" })).toBeNull();
    type("Mobile number", phone);
    type("Password", "not the password");
    click("Sign in");
    expect((await screen.findByRole("alert")).textContent).toMatch("The number or the password isn't right.");
    type("Password", MOCK_PASSWORD);
    click("Sign in");
    expect(await screen.findByRole("button", { name: "Sign out" })).toBeTruthy();
    expect(sent("/auth/password/login").at(-1)!.body).toMatchObject({ phone, password: MOCK_PASSWORD, account: "staff" });
    expect(seen.some((r) => r.path.startsWith("/auth/otp"))).toBe(false);
  });
});

describe("errors say what happened", () => {
  const toReset = async () => {
    type("Mobile number", MOCK_PHONE);
    click("Forgot your password?");
    click("Send code");
    await screen.findByLabelText("One-time code");
  };

  it("a locked code asks for a new one, not for another try", async () => {
    renderApp("/patient/login", { lang: "en", transport: server(refuse("/auth/password/reset", 429, "too_many_attempts")).transport });
    await toReset();
    type("New password", "another synthetic");
    await enterCode("Save password and sign in");
    expect((await screen.findByRole("alert")).textContent).toMatch("Too many wrong codes, so this code no longer works.");
    expect(screen.queryByText(/Enter the six-digit code/)).toBeNull();
  });

  it("with email off it says so, and does not blame the number", async () => {
    renderApp("/patient/login", { lang: "en", transport: server(refuse("/auth/password/forgot", 503, "email_unavailable")).transport });
    type("Mobile number", MOCK_PHONE);
    click("Forgot your password?");
    click("Send code");
    expect((await screen.findByRole("alert")).textContent).toMatch("Email is not set up on this server yet");
    expect(screen.queryByText(/Enter an 11-digit/)).toBeNull();
    expect(screen.getByLabelText("Mobile number").getAttribute("aria-invalid")).toBe("false");
  });
});

describe("the page around the form", () => {
  for (const lang of ["bn", "en"] as const) {
    it(`has a way home, help, the other portals and its own tab title (${lang})`, async () => {
      for (const path of ["/patient/login", "/patient/register", "/doctor/login", "/doctor/register", "/verifier/register"]) {
        const { container } = renderApp(path, { lang });
        expect(screen.getByRole("link", { name: /SwasthyoID/ }).getAttribute("href")).toBe("/");
        expect(container.querySelector(".auth-steps")).toBeNull(); // one step each, with no code
        expect(screen.queryAllByText(lang === "en" ? "Forgot your password?" : "পাসওয়ার্ড ভুলে গেছেন?")).toHaveLength(path.endsWith("/login") ? 1 : 0);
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
