import { readFileSync } from "node:fs";
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiRequest, Transport } from "../api/client";
import { mockTransport } from "../api/mock";
import { forget, kept, MAX_TRIES, openCopy, renew, turnOn, weakPin, type Copy } from "../offline";
import { axeViolations, CAREGIVER_TOKEN, renderApp } from "../test-utils";

const COPY: Copy = { name: "SYNTH NAME", reminders: [], appointments: [], events: [] };
const PIN = "482913";
const register = vi.fn(async (_: string) => ({ active: { postMessage: () => {} } }));
beforeEach(() => {
  register.mockClear();
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register, getRegistration: async () => undefined } });
});
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

describe("the encrypted copy", () => {
  it("opens with the PIN only, and is renewed without it", async () => {
    await turnOn(PIN, "me", COPY);
    expect(JSON.stringify(localStorage)).not.toContain("SYNTH NAME");
    expect(JSON.stringify(localStorage)).not.toContain(PIN);
    expect(await openCopy("482914")).toBe(MAX_TRIES - 1);
    expect(await openCopy(PIN)).toEqual(COPY);
    expect(kept()!.tries).toBe(0);
    await renew("me", { ...COPY, name: "নতুন নাম" });
    expect(await openCopy(PIN)).toMatchObject({ name: "নতুন নাম" });
    await renew("someone-else", { ...COPY, name: "WRONG" });
    expect(await openCopy(PIN)).toMatchObject({ name: "নতুন নাম" });
    forget();
    await renew("me", COPY); // turned off meanwhile: it does not come back
    expect(kept()).toBeNull();
  });

  it("is deleted after too many wrong PINs", async () => {
    await turnOn(PIN, "me", COPY);
    localStorage.setItem("swasthyoid.offline", JSON.stringify({ ...kept(), tries: MAX_TRIES - 1 }));
    expect(await openCopy("111222")).toBe(0);
    expect(kept()).toBeNull();
  });

  it("refuses the PINs everybody tries first", () => {
    expect(["12345", "111111", "123456", "654321", "121212"].map(weakPin)).toEqual([true, true, true, true, true]);
    expect([PIN, "amar gaan"].map(weakPin)).toEqual([false, false]);
  });
});

