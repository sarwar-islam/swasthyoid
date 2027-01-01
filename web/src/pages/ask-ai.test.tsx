import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ApiRequest, Transport } from "../api/client";
import { mockTransport } from "../api/mock";
import type { AiAnswer, TimelineEvent } from "../api/types";
import { axeViolations, renderApp } from "../test-utils";

afterEach(() => { cleanup(); localStorage.clear(); });

const event = (event_id: string, date: string, value: string): TimelineEvent =>
  ({ event_id, event_type: "vital_reading", date, date_precision: "day", verification_status: "patient_reported", checked_by: null, source_document_id: null,
     recorded_at: `${date}T00:00:00Z`, version: 1, supersedes: null, payload: { vital_type: "bp", value, unit: "mmHg", context: "home" } });
const EVENTS = [event("e-new", "2026-12-20", "130/85"), event("e-old", "2026-11-02", "150/95")];
const failure = (status: number, code: string) => ({ status, body: { code, message: "", details: {} } });

/** A server with a cloud AI: the switch works, and each question gets the next of `answers`. */
function server(answers: Array<AiAnswer | ReturnType<typeof failure> | Promise<AiAnswer>>, { on = true, events = () => EVENTS, papers }: { on?: boolean; events?: () => TimelineEvent[]; papers?: unknown[] } = {}) {
  const inner = mockTransport();
  const asked: ApiRequest[] = [];
  const transport: Transport = async (r) => {
    if (r.path === "/me/ai-chat") { on = (r.body as { opt_in: boolean }).opt_in; return { status: 200, body: { ai_chat_opt_in: on } }; }
    if (r.path === "/me/ask") {
      asked.push(r);
      const next = await answers.shift()!;
      return "status" in next ? next : { status: 200, body: next };
    }
    if (r.path.endsWith("/timeline")) return { status: 200, body: events() };
    if (papers && r.path.endsWith("/documents")) return { status: 200, body: papers };
    const res = await inner(r);
    return r.method === "GET" && r.path === "/me" ? { ...res, body: { ...(res.body as object), cloud_ai_available: true, ai_chat_opt_in: on } } : res;
  };
  return { asked, transport };
}
const ask = async (question: string) => {
  fireEvent.change(await screen.findByLabelText("What do you want to know?"), { target: { value: question } });
  fireEvent.click(screen.getByRole("button", { name: "Find" }));
  return within((await screen.findByRole("heading", { level: 2, name: question })).closest("section")!);
};
const RECORD: AiAnswer = { kind: "record", sources: ["e-new"], left_out: 2, parts: ["Your pressure is written as ", { event_id: "e-new", field: "value", value: "130/85" },
  " on ", { event_id: "e-new", field: "date", value: "2026-12-20" }, "."] };

