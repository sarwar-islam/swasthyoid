import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEPENDENT_HEADER, type ApiRequest, type Transport } from "../../api/client";
import { MOCK_CODE, MOCK_PASSWORD, mockTransport } from "../../api/mock";
import type { Dependent } from "../../api/types";
import { axeViolations, PATIENT_TOKEN, renderApp } from "../../test-utils";

// 6.1: someone without a phone, whose record a guardian keeps. The person whose record is open is named on every page.
beforeEach(() => sessionStorage.clear());
afterEach(cleanup);

const auth = { Authorization: `Bearer ${PATIENT_TOKEN}` };
const CHILD = { name: "Synthetic Child", dob: "2024-02-29", sex: "F", relationship: "child", language: "en", declared: true };
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole("button", { name }));
const fill = (id: string, value: string) => fireEvent.change(document.getElementById(id)!, { target: { value } });
const bar = () => screen.queryByRole("region", { name: "Viewing" });

/** A mock with one child, and everything the app asks of it. */
async function withChild() {
  const inner = mockTransport();
  const child = (await inner({ method: "POST", path: "/dependents", headers: auth, body: CHILD })).body as Dependent;
  const log: Array<ApiRequest & { code?: string }> = [];
  const transport: Transport = async (r) => {
    const answer = await inner(r);
    log.push({ ...r, code: (answer.body as { code?: string } | null)?.code });
    return answer;
  };
  return { inner, transport, child, log };
}

