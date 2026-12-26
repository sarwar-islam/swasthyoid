import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { createClient, fetchTransport } from "../api/client";
import { I18nProvider } from "../i18n/i18n";
import { axeViolations, renderApp } from "../test-utils";
import { ThemeProvider } from "../theme";
import { ErrorBoundary } from "./Problem";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it("an unknown address says so in both languages", async () => {
  for (const [lang, title] of [["bn", "পাতাটি পাওয়া যায়নি"], ["en", "Page not found"]] as const) {
    const { container } = renderApp("/does-not-exist", { lang });
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeTruthy();
    expect(document.title).toBe(`${title} · SwasthyoID`);
    expect(await axeViolations(container)).toEqual([]);
    cleanup();
  }
});

it("a page that crashes shows a message and 999, not a blank screen", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const Broken = () => { throw new Error("SYNTH-DETAIL"); };
  render(<ThemeProvider><I18nProvider initial="en"><ErrorBoundary><Broken /></ErrorBoundary></I18nProvider></ThemeProvider>);
  expect(screen.getByRole("heading", { level: 1, name: "This page could not be opened" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "Reload the page" })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Call 999" })).toBeTruthy();
  expect(screen.queryByText(/SYNTH-DETAIL/)).toBeNull();
});

it("a server that never answers, or stops halfway, becomes a timeout error", async () => {
  const waits: number[] = [];
  vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    waits.push(ms);
    return AbortSignal.abort(new DOMException("late", "TimeoutError"));
  });
  const api = createClient(fetchTransport());
  vi.stubGlobal("fetch", (_: string, init: RequestInit) => Promise.reject(init.signal!.reason));
  await expect(api.request("GET", "/me")).rejects.toMatchObject({ code: "timeout" });
  vi.stubGlobal("fetch", (_: string, init: RequestInit) => Promise.resolve({ ok: true, status: 200, text: () => Promise.reject(init.signal!.reason) }));
  await expect(api.request("GET", "/me")).rejects.toMatchObject({ code: "timeout" });
  await expect(api.request("POST", "/documents", { body: new FormData() })).rejects.toMatchObject({ code: "timeout" });
  expect(waits).toEqual([30_000, 30_000, 300_000]);
});
