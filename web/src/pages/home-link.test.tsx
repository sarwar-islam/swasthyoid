import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryRouter, useLocation, useNavigate } from "react-router";
import { AppRoutes } from "../App";
import type { ApiRequest, Transport } from "../api/client";
import { mockTransport } from "../api/mock";
import { I18nProvider } from "../i18n/i18n";
import { homeOf, SessionProvider } from "../session";
import { axeViolations, DOCTOR_TOKEN, PATIENT_TOKEN } from "../test-utils";
import { ThemeProvider } from "../theme";

// Owner request 2026-12-15: the brand and the landing page's sign-in link follow the session, so a signed-in user is never
// shown "Sign in" and the brand takes them to their own home. The guards are unchanged.
afterEach(() => {
  cleanup();
  localStorage.clear();
});

/** The app with the current path on screen and the browser's back and forward buttons. */
function Probe() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  return (<div data-testid="probe">
    <output>{pathname}</output>
    <button type="button" onClick={() => navigate(-1)}>back</button>
    <button type="button" onClick={() => navigate(1)}>forward</button>
  </div>);
}

function open(path: string, { token = null, transport = mockTransport() }: { token?: string | null; transport?: Transport } = {}) {
  return render(
    <ThemeProvider><I18nProvider initial="en"><SessionProvider transport={transport} initialToken={token}>
      <MemoryRouter initialEntries={[path]}><AppRoutes /><Probe /></MemoryRouter>
    </SessionProvider></I18nProvider></ThemeProvider>);
}

const probe = () => within(screen.getByTestId("probe"));
const at = (path: string) => waitFor(() => expect(probe().getByRole("status").textContent).toBe(path));
const brand = () => document.querySelector("header a.brand")!.getAttribute("href");
const header = () => within(document.querySelector("header")!);

/** A server whose refresh cookie belongs to `account` (as after a reload), recording the renewals asked for. */
function cookieFor(account: "patient" | "staff", token: string) {
  const inner = mockTransport();
  const asked: string[] = [];
  const transport: Transport = (r: ApiRequest) => {
    if (r.path !== "/auth/refresh") return inner(r);
    const wanted = (r.body as { account: string }).account;
    asked.push(wanted);
    return Promise.resolve(wanted === account ? { status: 200, body: { access_token: token } }
      : { status: 401, body: { code: "invalid_session", message: "Log in again.", details: {} } });
  };
  return { asked, transport };
}

describe("the brand and the landing link follow the session", () => {
  it("each role's home is its own portal", () => {
    expect(["patient", "doctor", "verifier", "clinical_reviewer", "admin"].map(homeOf))
      .toEqual(["/patient", "/doctor", "/verifier", "/console", "/console"]);
  });

  it("signed out: the brand leads to the landing page, which offers sign-in, never My page", async () => {
    const { container } = open("/");
    expect(await header().findByRole("link", { name: "Sign in" })).toHaveProperty("pathname", "/patient/login");
    expect(screen.queryByRole("link", { name: "My page" })).toBeNull();
    expect(brand()).toBe("/");
    expect(await axeViolations(container)).toEqual([]);
  });

  it("while a reload still looks for the session, neither link shows", async () => {
    const inner = mockTransport();
    open("/", { transport: (r) => (r.path === "/auth/refresh" ? new Promise(() => {}) : inner(r)) });
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(screen.queryByRole("link", { name: "My page" })).toBeNull();
  });

  it("patient: the brand goes home; the landing page says My page and leads there; back and forward keep it", async () => {
    open("/", { token: PATIENT_TOKEN });
    const mine = await header().findByRole("link", { name: "My page" });
    expect(header().queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(brand()).toBe("/patient");
    fireEvent.click(mine);
    await at("/patient");
    await screen.findByText("SID-4827190356");
    expect(brand()).toBe("/patient");
    fireEvent.click(probe().getByRole("button", { name: "back" }));
    await at("/");
    expect(await header().findByRole("link", { name: "My page" })).toBeTruthy();
    fireEvent.click(probe().getByRole("button", { name: "forward" }));
    await at("/patient");
    await screen.findByText("SID-4827190356");
  });

  it("doctor: the brand and My page lead to the doctor's pages", async () => {
    open("/doctor", { token: DOCTOR_TOKEN });
    await waitFor(() => expect(brand()).toBe("/doctor"));
    fireEvent.click(document.querySelector("header a.brand")!);
    await at("/doctor");
    cleanup();
    open("/", { token: DOCTOR_TOKEN });
    fireEvent.click(await header().findByRole("link", { name: "My page" }));
    await at("/doctor");
  });

  it("after a reload the landing page finds the patient's session from the cookie", async () => {
    const { asked, transport } = cookieFor("patient", PATIENT_TOKEN);
    open("/", { transport });
    expect(await header().findByRole("link", { name: "My page" })).toHaveProperty("pathname", "/patient");
    expect(asked).toEqual(["patient"]);
  });

  it("after a reload the landing page finds a doctor's session, asking for the patient's first", async () => {
    const { asked, transport } = cookieFor("staff", DOCTOR_TOKEN);
    open("/", { transport });
    expect(await header().findByRole("link", { name: "My page" })).toHaveProperty("pathname", "/doctor");
    expect(asked).toEqual(["patient", "staff"]); // one renewal at a time
  });

  it("an expired session: the sign-in page, then the brand leads to a landing page that offers sign-in", async () => {
    const inner = mockTransport();
    open("/patient/timeline", { token: PATIENT_TOKEN, transport: async (r) => (r.headers.Authorization
      ? { status: 401, body: { code: "unauthenticated", message: "x", details: {} } } : inner(r)) });
    await at("/patient/login");
    expect(brand()).toBe("/");
    fireEvent.click(document.querySelector("header a.brand")!);
    await at("/");
    expect(await header().findByRole("link", { name: "Sign in" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "My page" })).toBeNull();
  });

  it("an invalid token counts as signed out", async () => {
    open("/", { token: "not-a-token" });
    expect(await header().findByRole("link", { name: "Sign in" })).toBeTruthy();
    expect(brand()).toBe("/");
  });

  it("after sign-out the landing page offers sign-in, and back does not reopen the record", async () => {
    open("/patient", { token: PATIENT_TOKEN });
    await screen.findByText("SID-4827190356");
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    fireEvent.click(await screen.findByRole("button", { name: "Yes, sign out" }));
    await at("/patient/login");
    fireEvent.click(document.querySelector("header a.brand")!);
    await at("/");
    expect(await header().findByRole("link", { name: "Sign in" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "My page" })).toBeNull();
    fireEvent.click(probe().getByRole("button", { name: "back" }));
    fireEvent.click(probe().getByRole("button", { name: "back" }));
    await at("/patient/login");
    expect(screen.queryByText("SID-4827190356")).toBeNull();
  });

  it("a portal's address opened directly still needs its own sign-in", async () => {
    open("/patient/records");
    await at("/patient/login");
    cleanup();
    open("/doctor", { token: PATIENT_TOKEN }); // a patient's token does not open the doctor's pages
    await at("/doctor/login");
  });
});
