import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ADMIN_TOKEN, axeViolations, renderApp, REVIEWER_TOKEN } from "./test-utils";

afterEach(() => {
  cleanup();
  localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
  vi.unstubAllGlobals();
});

const renderAt = (path: string, lang: "bn" | "en" = "bn") => renderApp(path, { lang, signedIn: true });

const PORTALS = ["/", "/patient", "/doctor", "/verifier", "/console"];

describe("portal shells", () => {
  it.each(PORTALS)("%s has a main landmark, a heading and no axe violations", async (path) => {
    const { container } = renderAt(path);
    expect(screen.getByRole("main")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 })).toBeTruthy();
    const result = await axe.run(container, { rules: { "color-contrast": { enabled: false } } }); // jsdom cannot compute colour
    expect(result.violations.map((v) => `${v.id}: ${v.nodes[0]?.target}`)).toEqual([]);
  });

  it("the patient app keeps the 999 emergency bar and a bottom bar of five, in Bangla by default", () => {
    renderAt("/patient");
    expect(screen.getByRole("link", { name: /জরুরি সাহায্য · ৯৯৯/ }).getAttribute("href")).toBe("tel:999");
    const nav = screen.getByRole("navigation", { name: "প্রধান মেনু" });
    expect(within(nav).getAllByRole("link").map((a) => a.textContent))
      .toEqual(["হোম", "টাইমলাইন", "নথি তুলুন", "সম্মতি", "আরও"]);
    expect(within(nav).getByRole("link", { name: "হোম" }).getAttribute("aria-current")).toBe("page");
  });

  it("on a phone the top bar holds only the name and 999; language, colours and sign-out are on the More page", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
    renderAt("/patient", "en");
    const header = within(screen.getByRole("banner"));
    expect(header.getAllByRole("link")).toHaveLength(2);
    expect(header.queryAllByRole("button")).toHaveLength(0);
    cleanup();
    renderAt("/patient/more", "en");
    const page = within(screen.getByRole("main"));
    expect(page.getByRole("combobox", { name: "Theme" })).toBeTruthy();
    fireEvent.click(page.getByRole("button", { name: "Sign out" }));
    expect(screen.getByRole("alertdialog").textContent).toMatch("Sign out now?");
    fireEvent.click(screen.getByRole("button", { name: "No, go back" }));
    fireEvent.click(page.getByRole("button", { name: "Change language: বাংলা" }));
    expect(document.documentElement.lang).toBe("bn");
  });

  it("switches to English and back, and sets the page language", () => {
    renderAt("/patient");
    fireEvent.click(screen.getByRole("button", { name: "ভাষা বদলান: English" }));
    expect(document.documentElement.lang).toBe("en");
    expect(screen.getByRole("link", { name: /Emergency help · 999/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Change language: বাংলা" }));
    expect(document.documentElement.lang).toBe("bn");
  });

  it("with no saved choice the site is light, also for a device in dark mode; what older builds saved does not count", () => {
    localStorage.setItem("swasthyoid.theme", "system"); // older builds saved these for everyone
    localStorage.setItem("swasthyoid.theme.v2", "dark");
    renderAt("/doctor", "en");
    expect(document.documentElement.getAttribute("data-theme")).toBe("light");
    expect((screen.getByRole("combobox", { name: "Theme" }) as HTMLSelectElement).value).toBe("light");
  });

  it("the theme choice sets data-theme, and Device removes it", () => {
    renderAt("/doctor", "en");
    const select = screen.getByRole("combobox", { name: "Theme" });
    fireEvent.change(select, { target: { value: "dark" } });
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
    fireEvent.change(select, { target: { value: "system" } });
    expect(document.documentElement.hasAttribute("data-theme")).toBe(false);
  });

  it("bigger words and stronger contrast are one press away, take effect at once, and stay", async () => {
    // jsdom has the element but not its methods
    Object.assign(HTMLDialogElement.prototype, { showModal(this: HTMLDialogElement) { this.open = true; }, close(this: HTMLDialogElement) { this.open = false; this.dispatchEvent(new Event("close")); } });
    const root = document.documentElement;
    renderAt("/doctor", "en");
    expect([root.dataset.text, root.dataset.contrast]).toEqual(["normal", "normal"]);
    fireEvent.click(screen.getByRole("button", { name: "Accessibility" }));
    const box = within(screen.getByRole("dialog", { name: "Accessibility" }));
    fireEvent.click(box.getByRole("radio", { name: "Larger" }));
    fireEvent.click(box.getByRole("switch", { name: "Stronger contrast" }));
    expect([root.dataset.text, root.dataset.contrast]).toEqual(["larger", "more"]);
    expect(await axeViolations(document.body)).toEqual([]);
    fireEvent.click(box.getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    cleanup();
    renderAt("/patient/login", "en");
    expect([root.dataset.text, root.dataset.contrast]).toEqual(["larger", "more"]);
    cleanup();
    localStorage.setItem("swasthyoid.text", "huge"); // not one of the sizes
    renderAt("/doctor", "en");
    expect(root.dataset.text).toBe("normal");
  });

  it("a device that asks for more contrast gets it until the person says otherwise", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("contrast"), addEventListener: () => {}, removeEventListener: () => {} }));
    renderAt("/doctor", "en");
    expect(document.documentElement.dataset.contrast).toBe("more");
    cleanup();
    localStorage.setItem("swasthyoid.contrast", "normal");
    renderAt("/doctor", "en");
    expect(document.documentElement.dataset.contrast).toBe("normal");
  });

  it("console menus hold only each role's in-scope pages; the M10 review stays hidden while its flag is off", () => {
    const menu = () => within(screen.getByRole("navigation", { name: "Main menu" })).getAllByRole("link").map((a) => a.textContent);
    renderApp("/console", { lang: "en", token: ADMIN_TOKEN });
    expect(menu()).toEqual(["Credential approvals", "Staff accounts", "Drug catalog import", "Audit log", "Worker metrics", "My account"]);
    for (const removed of [/referral/i, /pharmac/i, /appointment/i, /dispens/i, /prescription writer/i]) {
      expect(document.body.textContent).not.toMatch(removed);
    }
    cleanup();
    renderApp("/console", { lang: "en", token: REVIEWER_TOKEN });
    expect(menu()).toEqual(["Rule registry", "My account"]);
  });
});
