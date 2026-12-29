import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MOCK_PATIENT_ID, MOCK_PASSWORD, MOCK_PHONE, mockTransport } from "../../api/mock";
import type { ApiRequest, Transport } from "../../api/client";
import { axeViolations, renderApp } from "../../test-utils";

afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
  localStorage.clear();
});

const type = (label: RegExp | string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: RegExp | string) => fireEvent.click(screen.getByRole("button", { name }));

/** The mock, recording every request. */
function spy() {
  const inner = mockTransport();
  const seen: ApiRequest[] = [];
  const transport: Transport = (r) => {
    seen.push(r);
    return inner(r);
  };
  return { seen, transport };
}

describe("M1 sign-in", () => {
  it("a signed-out visitor is sent to the login page", async () => {
    renderApp("/patient/timeline"); // after the refresh cookie (none here) was tried
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe("লগইন");
  });

  it("a registered patient signs in with a number typed in Bangla digits, and lands home with the Health ID", async () => {
    const { seen, transport } = spy();
    renderApp("/patient/login", { transport });
    type("মোবাইল নম্বর", "+৮৮০১৭০০০০০০০১");
    type("পাসওয়ার্ড", MOCK_PASSWORD);
    click("লগইন করুন");
    expect(await screen.findByText("SID-4827190356")).toBeTruthy();
    const body = seen.find((r) => r.path === "/auth/password/login")!.body as Record<string, string>;
    expect([body.phone, body.password]).toEqual([MOCK_PHONE, MOCK_PASSWORD]); // ASCII on the wire
  });
});

