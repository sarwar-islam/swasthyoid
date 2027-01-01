/** Chrome over its own protocol, for journeys.mjs and site.mjs: it needs no package.
 * shortcut: move to Playwright when there are many more journeys. */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

export const CHROME = process.env.CHROME ?? ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find(existsSync);

export const wait = (ms) => new Promise((done) => setTimeout(done, ms));
/** Asks until the answer is not empty; the last reason is told when it never is. */
export async function until(what, ask, seconds = 20) {
  let last;
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(150)) {
    try {
      const answer = await ask();
      if (answer) return answer;
    } catch (e) { last = e.message; }
  }
  throw new Error(`${what}: not within ${seconds} s${last ? ` (${last})` : ""}`);
}

/** A Chrome with its own folder in `temp`, looking at the site at `web`. */
export async function openChrome(temp, web) {
  const DEBUG = 9391;
  let sent = 0;
  const answers = new Map(), thrown = [], people = [];
  const child = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${join(temp, "chrome")}`, "--no-first-run",
    ...(process.env.CI ? ["--no-sandbox"] : []), "about:blank"], { stdio: "ignore" }); // GitHub's runners allow Chrome no sandbox; only our own pages open here
  const { webSocketDebuggerUrl } = await until("Chrome", async () => (await fetch(`http://127.0.0.1:${DEBUG}/json/version`)).json());
  const socket = new WebSocket(webSocketDebuggerUrl);
  const send = (method, params = {}, sessionId) => new Promise((done, failed) => {
    answers.set(++sent, { done, failed });
    socket.send(JSON.stringify({ id: sent, method, params, sessionId }));
  });
  await new Promise((done, failed) => { socket.onopen = done; socket.onerror = failed; });
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.method === "Runtime.exceptionThrown") thrown.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    const waiting = answers.get(m.id);
    answers.delete(m.id);
    if (m.error) waiting?.failed(new Error(m.error.message)); else waiting?.done(m.result);
  };

  /** One person: a page with cookies and storage of its own. */
  async function person(name, width, height) {
    const { browserContextId } = await send("Target.createBrowserContext");
    const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const tell = (method, params) => send(method, params, sessionId);
    await tell("Page.enable");
    await tell("Runtime.enable");
    await tell("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    const run = async (code, ...args) => {
      const r = await tell("Runtime.evaluate", { expression: `(${code})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description.split("\n")[0] ?? r.exceptionDetails.text);
      return r.result.value;
    };
    const press = async (text, within, byText) => {
      const at = { ...await until(`${name}: press "${text}"`, () => run(place, text, within, byText)), button: "left", clickCount: 1 };
      await tell("Input.dispatchMouseEvent", { type: "mousePressed", ...at });
      await tell("Input.dispatchMouseEvent", { type: "mouseReleased", ...at });
    };
    const text = () => run(() => document.body.innerText);
    const me = {
      name, run, text, tell,
      go: (path) => tell("Page.navigate", { url: `${web}${path}` }),
      press: (words, within) => press(words, within, true),
      pressAt: (selector) => press(selector, null, false),
      /** Typed like a person does it: a click into the box, everything in it marked, then the text. */
      type: async (selector, value) => {
        await press(selector, null, false);
        await run((s) => document.querySelector(s).select(), selector);
        await tell("Input.insertText", { text: value });
      },
      see: (words, seconds) => until(`${name}: see "${words}"`, async () => (await text()).includes(words), seconds),
      /** Never at once: the page must first show `once`, which proves that it is there to be read. */
      seeNot: async (words, once) => {
        await me.see(once);
        if ((await text()).includes(words)) throw new Error(`${name}: "${words}" is on the page`);
      },
    };
    people.push(me);
    return me;
  }


  const step = async (what, act) => {
    const from = Date.now();
    await act();
    if (thrown.length) throw new Error(`an error in the page: ${thrown[0]}`);
    console.log(`ok   ${what} (${((Date.now() - from) / 1000).toFixed(1)} s)`);
  };
  return {
    person, step,
    /** What is on every page now, for a failure. */
    tell: async () => {
      for (const p of people) console.error(`--- ${p.name}: ${await p.run(() => `${location.pathname}\n${document.body.innerText.slice(0, 900)}`).catch(() => "no page")}`);
    },
    close: async () => {
      await Promise.race([send("Browser.close").catch(() => {}), wait(3000)]); // closed by itself, it lets go of its folder
      child.kill();
      await wait(500);
    },
  };
}

/** Runs in the page: where to click for this text (or selector), or why that is not possible yet. */
function place(text, within, byText) {
  if (document.fonts.status !== "loaded") throw new Error("the fonts are still coming, and the page moves when they do");
  const said = (e) => [e.textContent, e.getAttribute("aria-label")].map((s) => (s ?? "").replace(/\s+/g, " ").trim());
  const root = within ? document.querySelector(within) : document;
  const all = byText ? [...(root?.querySelectorAll("a, button, summary, label") ?? [])] : [root?.querySelector(text)].filter(Boolean);
  const shown = all.filter((e) => e.getClientRects().length && !e.disabled);
  const e = byText ? shown.find((x) => said(x).includes(text)) ?? shown.find((x) => said(x).some((s) => s.includes(text))) : shown[0];
  if (!e) throw new Error("not on the page, or not usable");
  e.scrollIntoView({ block: "center", behavior: "instant" });
  const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, top = document.elementFromPoint(x, y);
  if (!e.contains(top) && !(e.matches("input") && top?.closest("label")?.contains(e))) throw new Error(`covered by ${top?.outerHTML.slice(0, 80)}`);
  return { x, y };
}