describe("a dependent's record", () => {
  for (const lang of ["bn", "en"] as const) {
    it(`is added with a declared relationship; what is missing is pointed out (${lang})`, async () => {
      const { container } = renderApp("/patient/family", { lang, token: PATIENT_TOKEN });
      const add = lang === "bn" ? "যোগ করুন" : "Add";
      fireEvent.click(await screen.findByRole("button", { name: add }));
      expect(document.activeElement?.id).toBe("fam-name");
      expect(document.getElementById("fam-sure")!.getAttribute("aria-invalid")).toBe("true");
      fill("fam-name", " Synthetic Child ");
      fill("dob-day", "29"); fill("dob-month", "2"); fill("dob-year", "2024");
      fill("fam-sex", "F");
      fill("fam-rel", "child");
      fireEvent.click(document.getElementById("fam-sure")!);
      click(add);
      expect(await screen.findByRole("heading", { name: "Synthetic Child" })).toBeTruthy();
      expect(await axeViolations(container)).toEqual([]);
    });
  }

  it("is named on every page while it is open, and every request is about it and allowed", async () => {
    const { transport, child, log } = await withChild();
    renderApp("/patient/family", { lang: "en", token: PATIENT_TOKEN, transport });
    expect(bar()).toBeNull();
    fireEvent.click(await screen.findByRole("button", { name: "See Synthetic Child's record" }));
    expect(await within(bar()!).findByText("Synthetic Child")).toBeTruthy();
    expect(await screen.findByRole("heading", { level: 1, name: /Synthetic Child/ })).toBeTruthy(); // the home page is theirs
    expect(await screen.findByText(child.health_id)).toBeTruthy();
    cleanup();

    // a reload stays with the same person, on each page of the app
    for (const page of ["", "/timeline", "/capture", "/consent", "/consent?tab=requests", "/consent?tab=past", "/more", "/inbox", "/profile", "/account", "/records",
      "/appointments", "/ask", "/summary", "/trends", "/check", "/vitals", "/care", "/vaccinations", "/symptoms", "/own-history", "/medicine-log", "/visit-note",
      "/medicines", "/lab-tests", "/reminders", "/reminders/phone", "/caregiving", "/help", "/emergency", "/family"]) {
      log.length = 0;
      renderApp(`/patient${page}`, { lang: "en", token: PATIENT_TOKEN, transport });
      expect(await within(bar()!).findByText("Synthetic Child"), page).toBeTruthy();
      await new Promise((done) => setTimeout(done, 20));
      expect(log.filter((r) => ["own_account_only", "not_guardian"].includes(r.code ?? "")).map((r) => r.path), page).toEqual([]);
      expect(log.filter((r) => !/^\/(auth|dependents)/.test(r.path) && r.headers[DEPENDENT_HEADER] !== child.id).map((r) => r.path), page).toEqual([]);
      cleanup();
    }
  }, 30_000);

  it("goes back to one's own record, and leaves nothing of the other one on screen", async () => {
    const { transport, child, log } = await withChild();
    sessionStorage.setItem("swasthyoid.for", child.id);
    const { container } = renderApp("/patient/vitals", { lang: "en", token: PATIENT_TOKEN, transport });
    await within(bar()!).findByText("Synthetic Child");
    expect(await axeViolations(container)).toEqual([]);
    log.length = 0;
    click("Back to my record");
    expect(await screen.findByRole("heading", { level: 1, name: "Family" })).toBeTruthy();
    expect(bar()).toBeNull();
    expect(sessionStorage.getItem("swasthyoid.for")).toBeNull();
    expect(log.some((r) => DEPENDENT_HEADER in r.headers)).toBe(false);
  });

  it("does not take the guardian's own password, number, sessions or offline copy with it", async () => {
    const { transport, child } = await withChild();
    sessionStorage.setItem("swasthyoid.for", child.id);
    localStorage.setItem("swasthyoid.offline", JSON.stringify({ owner: "11111111-1111-4111-8111-111111111111", at: new Date().toISOString() }));
    renderApp("/patient/account", { lang: "en", token: PATIENT_TOKEN, transport });
    expect(await screen.findByRole("button", { name: "See how it works" })).toBeTruthy();
    expect(document.getElementById("pw-current")).toBeNull();
    expect(document.getElementById("phone-new")).toBeNull();
    expect(localStorage.getItem("swasthyoid.offline")).not.toBeNull(); // the guardian's copy is not "another account's"
    localStorage.removeItem("swasthyoid.offline");
  });

  for (const lang of ["bn", "en"] as const) {
    it(`is deleted in words that leave no doubt whose record goes (${lang})`, async () => {
      const { transport, child } = await withChild();
      const say = (bn: string, en: string) => (lang === "bn" ? bn : en);
      const own = say("আপনার অ্যাকাউন্ট|আমার সব তথ্য|আপনার সব রেকর্ড", "your account|my account|all my data|all your");
      sessionStorage.setItem("swasthyoid.for", child.id);
      const { container } = renderApp("/patient/account", { lang, token: PATIENT_TOKEN, transport });
      const open = await screen.findByRole("button", { name: say("কীভাবে মুছবেন দেখুন", "See how it works") });
      await waitFor(() => expect((open as HTMLButtonElement).disabled).toBe(false));
      expect(container.querySelector("main")!.textContent).not.toMatch(new RegExp(own, "i"));
      fireEvent.click(open);
      expect(container.querySelector("main")!.textContent).not.toMatch(new RegExp(own, "i"));
      fill("delete-password", MOCK_PASSWORD);
      fireEvent.click(screen.getByRole("checkbox", { name: say("বুঝেছি, ১৪ দিন পর তাঁর সব তথ্য মুছে যাবে", "I understand that all their data is deleted after 14 days") }));
      click(say("মুছে ফেলার অনুরোধ করুন", "Ask for deletion"));
      const waiting = say("^তাঁর রেকর্ড .* মুছে যাবে$", "^Their record will be deleted on ");
      expect(await screen.findByRole("heading", { name: new RegExp(waiting) })).toBeTruthy();
      cleanup();
      for (const page of ["/patient", "/patient/inbox"]) { // what the guardian meets next, in the child's record
        const view = renderApp(page, { lang, token: PATIENT_TOKEN, transport });
        expect((await screen.findAllByText(page === "/patient" ? new RegExp(waiting) : new RegExp(say("তাঁর রেকর্ড মুছে ফেলার অনুরোধ", "Deletion of their record was requested"))))[0]).toBeTruthy();
        expect(view.container.querySelector("main")!.textContent).not.toMatch(new RegExp(own, "i"));
        cleanup();
      }
      sessionStorage.clear(); // and in the guardian's own list
      renderApp("/patient/family", { lang, token: PATIENT_TOKEN, transport });
      expect(await screen.findByText(new RegExp(waiting))).toBeTruthy();
    });
  }

  it("is handed over: the guardian's password gives the code, the person signs up with it, and the guardian is out", async () => {
    const { inner, transport, child } = await withChild();
    const { container } = renderApp("/patient/family", { lang: "en", token: PATIENT_TOKEN, transport });
    fireEvent.click(await screen.findByRole("button", { name: "Hand over to them" }));
    fill("fam-password", "not the password");
    click("Get the code");
    expect((await screen.findByRole("alert")).textContent).toContain("current password isn't right");
    fill("fam-password", MOCK_PASSWORD);
    click("Get the code");
    expect(await screen.findByText(MOCK_CODE)).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
    cleanup();
    localStorage.clear();

    const over = renderApp("/patient/take-over", { lang: "en", transport });
    const send = () => click("Create account");
    await screen.findByRole("heading", { level: 1, name: "Take over your own record" });
    send();
    expect(document.activeElement?.id).toBe("healthId");
    fill("healthId", child.health_id.toLowerCase()); fill("code", "000000"); fill("phone", "01700000077"); fill("password", "synthetic pass 77");
    fireEvent.click(document.getElementById("agree")!);
    send();
    expect((await screen.findByRole("alert")).textContent).toContain("Health ID or the code is wrong");
    expect(await axeViolations(over.container)).toEqual([]);
    fill("code", MOCK_CODE);
    send();
    expect(await screen.findByRole("heading", { level: 1, name: /Synthetic Child/ })).toBeTruthy();
    expect(bar()).toBeNull(); // it is their own now
    expect((await inner({ method: "GET", path: "/dependents", headers: auth })).body).toEqual([]);
    expect((await inner({ method: "GET", path: "/me", headers: { ...auth, [DEPENDENT_HEADER]: child.id } })).status).toBe(403);
  });

  it("says so when the record is no longer the guardian's, with the way back", async () => {
    sessionStorage.setItem("swasthyoid.for", "00000000-0000-4000-8000-000000000000");
    renderApp("/patient", { lang: "en", token: PATIENT_TOKEN });
    await waitFor(() => expect(screen.getAllByText(/You no longer keep this record/).length).toBeGreaterThan(0));
    click("Back to my record");
    expect(await screen.findByRole("heading", { level: 1, name: "Family" })).toBeTruthy();
  });
});
