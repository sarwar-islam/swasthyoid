import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ApiRequest, Transport } from "../api/client";
import { MOCK_ADMIN_PHONE, MOCK_DOCTOR_PHONE, MOCK_PASSWORD, MOCK_PHONE, MOCK_REVIEWER_PHONE, MOCK_VERIFIER_PHONE, mockTransport } from "../api/mock";
import { POLICY_VERSION } from "../policy";
import { axeViolations, cameBefore, DOCTOR_TOKEN, PATIENT_TOKEN, renderApp, secondStep } from "../test-utils";

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
/** A date of birth typed or pasted whole into the first box. */
const born = (date: string) => type("Day", date);
const boxes = () => ["Day", "Month", "Year"].map((name) => (screen.getByLabelText(name) as HTMLInputElement).value);
const describedBy = (label: string) => screen.getByLabelText(label).getAttribute("aria-describedby")!.split(" ")
  .map((id) => document.getElementById(id)?.textContent ?? "").join(" ");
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

describe("sign up", () => {
  it("a patient gives the details, the number and a password, and is in at once: no code", async () => {
    const { sent, transport } = server();
    const { container } = renderApp("/patient/register", { lang: "en", transport });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Create patient account");
    expect((screen.getByLabelText("Sex") as HTMLSelectElement).value).toBe("");
    type("Full name", "Synthetic Person");
    born("01/01/1990");
    expect(boxes()).toEqual(["01", "01", "1990"]);
    type("Mobile number", "+8801799999999");
    type("Password", "01799999999"); // their own number
    type("Sex", "M");
    fireEvent.click(screen.getByRole("checkbox", { name: /I have read and accept/ }));
    click("Create account");
    expect(describedBy("Password")).toMatch("too short or too easy");
    expect(screen.getByLabelText("Password").getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(screen.getByLabelText("Password"));
    expect(await axeViolations(container)).toEqual([]);
    expect(sent("/auth/password/register")).toHaveLength(0);
    type("Password", "a synthetic one");
    click("Create account");
    expect(await screen.findByText("Your Health ID")).toBeTruthy();
    expect(sent("/auth/password/register").map((r) => r.body)).toEqual([{ phone: "+8801799999999", password: "a synthetic one",
      device_id: expect.any(String), account: "patient", policy_version: POLICY_VERSION, profile: { name: "Synthetic Person", dob: "1990-01-01", sex: "M", language: "en" } }]);
  });

  it("a number that has an account already is told so, under the number", async () => {
    renderApp("/patient/register", { lang: "en" });
    type("Full name", "Synthetic Person");
    born("01/01/1990");
    type("Sex", "F");
    type("Mobile number", MOCK_PHONE);
    type("Password", "a synthetic one");
    fireEvent.click(screen.getByRole("checkbox", { name: /I have read and accept/ }));
    click("Create account");
    expect((await screen.findByRole("alert")).textContent).toMatch("This number already has an account.");
    expect(screen.getByLabelText("Mobile number").getAttribute("aria-invalid")).toBe("false"); // not a typing mistake
    expect(screen.getByLabelText("Mobile number").getAttribute("aria-describedby")).toContain("phone-refused");
  });

  // audit M-05: typed day first in every browser, never the browser's own date order
  it.each(["01/01/2999", "31/12/1899", "31/02/1990", "01/01/90", "13/13/1990", ""])("a date of birth of %s is stopped before anything is sent", async (dob) => {
    const { sent, transport } = server();
    renderApp("/patient/register", { lang: "en", transport });
    type("Full name", "Synthetic Person");
    if (dob) born(dob);
    type("Sex", "O");
    type("Mobile number", "01799999999");
    type("Password", "a synthetic one");
    fireEvent.click(screen.getByRole("checkbox", { name: /I have read and accept/ }));
    click("Create account");
    expect(describedBy("Day")).toMatch("That date of birth isn't right");
    expect(screen.getByLabelText("Year").getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(screen.getByLabelText("Day"));
    expect(sent("/auth/password/register")).toHaveLength(0);
  });

  it("a doctor applies with a name, a number and a password, no code; the console has no sign-up", async () => {
    const { sent, transport } = server();
    renderApp("/doctor/register", { lang: "en", transport });
    type("Full name", "Dr. New Synthetic");
    type("Mobile number", "+8801900000099");
    type("Password", "12345678");
    fireEvent.click(screen.getByRole("checkbox", { name: /I have read and accept/ }));
    click("Create account");
    expect(describedBy("Password")).toMatch("too short or too easy");
    type("Password", "a synthetic one");
    click("Create account");
    await secondStep(); // the first time: setting it up
    fireEvent.click(await screen.findByRole("checkbox", { name: "I have kept these codes" }));
    click("Continue");
    expect(await screen.findByText(/Submit your BMDC registration number/)).toBeTruthy();
    expect(sent("/auth/password/register").map((r) => r.body)).toEqual([{ phone: "+8801900000099", password: "a synthetic one",
      device_id: expect.any(String), account: "staff", policy_version: POLICY_VERSION, staff: { role: "doctor", name: "Dr. New Synthetic" } }]);
    cleanup();
    renderApp("/console/login", { lang: "en" });
    expect(screen.queryByText("New here?")).toBeNull();
  });
});

describe("the forms say what is wrong", () => {
  const leave = (label: string) => fireEvent.blur(screen.getByLabelText(label));

  it("on leaving a field, politely, and not before", async () => {
    const { container } = renderApp("/patient/register", { lang: "en" });
    type("Day", "99"); type("Month", "99"); type("Year", "2090");
    fireEvent.blur(screen.getByLabelText("Day"), { relatedTarget: screen.getByLabelText("Month") }); // still in the date
    type("Mobile number", "123");
    expect(container.querySelectorAll('[aria-invalid="true"]')).toHaveLength(0);
    leave("Year");
    leave("Mobile number");
    expect(describedBy("Year")).toMatch("That date of birth isn't right");
    expect(describedBy("Mobile number")).toMatch("Enter a valid mobile number. Enter an 11-digit mobile number");
    expect(screen.getByLabelText("Mobile number").getAttribute("aria-invalid")).toBe("true");
    expect(document.getElementById("phone-error")!.getAttribute("aria-live")).toBe("polite");
    expect(await axeViolations(container)).toEqual([]);
    type("Mobile number", "০১৭৯৯-৯৯৯৯৯৯"); // Bangla digits, with a dash
    expect(screen.getByLabelText("Mobile number").getAttribute("aria-invalid")).toBe("false");
  });

  it("an empty form can be sent: every problem is shown and the first field gets the focus", () => {
    const { container } = renderApp("/patient/register", { lang: "en" });
    click("Create account");
    expect(document.activeElement).toBe(screen.getByLabelText("Full name"));
    expect([...container.querySelectorAll('[aria-invalid="true"]')].map((f) => f.id)).toEqual(["name", "dob-day", "dob-month", "dob-year", "sex", "phone", "password", "agree"]);
    cleanup();
    renderApp("/doctor/login", { lang: "en" });
    click("Sign in");
    expect(document.activeElement).toBe(screen.getByLabelText("Mobile number"));
    expect(describedBy("Password")).toMatch("Enter your password.");
  });

  it("Bangla digits are sent as the server keeps them, and two quick presses send once", async () => {
    const { sent, transport } = server();
    renderApp("/patient/login", { lang: "en", transport });
    type("Mobile number", "০১৭০০ ০০০০০১");
    type("Password", MOCK_PASSWORD);
    const form = screen.getByLabelText("Password").closest("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(await screen.findByText("Your Health ID")).toBeTruthy();
    expect(sent("/auth/password/login").map((r) => (r.body as { phone: string }).phone)).toEqual([MOCK_PHONE]);
  });

  it.each([["17/08/1965", ["17", "08", "1965"]], ["1965-08-17", ["17", "08", "1965"]], ["১৭.০৮.১৯৬৫", ["17", "08", "1965"]]])(
    "a whole date pasted into any box fills all three: %s", (text, want) => {
      renderApp("/patient/register", { lang: "en" });
      type("Year", "19");
      fireEvent.paste(screen.getByLabelText("Year"), { clipboardData: { getData: () => text } });
      expect(boxes()).toEqual(want);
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
    await secondStep();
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
    cameBefore("patient");
    const { transport } = server((r) => (r.path === "/auth/refresh" ? { status: 200, body: { access_token: PATIENT_TOKEN } } : undefined));
    renderApp("/patient/login", { lang: "en", transport });
    expect(await screen.findByText("Your Health ID")).toBeTruthy();
  });

  it("opening another account on the same phone says who is signed in, and keeps what was typed", async () => {
    let answer = () => {};
    const inner = mockTransport();
    const transport: Transport = (r) => (r.path !== "/auth/refresh" ? inner(r)
      : new Promise((ok) => { answer = () => ok({ status: 200, body: { access_token: PATIENT_TOKEN } }); }));
    cameBefore("patient");
    const { container } = renderApp("/patient/register", { lang: "en", transport });
    type("Full name", "Synthetic Mother");
    answer(); // the server finds the live session while the form is being filled in
    expect(await screen.findByText(/You are already signed in/)).toBeTruthy();
    expect(screen.queryByText("Your Health ID")).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
    click("Sign out and use another number");
    expect((await screen.findByLabelText("Full name") as HTMLInputElement).value).toBe("Synthetic Mother");
    born("1/1/1960");
    type("Sex", "F");
    type("Mobile number", "01799999999");
    type("Password", "a synthetic one");
    fireEvent.click(screen.getByRole("checkbox", { name: /I have read and accept/ }));
    click("Create account");
    expect(await screen.findByText("Your Health ID")).toBeTruthy(); // straight to the new account
  });
});

describe("a patient's password", () => {
  const fill = (password: string) => { type("Mobile number", MOCK_PHONE); type("Password", password); click("Sign in"); };

  it("the number and the password sign in, on any device, with no code", async () => {
    const { sent, transport } = server();
    const { container } = renderApp("/patient/login", { lang: "en", transport });
    fill("not the password");
    expect((await screen.findByRole("alert")).textContent).toMatch("The number or the password isn't right.");
    expect(screen.getByLabelText("Password").getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByLabelText("Mobile number").getAttribute("aria-invalid")).toBe("false");
    expect(await axeViolations(container)).toEqual([]);
    fill(MOCK_PASSWORD);
    expect(await screen.findByText("Your Health ID")).toBeTruthy();
    expect(sent("/auth/password/login").at(-1)!.body).toMatchObject({ phone: MOCK_PHONE, password: MOCK_PASSWORD });
  });

  it("a forgotten one cannot be recovered, and the page says so before and after", async () => {
    renderApp("/patient/login", { lang: "en" });
    expect(screen.getByText(/A forgotten password can't be recovered/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send code" })).toBeNull();
    cleanup();
    renderApp("/patient/register", { lang: "en" });
    expect(screen.getByText(/Write the password down and keep it safe/)).toBeTruthy();
    expect(screen.queryByLabelText(/email/i)).toBeNull();
  });
});

describe("every staff member signs in the same way", () => {
  it.each([["/doctor/login", MOCK_DOCTOR_PHONE], ["/verifier/login", MOCK_VERIFIER_PHONE], ["/console/login", MOCK_REVIEWER_PHONE],
    ["/console/login", MOCK_ADMIN_PHONE]])("%s %s: the number, the password and the app's code", async (path, phone) => {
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
    await secondStep();
    await waitFor(() => expect(screen.queryByLabelText("Code from the app")).toBeNull());
    expect(await screen.findByRole("button", { name: "Sign out" })).toBeTruthy();
    expect(sent("/auth/password/login").at(-1)!.body).toMatchObject({ phone, password: MOCK_PASSWORD, account: "staff" });
    expect(seen.some((r) => r.path.startsWith("/auth/otp"))).toBe(false);
  });
});

describe("the page around the form", () => {
  for (const lang of ["bn", "en"] as const) {
    it(`has a way home, help, the other portals and its own tab title (${lang})`, async () => {
      for (const path of ["/patient/login", "/patient/register", "/doctor/login", "/doctor/register", "/verifier/register"]) {
        const { container } = renderApp(path, { lang });
        expect(screen.getByRole("link", { name: /SwasthyoID/ }).getAttribute("href")).toBe("/");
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