describe("M2 capture", () => {
  const pick = (names: string[]) => fireEvent.change(screen.getByLabelText(/Page photos/),
    { target: { files: names.map((n) => new File(["synthetic"], n, { type: "image/png" })) } });

  it("a poor page gets the approved Bangla guidance, and 'upload anyway' sends the flag and opens the document", async () => {
    const { seen, transport } = spy();
    renderApp("/patient/capture", { signedIn: true, transport });
    await screen.findByText("আপনার নথি");
    fireEvent.change(screen.getByLabelText(/পাতার ছবি/), { target: { files: [new File(["x"], "page-blur.png", { type: "image/png" })] } });
    click(/আপলোড করুন/);
    expect(await screen.findByText("ছবিটি ঝাপসা হয়েছে। ক্যামেরা স্থির রেখে আবার পরিষ্কার ছবি তুলুন।")).toBeTruthy();
    click("তবুও আপলোড করুন");
    expect(await screen.findByText("নথিটি পড়ার অপেক্ষায় আছে। এই পাতা নিজে থেকে আপডেট হবে। চাইলে নিজে তথ্যগুলো লিখে দিতে পারেন।")).toBeTruthy();
    const uploads = seen.filter((r) => r.path === "/documents" && r.method === "POST");
    expect(uploads.map((r) => (r.body as FormData).get("upload_anyway"))).toEqual(["false", "true"]);
    expect(uploads.every((r) => r.headers["Idempotency-Key"])).toBe(true);
  });

  it("a PDF can be picked; one the server cannot open gets a plain message, and the PDF is shown by its name", async () => {
    const inner = mockTransport();
    const transport: Transport = async (r) => r.method === "POST" && r.path === "/documents"
      ? { status: 422, body: { code: "pdf_unreadable", message: "x", details: { page: 1 } } } : inner(r);
    renderApp("/patient/capture", { lang: "en", signedIn: true, transport });
    const input = screen.getByLabelText(/Page photos/) as HTMLInputElement;
    expect(input.accept.split(",")).toContain("application/pdf");
    fireEvent.change(input, { target: { files: [new File(["%PDF-"], "lab-report.pdf", { type: "application/pdf" })] } });
    expect(screen.getByText("lab-report.pdf")).toBeTruthy();
    click(/Upload/);
    expect((await screen.findByRole("alert")).textContent).toMatch("This PDF cannot be opened");
  });

  it("more than ten files, or one over 10 MB, is refused before anything is sent, and no page is dropped in silence", async () => {
    const { seen, transport } = spy();
    renderApp("/patient/capture", { lang: "en", signedIn: true, transport });
    const upload = () => screen.getByRole("button", { name: "Upload" }) as HTMLButtonElement;
    pick(Array.from({ length: 11 }, (_, i) => `p${i}.png`));
    expect(screen.getByRole("alert").textContent).toMatch("You picked 11 files");
    expect(upload().disabled).toBe(true);
    const big = new File(["x"], "big.png", { type: "image/png" });
    Object.defineProperty(big, "size", { value: 10 * 1024 * 1024 + 1 });
    fireEvent.change(screen.getByLabelText(/Page photos/), { target: { files: [big] } });
    expect(screen.getByRole("alert").textContent).toMatch("big.png is larger than 10 MB");
    expect(upload().disabled).toBe(true);
    pick(Array.from({ length: 10 }, (_, i) => `p${i}.png`));
    expect(screen.queryByRole("alert")).toBeNull();
    click("Upload");
    await waitFor(() => expect(seen.filter((r) => r.path === "/documents" && r.method === "POST")
      .map((r) => (r.body as FormData).getAll("images").length)).toEqual([10]));
  });

  it("a failed upload sent again keeps its key, so it cannot become a second document; other photos get a new key", async () => {
    const inner = mockTransport();
    const keys: (string | undefined)[] = [];
    const transport: Transport = async (r) => {
      if (r.method !== "POST" || r.path !== "/documents") return inner(r);
      keys.push(r.headers["Idempotency-Key"]);
      return { status: 503, body: { code: "service_unavailable", message: "x", details: {} } };
    };
    renderApp("/patient/capture", { lang: "en", signedIn: true, transport });
    pick(["page.png"]);
    for (const n of [1, 2]) {
      click(/^Upload/);
      await waitFor(() => expect(keys.length).toBe(n));
      await waitFor(() => expect((screen.getByRole("button", { name: /^Upload/ }) as HTMLButtonElement).disabled).toBe(false));
    }
    pick(["other.png"]);
    click(/^Upload/);
    await waitFor(() => expect(keys.length).toBe(3));
    expect(keys[0]).toBeTruthy();
    expect([keys[1] === keys[0], keys[2] === keys[0]]).toEqual([true, false]);
  });

  it("a made-up sample paper is said to be made up and is uploaded like the patient's own photo", async () => {
    const { seen, transport } = spy();
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => (asked.push(url), new Response("synthetic")));
    renderApp("/patient/capture", { lang: "en", signedIn: true, transport });
    expect(screen.getByText(/These four papers are made up/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Document type"), { target: { value: "lab_report" } });
    fireEvent.click(screen.getByText("Printed Bangla").closest("button")!); // inside a closed <details>
    await waitFor(() => expect((screen.getByLabelText("Document type") as HTMLSelectElement).value).toBe("prescription"));
    click(/^Upload/);
    await waitFor(() => expect(seen.some((r) => r.path === "/documents" && r.method === "POST")).toBe(true));
    const form = seen.find((r) => r.path === "/documents" && r.method === "POST")!.body as FormData;
    expect((form.get("images") as File).name).toBe("sample-bangla-printed.jpg");
    expect(asked).toEqual(["/samples/bangla-printed.jpg"]);
  });

  it("retake clears the photos instead of uploading", async () => {
    renderApp("/patient/capture", { lang: "en", signedIn: true });
    pick(["blur.png"]);
    click(/Upload/);
    await screen.findByText("Some page photos didn't come out well");
    click("Retake photos");
    expect(screen.queryByText("Some page photos didn't come out well")).toBeNull();
    expect((screen.getByLabelText(/Page photos/) as HTMLInputElement).value).toBe("");
  });

  it("lists the patient's documents with their state", async () => {
    renderApp("/patient/capture", { lang: "en", signedIn: true });
    const list = within((await screen.findByText("Your documents")).closest("section")!);
    expect((await list.findAllByRole("link")).length).toBe(4);
    expect(list.getByText("Needs checking")).toBeTruthy();
  });
});

describe("M3 verification", () => {
  it("the paper's text comes filled in, with what is unsure said in words, never colour alone", async () => {
    renderApp("/patient/documents/d-review", { lang: "en", signedIn: true });
    const text = (await screen.findByLabelText("Information read from the paper")) as HTMLTextAreaElement;
    expect(text.value).toMatch(/Dr\. Synthetic Prescriber[^]*1\. SYNTH-DRUG-001 500 mg[^]*rest and fluids \[Unclear\]/);
    expect(screen.getByText("Unclear places: 1")).toBeTruthy();
    expect(screen.getAllByRole("textbox")).toHaveLength(1); // no form around it
  });

  it.each([["en", "Nothing could be read from the photo."], ["bn", "ছবি থেকে কোনো লেখা পড়া যায়নি।"]] as const)(
    "when the OCR read nothing, the page says so (%s); not when the patient chose to type it themselves", async (lang, words) => {
      const nothingRead = (engine: string): Transport => {
        const inner = mockTransport();
        return async (r) => {
          const res = await inner(r);
          if (r.method !== "GET" || r.path !== "/documents/d-review/extraction") return res;
          const body = res.body as { extraction: object };
          return { ...res, body: { ...body, text: { bn: "", en: "" }, summary: null, extraction: { ...body.extraction, engine } } };
        };
      };
      renderApp("/patient/documents/d-review", { lang, signedIn: true, transport: nothingRead("paddleocr") });
      expect((await screen.findByText(new RegExp(words))).getAttribute("role")).toBe("alert");
      cleanup();
      renderApp("/patient/documents/d-review", { lang, signedIn: true, transport: nothingRead("manual") });
      await screen.findByRole("textbox");
      expect(screen.queryByText(new RegExp(words))).toBeNull();
      expect(screen.queryByRole("list", { name: /Processing status|পড়ার অবস্থা/ })).toBeNull(); // nothing was read: no steps
    });

  it("save sends the edited text, then the document is verified and its events reach the timeline", async () => {
    const { seen, transport } = spy();
    renderApp("/patient/documents/d-review", { lang: "en", signedIn: true, transport });
    const text = (await screen.findByLabelText("Information read from the paper")) as HTMLTextAreaElement;
    const edited = text.value.replace("Dr. Synthetic Prescriber", "Dr. Checked Synthetic");
    fireEvent.change(text, { target: { value: edited } });
    click("Save to patient history");
    (await screen.findAllByRole("checkbox")).forEach((b) => fireEvent.click(b));
    expect(seen.some((r) => r.path.endsWith("/confirm"))).toBe(false); // nothing is written before the last button
    click("They match, save");
    expect(await screen.findByText(/Confirmed. The details are now on your timeline./)).toBeTruthy();
    expect(seen.find((r) => r.method === "PUT")!.body).toEqual({ text: edited });
    expect(seen.map((r) => `${r.method} ${r.path}`)).toContain("POST /documents/d-review/confirm");
    fireEvent.click(screen.getByRole("link", { name: "View timeline" }));
    expect(await screen.findByText("Dr. Checked Synthetic")).toBeTruthy();
  });

  it("reject asks first; cancelling changes nothing", async () => {
    const { seen, transport } = spy();
    renderApp("/patient/documents/d-review", { lang: "en", signedIn: true, transport });
    click(await screen.findByRole("button", { name: "Reject this document" }) && "Reject this document");
    const dialog = screen.getByRole("alertdialog");
    expect(document.activeElement?.textContent).toBe("No, go back"); // focus starts on the safe choice
    fireEvent.click(within(dialog).getByRole("button", { name: "No, go back" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(seen.some((r) => r.path.endsWith("/reject"))).toBe(false);
  });

  it("a failed extraction offers retry and manual entry; an uploaded one offers manual entry", async () => {
    renderApp("/patient/documents/d-failed", { lang: "en", signedIn: true });
    expect(await screen.findByRole("button", { name: "Try reading again" })).toBeTruthy();
    click("Enter it yourself");
    expect(((await screen.findByLabelText("Information read from the paper")) as HTMLTextAreaElement).value).toBe("");
  });

  it("never shows a safety alert to the patient", async () => {
    renderApp("/patient/documents/d-review", { lang: "en", signedIn: true });
    await screen.findByLabelText("Information read from the paper");
    expect(document.body.textContent).not.toMatch(/interaction|safety alert|conflict|override/i);
  });
});

describe("M4 timeline", () => {
  it("labels every entry's provenance, hides corrected versions under history, and filters self-reported entries", async () => {
    renderApp("/patient/timeline", { lang: "en", signedIn: true });
    fireEvent.click(await screen.findByRole("button", { name: "Filter" }));
    // audit C-05: what the patient checked never carries the verifier's mark, and each can be shown alone
    const [staff, own] = ["Checked by a verifier", "Checked by the patient"];
    for (const [mark, other, count] of [[staff, own, 4], [own, staff, 1]] as const) { // the patient's four are all of one paper
      fireEvent.click(screen.getByLabelText(mark));
      const cards = screen.getAllByRole("article");
      expect(cards).toHaveLength(count);
      for (const card of cards) {
        expect(within(card).getByText(mark)).toBeTruthy();
        expect(within(card).queryByText(other)).toBeNull();
      }
    }
    fireEvent.click(screen.getByLabelText("Self-reported"));
    expect(screen.getAllByRole("article")).toHaveLength(1); // e-bp-1 is shown only inside e-bp-2's history
    expect(screen.getByText("Corrected (version 2)")).toBeTruthy();
    expect(screen.getByText("Correction history")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Self-reported"));
    const reported = screen.getAllByRole("article");
    expect(reported).toHaveLength(1);
    expect(within(reported[0]).getByText("Patient-reported · not verified")).toBeTruthy();
    expect(within(reported[0]).queryByText(/^Checked by/)).toBeNull();
  });

  it("one paper is one card: a prescription with its medicines, a lab report with its tests; a match on any shows the whole paper", async () => {
    const inner = mockTransport();
    const ev = (event_id: string, event_type: string, source_document_id: string | null, payload: Record<string, string>, n: number, date = "2026-12-29") => ({ event_id, event_type,
      date, date_precision: "day", verification_status: "document_verified", checked_by: "patient", source_document_id,
      recorded_at: `2026-12-29T10:00:0${n}Z`, version: 1, supersedes: null, payload });
    const body = [ev("rx", "prescription", "p", { prescriber_name: "Dr. SYNTH" }, 0), ev("m1", "medication", "p", { name_as_written: "SYNTH-ONE", dose_instruction: "1+0+1" }, 1),
      ev("m2", "medication", "p", { name_as_written: "SYNTH-TWO" }, 2), ev("fu", "follow_up", "p", { follow_up_date: "2027-01-05" }, 3, "2027-01-05"),
      ev("t1", "lab_result", "l", { test_name: "SYNTH-TEST-X", result: "5", unit: "mg" }, 4), ev("t2", "lab_result", "l", { test_name: "SYNTH-TEST-Y", result: "6" }, 5),
      ev("a1", "vaccination", null, {}, 6), ev("a2", "vaccination", null, {}, 7)];
    renderApp("/patient/timeline", { lang: "en", signedIn: true,
      transport: async (r) => (r.path.endsWith("/timeline") ? { status: 200, body } : r.path.endsWith("/documents") ? { status: 200, body: [] } : inner(r)) });
    const paper = await screen.findByRole("article", { name: "Prescription" });
    expect(screen.getAllByRole("article")).toHaveLength(4); // the two papers, and two entries that came from no paper
    expect(within(paper).getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual(["SYNTH-ONE", "SYNTH-TWO", "Follow-up"]);
    expect(paper.textContent).toMatch("Dr. SYNTH");
    expect(paper.textContent).toMatch("1+0+1");
    expect(within(paper).getAllByText("Checked by the patient")).toHaveLength(1);
    expect(within(paper).getAllByRole("link", { name: "View prescription" })).toHaveLength(1);
    expect(paper.querySelector("#event-m2")).toBeTruthy(); // where a citation of one medicine lands
    const report = screen.getByRole("article", { name: "Lab report" });
    expect(within(report).getAllByRole("heading", { level: 4 }).map((h) => h.textContent)).toEqual(["SYNTH-TEST-X", "SYNTH-TEST-Y"]);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "synth-two" } });
    expect(screen.getAllByRole("article")).toEqual([paper]);
    expect(within(paper).getByText("SYNTH-ONE")).toBeTruthy();
    expect(await axeViolations(document.body)).toEqual([]);
  });

  it("a verified entry links to its source document", async () => {
    renderApp("/patient/timeline", { lang: "en", signedIn: true });
    const links = await screen.findAllByRole("link", { name: "View prescription" });
    expect(links[0].getAttribute("href")).toBe("/patient/documents/d-verified");
  });

  it("a verified document still shows its page photos, so View prescription shows the paper", async () => {
    const inner = mockTransport();
    const seen: string[] = [];
    renderApp("/patient/documents/d-verified", { lang: "en", signedIn: true, transport: (r) => { seen.push(`${r.method} ${r.path}`); return inner(r); } });
    expect(await screen.findByText("This document is verified and on your timeline.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Document photo" })).toBeTruthy();
    await waitFor(() => expect(seen).toContain("GET /documents/d-verified/images/1"));
  });
});

describe("M1/C1 Consent Center", () => {
  it("revoking asks first, then stops access and records it in the list", async () => {
    const { seen, transport } = spy();
    renderApp("/patient/consent", { lang: "en", signedIn: true, transport });
    click(await screen.findByRole("button", { name: "Stop access" }) && "Stop access");
    expect(screen.getByRole("alertdialog").textContent).toMatch("Stop ডা. সিনথেটিক চিকিৎসক's access now?");
    click("Yes, stop it");
    expect(await screen.findByText("Access stopped.")).toBeTruthy();
    expect(seen.some((r) => r.method === "POST" && r.path === "/consents/c-active/revoke")).toBe(true);
    await waitFor(() => expect(screen.getByText("No doctor has access right now.")).toBeTruthy());
  });

  it("a doctor with two active consents is listed once; Stop access ends both", async () => {
    const inner = mockTransport();
    const seen: ApiRequest[] = [];
    const transport: Transport = async (r) => {
      seen.push(r);
      if (r.method === "POST" && r.path === "/consents/c-active-2/revoke") return { status: 200, body: {} }; // unknown to the mock
      const res = await inner(r);
      if (r.method !== "GET" || r.path !== "/consents") return res;
      const list = res.body as Array<Record<string, unknown>>;
      const first = list.find((c) => c.id === "c-active");
      return first?.status === "active" ? { ...res, body: [...list, { ...first, id: "c-active-2", allowed_categories: ["timeline"] }] } : res;
    };
    renderApp("/patient/consent", { lang: "en", signedIn: true, transport });
    const doctors = within((await screen.findByText("Doctors who can see your record")).closest("section")!);
    expect(await doctors.findAllByRole("button", { name: "Stop access" })).toHaveLength(1);
    expect(doctors.getAllByText("ডা. সিনথেটিক চিকিৎসক")).toHaveLength(1);
    click("Stop access");
    click("Yes, stop it");
    expect(await screen.findByText("Access stopped.")).toBeTruthy();
    const revoked = seen.filter((r) => r.method === "POST" && r.path.endsWith("/revoke")).map((r) => r.path);
    expect(revoked).toEqual(["/consents/c-active/revoke", "/consents/c-active-2/revoke"]);
  });

  it("a revocation the server did not accept is not shown as done; the doctor stays listed (D-08)", async () => {
    const inner = mockTransport();
    const transport: Transport = async (r) => r.method === "POST" && r.path.endsWith("/revoke")
      ? { status: 503, body: { error: { code: "service_unavailable", message: "Try again." } } } : inner(r);
    renderApp("/patient/consent", { lang: "en", signedIn: true, transport });
    click(await screen.findByRole("button", { name: "Stop access" }) && "Stop access");
    click("Yes, stop it");
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.queryByText("Access stopped.")).toBeNull();
    expect(screen.getByRole("button", { name: "Stop access" })).toBeTruthy();
  });

  it("a pending doctor request explains the code, and caregiver requests can be approved", async () => {
    renderApp("/patient/consent?tab=requests", { lang: "en", signedIn: true });
    expect(await screen.findByText(/wants to see your record\. If you agree, tell only them the code/)).toBeTruthy();
    expect(screen.getByText(/phone …0042\) asks for 30 days: upload documents, view timeline/)).toBeTruthy();
    click("Allow");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Allow" })).toBeNull());
    expect(screen.getByText(/^Access allowed/)).toBeTruthy();
    fireEvent.click(within(screen.getByRole("navigation", { name: "Parts of this page" })).getByRole("link", { name: "Now" }));
    expect(screen.getAllByRole("button", { name: "Stop access" })).toHaveLength(2); // doctor + the now-active caregiver
  });

  it("cloud AI cannot be switched on where the server has none, and says why", async () => {
    renderApp("/patient/consent?tab=past", { lang: "en", signedIn: true });
    const toggle = (await screen.findAllByRole("switch"))[0] as HTMLInputElement;
    await waitFor(() => expect(screen.getByText(/not set up on this server/)).toBeTruthy());
    expect([toggle.checked, toggle.disabled]).toEqual([false, true]);
  });

  it("where the server has cloud AI, the patient reads what it means and switches it on", async () => {
    const inner = mockTransport();
    const seen: ApiRequest[] = [];
    const transport: Transport = async (r) => {
      seen.push(r);
      if (r.method === "PUT" && r.path === "/me/cloud-ai") return { status: 200, body: { cloud_ai_opt_in: true } }; // as the server, with a key set
      const res = await inner(r);
      return r.method === "GET" && r.path === "/me" ? { ...res, body: { ...(res.body as object), cloud_ai_available: true } } : res;
    };
    renderApp("/patient/consent?tab=past", { lang: "en", signedIn: true, transport });
    expect(await screen.findByText(/sent to a cloud AI service \(Google Gemini, Cloudflare, Groq or OpenRouter\)/)).toBeTruthy();
    const toggle = (await screen.findAllByRole("switch"))[0] as HTMLInputElement;
    await waitFor(() => expect(toggle.disabled).toBe(false));
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle.checked).toBe(true));
    expect(seen.find((r) => r.method === "PUT" && r.path === "/me/cloud-ai")?.body).toEqual({ opt_in: true });
  });

  it("access history shows allowed and blocked access by others, never the patient's own actions", async () => {
    const inner = mockTransport();
    const own = { at: new Date().toISOString(), actor_id: MOCK_PATIENT_ID, actor_role: "patient", action: "document.confirm", purpose: null,
                  result: "allow", reason: null, consent_id: null, actor_name: null }; // B8c: the live server lists these too
    const transport: Transport = async (r) => {
      const res = await inner(r);
      return r.path === "/me/access-history" ? { ...res, body: [own, ...(res.body as object[])] } : res;
    };
    renderApp("/patient/consent?tab=past", { lang: "en", signedIn: true, transport });
    const history = within((await screen.findByText("Who saw your information, and when")).closest("section")!);
    expect((await history.findAllByText("Allowed")).length).toBeGreaterThan(0); // allowed, not "viewed": a request or an edit is not a view
    expect(history.getByText("Blocked")).toBeTruthy();
    expect(history.queryByText("Unknown user")).toBeNull();
  });

  it("access history says what was opened and when, and folds repeated opens of the same part into one line", async () => {
    const inner = mockTransport();
    const at = (min: number) => new Date(Date.UTC(2026, 11, 15, 10, min)).toISOString();
    const entry = (min: number, action: string) => ({ at: at(min), actor_id: "d-x", actor_role: "doctor", action, purpose: "TIMELINE",
      result: "allow", reason: null, consent_id: "c-x", actor_name: "Dr. SYNTH Reader" });
    const rows = [entry(40, "GET /patients/{patient_id}/timeline"), entry(35, "GET /patients/{patient_id}/timeline"),
                  entry(30, "GET /patients/{patient_id}/timeline"), entry(20, "GET /patients/{patient_id}/summary"),
                  entry(10, "GET /documents/{document_id}/images/{n}")]; // newest first, as the server sends them
    const transport: Transport = async (r) => {
      const res = await inner(r);
      return r.path === "/me/access-history" ? { ...res, body: rows } : res;
    };
    renderApp("/patient/consent?tab=past", { lang: "en", signedIn: true, transport });
    const history = within((await screen.findByText("Who saw your information, and when")).closest("section")!);
    const items = await history.findAllByRole("listitem");
    expect(items).toHaveLength(3); // three timeline opens in a row are one line
    expect(items[0].textContent).toMatch("Timeline · 3 times");
    expect(items[0].textContent).toMatch(/15 Dec 2026, \d\d:\d\d/); // the time, not only the day
    expect(items[1].textContent).toMatch("Summary");
    expect(items[2].textContent).toMatch("Documents");
  });

  it("access history never says a request, an ended access or a cloud AI send was allowed to see the record", async () => {
    const inner = mockTransport();
    const entry = (hour: number, action: string, actor: object = {}) => ({ at: `2026-12-15T${hour}:00:00Z`, actor_id: "d-x", actor_role: null, action,
      purpose: "TIMELINE", result: "allow", reason: null, consent_id: "c-x", actor_name: "Dr. SYNTH Reader", ...actor });
    const system = { actor_id: null, actor_name: null };
    const rows = [entry(17, "cloud_ai.send", system), entry(16, "consent.expire", system), entry(15, "consent.create"), entry(14, "consent.end"),
                  entry(13, "caregiver.request"), entry(12, "GET /patients/{patient_id}/timeline")];
    const transport: Transport = async (r) => {
      const res = await inner(r);
      return r.path === "/me/access-history" ? { ...res, body: rows } : res;
    };
    renderApp("/patient/consent?tab=past", { lang: "en", signedIn: true, transport });
    const history = within((await screen.findByText("Who saw your information, and when")).closest("section")!);
    const items = (await history.findAllByRole("listitem")).map((x) => x.textContent!);
    expect(items).toHaveLength(6); // a request and an ending in a row stay two lines
    expect(items[0]).toMatch(/^Cloud AI.*Photos sent$/);
    expect(items[1]).toMatch(/^SwasthyoID.*Access ended$/);
    expect(items[2]).toMatch(/Reader.*Asked for access$/);
    expect(items[3]).toMatch(/Reader.*Access ended$/);
    expect(items[4]).toMatch(/Reader.*Asked for access$/);
    expect(items[5]).toMatch(/Timeline.*Allowed$/);
  });

  it("access history counts repeated cloud AI sends and leaves out the app's own safety checks", async () => {
    const inner = mockTransport();
    const entry = (minute: number, action: string, result: string) => ({ at: `2026-12-15T10:${minute}:00Z`, actor_id: null, actor_role: null, action,
      purpose: null, result, reason: null, consent_id: null, actor_name: null });
    const rows = [entry(40, "cloud_ai.send", "allow"), entry(35, "safety.check.blocked", "deny"), entry(30, "cloud_ai.send", "allow"),
                  entry(25, "cloud_ai.send", "allow"), entry(20, "safety.check.completed", "allow")];
    const transport: Transport = async (r) => {
      const res = await inner(r);
      return r.path === "/me/access-history" ? { ...res, body: rows } : res;
    };
    renderApp("/patient/consent?tab=past", { lang: "en", signedIn: true, transport });
    const history = within((await screen.findByText("Who saw your information, and when")).closest("section")!);
    const items = await history.findAllByRole("listitem");
    expect(items).toHaveLength(1);
    expect(items[0].textContent).toMatch(/^Cloud AI3 times.*Photos sent$/);
  });

  it("access history names the cloud AI service and links the document, one line for each of both", async () => {
    const inner = mockTransport();
    const entry = (minute: number, reason: string, document_id: string) => ({ at: `2026-12-15T10:${minute}:00Z`, actor_id: null, actor_role: null,
      action: "cloud_ai.send", purpose: "CLOUD_AI", result: "allow", reason, consent_id: null, actor_name: null, document_id });
    const rows = [entry(40, "openrouter", "d-review"), entry(39, "openrouter", "d-review"), entry(38, "gemini", "d-review"), entry(37, "gemini", "d-other")];
    const transport: Transport = async (r) => {
      const res = await inner(r);
      return r.path === "/me/access-history" ? { ...res, body: rows } : res;
    };
    renderApp("/patient/consent?tab=past", { lang: "en", signedIn: true, transport });
    const history = within((await screen.findByText("Who saw your information, and when")).closest("section")!);
    const items = await history.findAllByRole("listitem");
    expect(items.map((x) => x.textContent!.replace(/·.*?(See|Photos)/, "·$1").slice(0, 26))).toEqual(
      ["Cloud AI: OpenRouter2 time", "Cloud AI: Google Gemini15 ", "Cloud AI: Google Gemini15 "]);
    expect(history.getAllByRole("link", { name: "See which document" }).map((a) => a.getAttribute("href")))
      .toEqual(["/patient/documents/d-review", "/patient/documents/d-review", "/patient/documents/d-other"]);
  });
});

describe("accessibility of every F1 page", () => {
  it.each(["/patient/login", "/patient", "/patient/capture", "/patient/documents/d-review", "/patient/timeline", "/patient/consent",
    "/patient/consent?tab=requests", "/patient/consent?tab=past", "/patient/more"])(
    "%s has no axe violations once loaded", async (path) => {
      const { container } = renderApp(path, { signedIn: path !== "/patient/login" });
      await screen.findAllByRole("heading", { level: 1 });
      await waitFor(() => expect(screen.queryAllByText("লোড হচ্ছে…")).toEqual([])); // every part of the page
      expect(await axeViolations(container)).toEqual([]);
    });
});
