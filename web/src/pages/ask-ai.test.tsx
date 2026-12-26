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
function server(answers: Array<AiAnswer | ReturnType<typeof failure>>, { on = true } = {}) {
  const inner = mockTransport();
  const asked: ApiRequest[] = [];
  const transport: Transport = async (r) => {
    if (r.path === "/me/ai-chat") { on = (r.body as { opt_in: boolean }).opt_in; return { status: 200, body: { ai_chat_opt_in: on } }; }
    if (r.path === "/me/ask") {
      asked.push(r);
      const next = answers.shift()!;
      return "status" in next ? next : { status: 200, body: next };
    }
    if (r.path.endsWith("/timeline")) return { status: 200, body: EVENTS };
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
    expect(answer.getAllByRole("listitem")).toHaveLength(1);
    expect(answer.getByRole("link").getAttribute("href")).toBe("/patient/timeline#event-e-new");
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

  it("searches by words, and says so, when the AI gives no answer or the day's questions are used up", async () => {
    const { transport } = server([failure(503, "ai_unavailable"), failure(429, "ai_limit_reached")]);
    renderApp("/patient/ask", { lang: "en", signedIn: true, transport });
    await screen.findByText(/Ask in your own words/);
    const first = await ask("blood pressure");
    expect(await first.findByText(/The AI cannot answer now.*searched by words instead/)).toBeTruthy();
    expect(first.getAllByRole("listitem")).toHaveLength(2);
    expect(await (await ask("my pressure")).findByText(/more questions today/)).toBeTruthy();
  });
});