describe("ask your record with AI", () => {
  it("is off until the patient turns it on, and says first what leaves", async () => {
    const { asked, transport } = server([RECORD], { on: false });
    const { container } = renderApp("/patient/ask", { lang: "en", signedIn: true, transport });
    const toggle = await screen.findByRole("switch", { name: "Let AI understand my questions" });
    expect(document.getElementById(toggle.getAttribute("aria-describedby")!)!.textContent).toMatch(/made-up data only/);
    await ask("pressure");
    expect(asked).toEqual([]);
    fireEvent.click(toggle);
    await waitFor(() => expect(screen.getByText(/Ask in your own words/)).toBeTruthy());
    const answer = await ask("What was my last pressure?");
    await answer.findByText(/AI put the sentence together/);
    expect(container.querySelector(".ai-says")!.textContent).toBe("Your pressure is written as 130/85 on 20 December 2026.");
    const [shown, older] = answer.getAllByRole("list");
    expect(within(shown).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/patient/timeline#event-e-new"]);
    expect(older.closest("details")!.open).toBe(false);
    expect(answer.getByText(/not shown your 2 oldest/)).toBeTruthy();
    expect(asked[0].body).toEqual({ question: "What was my last pressure?", previous: ["pressure"], language: "en" });
    expect(await axeViolations(container)).toEqual([]);
  });

  it("shows only the entries when the wording was withheld, and never advice", async () => {
    const { asked, transport } = server([{ ...RECORD, parts: null }, { kind: "advice", parts: null, sources: [], left_out: 0 }]);
    const { container } = renderApp("/patient/ask", { lang: "en", signedIn: true, transport });
    await screen.findByText(/Ask in your own words/);
    const first = await ask("pressure one");
    expect(await first.findByText(/These entries in your record match/)).toBeTruthy();
    expect(container.querySelector(".ai-says")).toBeNull();
    const second = await ask("Should I stop it?");
    expect(await second.findByText(/Please ask a doctor/)).toBeTruthy();
    expect(second.queryAllByRole("listitem")).toHaveLength(0);
    expect(asked[1].body).toMatchObject({ previous: ["pressure one"] });
  });

  it("keeps what the words found, and says so below it, when the AI gives no answer or the day's questions are used up", async () => {
    const { transport } = server([failure(503, "ai_unavailable"), failure(429, "ai_limit_reached")]);
    renderApp("/patient/ask", { lang: "en", signedIn: true, transport });
    await screen.findByText(/Ask in your own words/);
    const first = await ask("blood pressure");
    const why = await first.findByText(/The AI cannot answer now.*searching your record by words/);
    expect(first.getAllByRole("listitem")).toHaveLength(2);
    expect(first.getByRole("list").compareDocumentPosition(why) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy(); // the answer comes first
    expect(await (await ask("my pressure")).findByText(/more questions today/)).toBeTruthy();
  });

  it("shows what the words found at once, while the AI is still looking", async () => {
    let answer!: (a: AiAnswer) => void;
    const { transport } = server([new Promise<AiAnswer>((done) => { answer = done; })]);
    const { container } = renderApp("/patient/ask", { lang: "en", signedIn: true, transport });
    await screen.findByText(/Ask in your own words/);
    const turn = await ask("blood pressure");
    expect(await turn.findByText(/The AI is looking too/)).toBeTruthy();
    expect(turn.getAllByRole("listitem")).toHaveLength(2);
    answer(RECORD);
    await turn.findByText(/AI put the sentence together/);
    expect(turn.getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(["/patient/timeline#event-e-new", "/patient/timeline#event-e-old"]);
    expect(turn.getByText("Also found: 1").closest("details")!.textContent).toContain("150/95"); // what the AI left out is not hidden
    expect(container.querySelector(".ai-says")!.textContent).toMatch(/130\/85/);
    expect(turn.queryByText(/The AI is looking too/)).toBeNull();
  });

  it("also shows what the words found when the AI found nothing, and under a question for advice", async () => {
    const nothing = { parts: null, sources: [], left_out: 0 };
    const { transport } = server([{ kind: "none", ...nothing }, { kind: "advice", ...nothing }]);
    renderApp("/patient/ask", { lang: "en", signedIn: true, transport });
    await screen.findByText(/Ask in your own words/);
    const first = await ask("blood pressure");
    expect(await first.findByText("Found: 2, newest first")).toBeTruthy();
    const second = await ask("is my pressure too high?");
    expect(await second.findByText(/Please ask a doctor/)).toBeTruthy();
    expect(second.getAllByRole("listitem")).toHaveLength(2);
  });

  it("answers a question for the last one with the newest, and keeps the older ones one press away", async () => {
    const { transport } = server([], { on: false });
    renderApp("/patient/ask", { lang: "en", signedIn: true, transport });
    fireEvent.click(await screen.findByRole("button", { name: "What was my last blood pressure?" }));
    expect((await screen.findByText("Also found: 1")).closest("details")!.textContent).toContain("150/95");
    expect(screen.getByText("Found: 1, newest first")).toBeTruthy();
  });

  it("answers from the record as it is now, not as it was when the page was opened", async () => {
    let now: TimelineEvent[] = [];
    const { transport } = server([], { on: false, events: () => now });
    renderApp("/patient/ask", { lang: "en", signedIn: true, transport });
    expect(await (await ask("pressure")).findByText(/Nothing about this was found/)).toBeTruthy();
    now = EVENTS; // saved on another phone, or in another tab
    expect(await (await ask("my pressure")).findAllByRole("listitem")).toHaveLength(2);
    now = new Proxy([], { get() { throw new Error("no connection"); } });
    expect(await (await ask("pressure again")).findAllByRole("listitem")).toHaveLength(2); // what is here already
  });

  it("names the saved prescription at once when its medicines are not entries of their own", async () => {
    let answer!: (a: AiAnswer) => void;
    const { transport } = server([new Promise<AiAnswer>((done) => { answer = done; })], { papers: [{ id: "rx-1", doc_type: "prescription", status: "verified", created_at: "2027-01-01T10:00:00Z", images: [] }] });
    const { container } = renderApp("/patient/ask", { lang: "en", signedIn: true, transport });
    fireEvent.click(await screen.findByRole("button", { name: "What medicines was I given?" }));
    expect((await screen.findByRole("link", { name: /^Prescription 1 January 2027/ })).getAttribute("href")).toBe("/patient/documents/rx-1");
    expect(screen.getByText(/The AI is looking too/)).toBeTruthy();
    answer({ kind: "none", parts: null, sources: [], left_out: 0 });
    await waitFor(() => expect(screen.queryByText(/The AI is looking too/)).toBeNull());
    expect(screen.getByText(/It may be in these papers/)).toBeTruthy();
    expect(screen.queryByText(/Nothing about this was found/)).toBeNull();
    expect(await axeViolations(container)).toEqual([]);
  });
});
