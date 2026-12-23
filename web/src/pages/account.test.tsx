import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ApiRequest, Transport } from "../api/client";
import { MOCK_CODE, MOCK_PASSWORD, mockTransport } from "../api/mock";
import { axeViolations, DOCTOR_TOKEN, renderApp } from "../test-utils";

// The patient's account page: a new password or a new email, each with the current password; the new email only after its code.
afterEach(() => {
  cleanup();
  localStorage.clear();
});

function spy() {
  const inner = mockTransport();
  const seen: ApiRequest[] = [];
  const transport: Transport = (r) => {
    seen.push(r);
    return inner(r);
  };
  return { seen, transport };
}

const passwordForm = () => within(screen.getByRole("form", { name: "Change password" }));
const emailCard = () => within(screen.getByRole("region", { name: "Email" }));

describe("account page", () => {
  it("shows the email and asks for the current password; reachable from More and the profile", async () => {
    const { container } = renderApp("/patient/account", { lang: "en", signedIn: true });
    expect(await screen.findByText("synthetic.patient@example.test")).toBeTruthy();
    expect(passwordForm().getByLabelText("Current password")).toBeTruthy();
    expect(await axeViolations(container)).toEqual([]);
    cleanup();
    renderApp("/patient/more", { lang: "en", signedIn: true });
    expect((await screen.findByRole("link", { name: /Password, mobile number and email/ })).getAttribute("href")).toBe("/patient/account");
  });

  it("a wrong current password and a weak new one are refused; the right one changes it and signs in again", async () => {
    const { seen, transport } = spy();
    renderApp("/patient/account", { lang: "en", signedIn: true, transport });
    await screen.findByText("synthetic.patient@example.test");
    const form = passwordForm();
    fireEvent.change(form.getByLabelText("Current password"), { target: { value: "not the password" } });
    fireEvent.change(form.getByLabelText("New password"), { target: { value: "short" } });
    fireEvent.click(form.getByRole("button", { name: "Save new password" }));
    expect(await form.findByRole("alert")).toBeTruthy();
    expect(seen.some((r) => r.path === "/me/password")).toBe(false); // the weak one never leaves the page
    fireEvent.change(form.getByLabelText("New password"), { target: { value: "a brand new pass 7" } });
    fireEvent.click(form.getByRole("button", { name: "Save new password" }));
    expect(await form.findByText("The current password isn't right.")).toBeTruthy();
    fireEvent.change(form.getByLabelText("Current password"), { target: { value: MOCK_PASSWORD } });
    fireEvent.click(form.getByRole("button", { name: "Save new password" }));
    expect(await form.findByText("Password changed. Every other device was signed out.")).toBeTruthy();
    const before = [...seen].reverse().find((r) => r.path === "/me/password")!.headers.Authorization;
    fireEvent.click(document.querySelector('nav a[href="/patient/more"]')!);
    fireEvent.click(await screen.findByRole("link", { name: /Notifications/ }));
    await screen.findByText(/Your password was changed/);
    expect(seen.at(-1)!.headers.Authorization).not.toBe(before); // the new session's token is used
  });

  it("a new email is used only after its code; the old one shows until then", async () => {
    renderApp("/patient/account", { lang: "en", signedIn: true });
    await screen.findByText("synthetic.patient@example.test");
    const card = emailCard();
    fireEvent.change(card.getByLabelText("New email"), { target: { value: "new.synthetic@example.test" } });
    fireEvent.change(card.getByLabelText("Current password"), { target: { value: "not the password" } });
    fireEvent.click(card.getByRole("button", { name: "Send code" }));
    expect(await card.findByText("The current password isn't right.")).toBeTruthy();
    fireEvent.change(card.getByLabelText("Current password"), { target: { value: MOCK_PASSWORD } });
    fireEvent.click(card.getByRole("button", { name: "Send code" }));
    expect(await card.findByText(/A code was sent to new.synthetic@example.test/)).toBeTruthy();
    expect(await card.findByText(/is not confirmed yet/)).toBeTruthy();
    expect(card.getByText("synthetic.patient@example.test")).toBeTruthy(); // still the old one
    const wrong = `${(Number(MOCK_CODE[0]) + 1) % 10}${MOCK_CODE.slice(1)}`;
    fireEvent.change(card.getByLabelText("One-time code"), { target: { value: wrong } });
    fireEvent.click(card.getByRole("button", { name: "Confirm email" }));
    expect(await card.findByRole("alert")).toBeTruthy();
    fireEvent.change(card.getByLabelText("One-time code"), { target: { value: MOCK_CODE } });
    fireEvent.click(card.getByRole("button", { name: "Confirm email" }));
    expect(await card.findByText("Email changed. A notice goes to your old address.")).toBeTruthy();
    await waitFor(() => expect(card.getByText("new.synthetic@example.test")).toBeTruthy());
    expect(card.queryByText(/is not confirmed yet/)).toBeNull();
  });

  it("a doctor cannot open the patient's account page", async () => {
    renderApp("/patient/account", { lang: "en", token: DOCTOR_TOKEN });
    expect(await screen.findByRole("heading", { level: 1, name: "Sign in" })).toBeTruthy();
  });
});
