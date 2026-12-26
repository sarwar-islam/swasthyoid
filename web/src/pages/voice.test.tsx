import { act, cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pageText } from "../components/Voice";
import { axeViolations, renderApp } from "../test-utils";

const page = (html: string) => { const div = document.createElement("div"); div.innerHTML = html; return div; };

describe("the words read aloud", () => {
  it("are the page's lines in order, without buttons, forms and closed parts", () => {
    expect(pageText(page(`<h1>Title</h1><p>One <strong>two</strong> three.</p><button>No</button><ul><li>Item <a href="#">link</a></li></ul>
      <details><summary>More</summary><p>hidden</p></details><span aria-hidden="true">x</span><select><option>no</option></select><p>—</p>`)))
      .toEqual(["Title", "One two three.", "Item link", "More"]);
  });
  it("are cut into short pieces with nothing lost", () => {
    const long = Array.from({ length: 120 }, (_, i) => `word${i}`).join(" ");
    const pieces = pageText(page(`<p>${long}</p>`));
    expect(pieces.join(" ")).toBe(long);
    expect(Math.max(...pieces.map((p) => p.length))).toBeLessThanOrEqual(181);
  });
});

describe("listen to this page", () => {
  let said: Array<{ text: string; voice?: { name: string } }>;
  let voices: Array<{ name: string; lang: string; localService: boolean }>;
  const cancel = vi.fn();
  beforeEach(() => {
    said = [];
    voices = [{ name: "net", lang: "bn-BD", localService: false }, { name: "phone", lang: "bn-IN", localService: true }];
    cancel.mockClear();
    vi.stubGlobal("speechSynthesis", { getVoices: () => voices, speak: (u: { text: string }) => said.push(u), cancel });
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(readonly text: string) {} });
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

  it("reads with a voice that is on the phone, never a network one, and stops when the page changes", async () => {
    const { container } = renderApp("/patient/visit-note", { signedIn: true });
    await screen.findByRole("textbox");
    fireEvent.click(screen.getByRole("button", { name: "এই পাতা শুনুন" }));
    expect(said[0].text).toBe(screen.getByRole("heading", { level: 1 }).textContent);
    expect(new Set(said.map((u) => u.voice?.name))).toEqual(new Set(["phone"]));
    expect(await axeViolations(container)).toEqual([]);
    cancel.mockClear();
    fireEvent.click(screen.getByRole("link", { name: "আরও" }));
    await screen.findByRole("button", { name: "এই পাতা শুনুন" });
    expect(cancel).toHaveBeenCalled();
  });

  it("says how to add a voice when the phone has none", async () => {
    voices = voices.slice(0, 1);
    renderApp("/patient/visit-note", { signedIn: true });
    fireEvent.click(await screen.findByRole("button", { name: "এই পাতা শুনুন" }));
    expect(await screen.findByText(/বাংলা পড়ার কণ্ঠ নেই/)).toBeTruthy();
    expect(said).toEqual([]);
  });
});

describe("write by speaking", () => {
  class Fake {
    static all: Fake[] = [];
    static local = "unavailable";
    static available = async () => Fake.local;
    lang = ""; processLocally = false;
    onresult: ((e: unknown) => void) | null = null; onerror: ((e: unknown) => void) | null = null; onend: (() => void) | null = null;
    constructor() { Fake.all.push(this); }
    start() {}
    abort() { this.onerror?.({ error: "aborted" }); this.onend?.(); }
    say(text: string) { act(() => { this.onresult?.({ results: [[{ transcript: text }]] }); this.onend?.(); }); }
    fail(error: string) { act(() => { this.onerror?.({ error }); this.onend?.(); }); }
  }
  beforeEach(() => { Fake.all = []; Fake.local = "unavailable"; vi.stubGlobal("SpeechRecognition", Fake); });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });
  const speak = async () => fireEvent.click(await screen.findByRole("button", { name: "Speak" }));

  it("on the phone itself needs no question; otherwise it first says where the speech goes, and saves nothing by itself", async () => {
    Fake.local = "available";
    renderApp("/patient/visit-note", { lang: "bn", signedIn: true });
    const text = await screen.findByRole<HTMLTextAreaElement>("textbox");
    fireEvent.click(screen.getByRole("button", { name: "মুখে বলুন" }));
    await waitFor(() => expect(Fake.all).toHaveLength(1));
    expect([Fake.all[0].lang, Fake.all[0].processLocally]).toEqual(["bn-BD", true]);
    Fake.all[0].say("মাথা ব্যথা");
    expect(text.value).toBe("মাথা ব্যথা");
    expect(screen.getByText("লেখাটি দেখে নিন, ভুল থাকলে ঠিক করুন।")).toBeTruthy();
    expect(screen.queryByText("সংরক্ষিত হয়েছে।")).toBeNull();
    cleanup();

    Fake.local = "unavailable";
    renderApp("/patient/ask", { lang: "en", signedIn: true });
    await speak();
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog.textContent).toMatch(/Google/);
    expect(Fake.all).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "OK, I'll speak" }));
    expect([Fake.all[1].lang, Fake.all[1].processLocally]).toEqual(["en-US", false]);
    Fake.all[1].fail("not-allowed");
    expect(screen.getByText(/microphone is blocked/)).toBeTruthy();
    await speak(); // agreed once, until the app is opened again
    await waitFor(() => expect(Fake.all).toHaveLength(3));
    Fake.all[2].say("my allergy");
    expect(screen.getByLabelText<HTMLInputElement>("What do you want to know?").value).toBe("my allergy");
  });

  it("is not there for a medicine's name, nor in a browser that cannot do it", async () => {
    renderApp("/patient/medicines", { lang: "en", signedIn: true });
    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("button", { name: "Speak" })).toBeNull();
    cleanup();
    vi.unstubAllGlobals();
    renderApp("/patient/ask", { lang: "en", signedIn: true });
    await screen.findByLabelText("What do you want to know?");
    expect(screen.queryByRole("button", { name: "Speak" })).toBeNull();
  });
});