describe("in the app", () => {
  const setUp = async (transport: Transport = mockTransport()) => {
    renderApp("/patient/more", { lang: "en", signedIn: true, transport });
    fireEvent.change(await screen.findByLabelText("PIN"), { target: { value: PIN } });
    fireEvent.change(screen.getByLabelText("Type the PIN again"), { target: { value: PIN } });
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    await screen.findByText(/^On. Last updated/, undefined, { timeout: 10_000 });
  };

  it("is off by default, turned on with a PIN typed twice, and read with no sign-in and no request", async () => {
    renderApp("/patient/more", { lang: "en", signedIn: true });
    const pin = await screen.findByLabelText("PIN");
    expect(kept()).toBeNull();
    fireEvent.change(pin, { target: { value: PIN } });
    fireEvent.change(screen.getByLabelText("Type the PIN again"), { target: { value: "482914" } });
    fireEvent.click(screen.getByRole("button", { name: "Turn on" }));
    expect(screen.getByRole("alert").textContent).toBe("The two PINs are not the same.");
    expect(register).not.toHaveBeenCalled();
    cleanup();
    await setUp();
    expect(register).toHaveBeenCalledWith("/sw.js");
    cleanup();

    const seen: ApiRequest[] = [];
    const { container } = renderApp("/patient/offline", { lang: "en", transport: async (r) => { seen.push(r); return { status: 0, body: null }; } });
    expect(screen.getByText(/^This copy is from/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("PIN"), { target: { value: "999888" } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect((await screen.findByRole("alert", undefined, { timeout: 10_000 })).textContent).toMatch(/9 tries left/);
    fireEvent.change(screen.getByLabelText("PIN"), { target: { value: PIN } });
    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    const timeline = within((await screen.findByRole("heading", { level: 2, name: "Timeline" }, { timeout: 10_000 })).closest("section")!);
    expect(timeline.getAllByRole("listitem").length).toBeGreaterThan(1);
    expect(screen.getByText("সিনথেটিক রোগী")).toBeTruthy();
    expect(seen).toEqual([]);
    expect(await axeViolations(container)).toEqual([]);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    fireEvent(document, new Event("visibilitychange"));
    expect(screen.queryByText("সিনথেটিক রোগী")).toBeNull(); // the phone was put away
  }, 30_000);

  it("goes with a sign-out by hand and with another account", async () => {
    await setUp();
    fireEvent.click(screen.getAllByRole("button", { name: "Sign out" })[0]);
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Yes, sign out" }));
    await waitFor(() => expect(kept() === null).toBe(true));
    cleanup();
    localStorage.clear();
    await setUp();
    cleanup();
    renderApp("/patient", { lang: "en", token: CAREGIVER_TOKEN });
    await waitFor(() => expect(kept() === null).toBe(true));
  }, 30_000);

  it("is offered when the internet is gone, and on the sign-in page", async () => {
    await setUp();
    cleanup();
    renderApp("/patient/login", { lang: "en", transport: async () => ({ status: 0, body: null }) });
    expect((await screen.findByRole("link", { name: "View my copy without internet" })).getAttribute("href")).toBe("/patient/offline");
    cleanup();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    renderApp("/patient", { lang: "en", signedIn: true });
    expect((await screen.findByRole("link", { name: "Open my copy" })).getAttribute("href")).toBe("/patient/offline");
  }, 30_000);
});

describe("the service worker", () => {
  /** public/sw.js with a fake cache and network. */
  function worker(net: (url: string) => Response | Promise<Response>) {
    const on: Record<string, (e: unknown) => void> = {};
    const store = new Map<string, Response>();
    const key = (r: string | Request) => new URL(typeof r === "string" ? r : r.url, "https://app.test").href;
    const cache = { addAll: async (files: string[]) => { for (const f of files) store.set(key(f), await net(key(f))); },
                    put: async (r: string | Request, answer: Response) => { store.set(key(r), answer); },
                    keys: async () => [...store.keys()].map((url) => ({ url })), delete: async (r: Request) => store.delete(r.url) };
    const caches = { open: async () => cache, match: async (r: string | Request, how?: { ignoreVary?: boolean }) => (how?.ignoreVary ? store.get(key(r))?.clone() : undefined) }; // as a server that says "Vary: Origin"
    const self = { addEventListener: (name: string, f: (e: unknown) => void) => { on[name] = f; }, skipWaiting: () => {}, clients: { claim: async () => {} }, location: { origin: "https://app.test" } };
    const answers = { error: () => "error", redirect: (to: string) => `to ${to}` };
    new Function("self", "caches", "fetch", "Response", readFileSync("public/sw.js", "utf8"))(self, caches, async (r: string | Request) => net(key(r)), answers);
    const run = async (name: string, extra: object = {}) => { let done: unknown; on[name]({ waitUntil: (p: unknown) => { done = p; }, ...extra }); await done; };
    const get = async (path: string, mode = "cors", method = "GET") => {
      let answer: unknown;
      on.fetch({ request: { url: `https://app.test${path}`, method, mode }, respondWith: (p: unknown) => { answer = p; }, waitUntil: () => {} });
      return answer === undefined ? "left alone" : await answer;
    };
    return { store, run, get };
  }
  const html = (n: number) => new Response(`<link href="/assets/a${n}.css"><script src="/assets/a${n}.js"></script>`);

  it("keeps the app's page and files, never the server's answers, and drops an older release's files", async () => {
    let release = 1, online = true;
    const sw = worker((url) => { if (!online) throw new TypeError("offline"); return url.endsWith("/patient/offline") ? html(release) : new Response(url); });
    await sw.run("install");
    expect([...sw.store.keys()].map((u) => new URL(u).pathname).sort()).toEqual(["/assets/a1.css", "/assets/a1.js", "/patient/offline"]);
    release = 2;
    await sw.run("message", { data: "keep" });
    expect([...sw.store.keys()].map((u) => new URL(u).pathname).sort()).toEqual(["/assets/a2.css", "/assets/a2.js", "/patient/offline"]);
    expect(await sw.get("/api/v1/me")).toBe("left alone");
    expect(await sw.get("/patient", "navigate", "POST")).toBe("left alone");
    online = false;
    expect(await sw.get("/patient/timeline", "navigate")).toBe("to /patient/offline");
    expect(await ((await sw.get("/patient/offline", "navigate")) as Response).text()).toContain("/assets/a2.js");
    expect(await ((await sw.get("/assets/a2.js")) as Response).text()).toContain("/assets/a2.js");
  });
});
