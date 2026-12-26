import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ApiRequest } from "../../api/client";
import { MOCK_PASSWORD, mockTransport } from "../../api/mock";
import { axeViolations, PATIENT_TOKEN, renderApp } from "../../test-utils";

// Owner request 2026-12-26 (2.2): a patient deletes the account, and may change their mind until the day.
afterEach(cleanup);

const click = (name: RegExp | string) => fireEvent.click(screen.getByRole("button", { name }));

describe("deleting the account", () => {
  for (const lang of ["bn", "en"] as const) {
    it(`says what goes, offers the file, asks for the password, and can be taken back (${lang})`, async () => {
      const inner = mockTransport();
      const sent: ApiRequest[] = [];
      const { container } = renderApp("/patient/account", { lang, token: PATIENT_TOKEN, transport: (r) => { sent.push(r); return inner(r); } });
      const say = (bn: string, en: string) => (lang === "bn" ? bn : en);
      const open = await screen.findByRole("button", { name: say("কীভাবে মুছবেন দেখুন", "See how it works") });
      await waitFor(() => expect((open as HTMLButtonElement).disabled).toBe(false));
      fireEvent.click(open);
      expect(screen.getByRole("heading", { name: say("১৪ দিন পর যা হবে", "What happens after 14 days") })).toBeTruthy();
      expect(screen.getByRole("link", { name: say("আমার তথ্য ডাউনলোড", "Download my data") }).getAttribute("href")).toBe("/patient/more");
      expect(await axeViolations(container)).toEqual([]);

      const password = document.getElementById("delete-password") as HTMLInputElement;
      fireEvent.change(password, { target: { value: "not the password" } });
      fireEvent.click(screen.getByRole("checkbox", { name: say("বুঝেছি, ১৪ দিন পর আমার সব তথ্য মুছে যাবে", "I understand that all my data is deleted after 14 days") }));
      click(say("মুছে ফেলার অনুরোধ করুন", "Ask for deletion"));
      expect(await screen.findByRole("alert")).toBeTruthy();
      expect(screen.queryByRole("button", { name: say("মুছবেন না, অ্যাকাউন্ট রাখুন", "Don't delete, keep my account") })).toBeNull();

      fireEvent.change(password, { target: { value: MOCK_PASSWORD } });
      click(say("মুছে ফেলার অনুরোধ করুন", "Ask for deletion"));
      const keep = await screen.findByRole("button", { name: say("মুছবেন না, অ্যাকাউন্ট রাখুন", "Don't delete, keep my account") });
      expect(document.getElementById("delete-password")).toBeNull();
      fireEvent.click(keep);
      expect(await screen.findByRole("button", { name: say("কীভাবে মুছবেন দেখুন", "See how it works") })).toBeTruthy();
      expect(sent.filter((r) => r.method === "POST").map((r) => r.path)).toEqual(["/me/deletion", "/me/deletion", "/me/deletion/cancel"]);
    });
  }

  it("the home page says it is waiting, with the way back", async () => {
    const transport = mockTransport();
    await transport({ method: "POST", path: "/me/deletion", headers: { Authorization: `Bearer ${PATIENT_TOKEN}` }, body: { current_password: MOCK_PASSWORD } });
    renderApp("/patient", { lang: "en", token: PATIENT_TOKEN, transport });
    expect(await screen.findByRole("heading", { name: /^Your account will be deleted on / })).toBeTruthy();
    click("Don't delete, keep my account");
    await waitFor(() => expect(screen.queryByRole("heading", { name: /^Your account will be deleted on / })).toBeNull());
  });
});
