import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ApiRequest, Transport } from "../api/client";
import { MOCK_ADMIN_PHONE, MOCK_CODE, MOCK_DOCTOR_PHONE, MOCK_PASSWORD, mockTransport } from "../api/mock";
import { ADMIN_TOKEN, axeViolations, DOCTOR_TOKEN, renderApp, secondStep } from "../test-utils";

// Owner request 2026-12-26 (2.1): staff give a code from an authenticator app after the password.
afterEach(() => {
  cleanup();
  localStorage.clear();
});

const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

async function password(phone: string, path = "/doctor/login", transport: Transport = mockTransport()) {
  const view = renderApp(path, { lang: "en", transport });
  type("Mobile number", phone);
  type("Password", MOCK_PASSWORD);
  click("Sign in");
  await screen.findByRole("heading", { level: 1, name: "Enter the code from your phone" });
  return view;
}

describe("the staff's second step", () => {
  it("nothing of the portal is asked for before the code; a wrong one is said under its box", async () => {
    const inner = mockTransport();
    const seen: ApiRequest[] = [];
    const { container } = await password(MOCK_DOCTOR_PHONE, "/doctor/login", (r) => { seen.push(r); return inner(r); });
    expect(await axeViolations(container)).toEqual([]);
    type("Code from the app", "000000");
    click("Continue");
    expect((await screen.findByRole("alert")).textContent).toMatch("That code is wrong or has expired.");
    expect(screen.getByLabelText("Code from the app").getAttribute("aria-invalid")).toBe("true");
    expect(seen.filter((r) => !r.path.startsWith("/auth/"))).toEqual([]);
    await secondStep();
    expect(await screen.findByText("Request patient consent")).toBeTruthy();
  });

  it("Bangla digits are fine, and signing out there leads back to sign-in", async () => {
    await password(MOCK_DOCTOR_PHONE);
    type("Code from the app", "\u09e7\u09e8\u09e9\u09ea\u09eb\u09ec");
    click("Continue");
    expect(await screen.findByText("Request patient consent")).toBeTruthy();
    cleanup();
    await password(MOCK_DOCTOR_PHONE);
    click("Sign out");
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeTruthy();
  });

  it("a reload between the password and the code asks for the code again", async () => {
    const transport = mockTransport();
    await password(MOCK_DOCTOR_PHONE, "/doctor/login", transport);
    cleanup();
    renderApp("/doctor", { lang: "en", transport });
    expect(await screen.findByLabelText("Code from the app")).toBeTruthy();
  });

  for (const lang of ["bn", "en"] as const) {
    it(`moving to another phone: off with the password, a new QR and key, recovery codes shown once (${lang})`, async () => {
      const { container } = renderApp("/doctor/account", { lang, token: DOCTOR_TOKEN });
      const say = (bn: string, en: string) => (lang === "bn" ? bn : en);
      fireEvent.click(await screen.findByRole("button", { name: say("অন্য ফোনে চালু করুন", "Set it up on another phone") }));
      const box = document.getElementById("second-password") as HTMLInputElement;
      fireEvent.change(box, { target: { value: MOCK_PASSWORD } });
      fireEvent.submit(box.closest("form")!);
      expect(await screen.findByRole("heading", { level: 1, name: say("দুই ধাপের লগইন চালু করুন", "Turn on two-step sign-in") })).toBeTruthy();
      const qr = await screen.findByRole("img", { name: say("authenticator অ্যাপের জন্য QR কোড", "QR code for the authenticator app") });
      expect(qr.getAttribute("src")).toMatch(/^data:image\/svg/); // drawn in the page
      expect(await axeViolations(container)).toEqual([]);
      await secondStep();
      const title = await screen.findByRole("heading", { name: say("উদ্ধার কোডগুলো রেখে দিন", "Keep your recovery codes") });
      await waitFor(() => expect(document.activeElement).toBe(title));
      expect(container.querySelectorAll(".recovery-codes li")).toHaveLength(10);
      const go = screen.getByRole("button", { name: say("এগিয়ে যান", "Continue") }) as HTMLButtonElement;
      expect(go.disabled).toBe(true);
      fireEvent.click(screen.getByRole("checkbox"));
      fireEvent.click(go);
      expect(await screen.findByText(say("চালু আছে। উদ্ধার কোড বাকি ১০টি।", "On. Recovery codes left: 10."))).toBeTruthy();
    });
  }

  it("an admin clears a staff member's, after a question", async () => {
    const inner = mockTransport();
    const seen: string[] = [];
    renderApp("/console/staff", { lang: "en", token: ADMIN_TOKEN, transport: (r) => { seen.push(`${r.method} ${r.path}`); return inner(r); } });
    fireEvent.click((await screen.findAllByRole("button", { name: "Clear two-step sign-in" }))[0]);
    const dialog = screen.getByRole("alertdialog");
    expect(seen.some((r) => r.endsWith("/2fa/reset"))).toBe(false);
    fireEvent.click(within(dialog).getByRole("button", { name: "Clear two-step sign-in" }));
    expect(await screen.findByText(/^Cleared\./)).toBeTruthy();
    expect(seen.filter((r) => /^POST \/admin\/users\/[^/]+\/2fa\/reset$/.test(r))).toHaveLength(1);
  });

  it("a token from before the step was switched on is renewed, and the code is asked for", async () => {
    const inner = mockTransport();
    let old = true;
    const transport: Transport = async (r) => {
      if (r.path === "/auth/refresh" || r.path.startsWith("/auth/password")) return inner(r);
      return old && r.headers.Authorization ? { status: 403, body: { code: "second_factor_required", message: "x", details: {} } } : inner(r);
    };
    await inner({ method: "POST", path: "/auth/password/login", headers: { "X-SwasthyoID-CSRF": "1" },
                  body: { phone: MOCK_ADMIN_PHONE, password: MOCK_PASSWORD, device_id: "d", account: "staff" } }); // its cookie
    renderApp("/console", { lang: "en", token: ADMIN_TOKEN, transport });
    expect(await screen.findByLabelText("Code from the app")).toBeTruthy();
    old = false;
    expect(MOCK_CODE).toMatch(/^\d{6}$/);
  });
});
