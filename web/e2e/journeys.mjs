/** The main journeys (FRD 1.4) in a real Chrome against the real API, on a database of their own. Synthetic data only.
 *
 *     DATABASE_URL=postgresql://... node web/e2e/journeys.mjs        (Node 24, Chrome, the project's Python; PYTHON and CHROME name others)
 *
 * It creates a database named e2e_... on that server, seeds it, starts the API, the safety worker and the web, and removes all of it
 * at the end; no other database is touched. Pages are found by the app's own Bangla texts (i18n/strings.ts), so a new wording breaks nothing.
 * shortcut: Chrome is driven over its own protocol to need no package; move to Playwright when there are many more journeys.
 */
import { spawn, spawnSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { bn } from "../src/i18n/strings.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const API = 8791, WEB = 5191, DEBUG = 9391;
const DOCTOR = "+8801900000105", PATIENT = "+8801700000101"; // devtools/seed.py
const PYTHON = process.env.PYTHON ?? [join(ROOT, ".venv/Scripts/python.exe"), join(ROOT, ".venv/bin/python")].find(existsSync) ?? "python";
const CHROME = process.env.CHROME ?? ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find(existsSync);
if (!process.env.DATABASE_URL || !CHROME) throw new Error("DATABASE_URL must be set and Chrome installed (or named in CHROME)");

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
/** Asks until the answer is not empty; the last reason is told when it never is. */
async function until(what, ask, seconds = 20) {
  let last;
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(150)) {
    try {
      const answer = await ask();
      if (answer) return answer;
    } catch (e) { last = e.message; }
  }
  throw new Error(`${what}: not within ${seconds} s${last ? ` (${last})` : ""}`);
}

/** What an authenticator app shows for this base32 key now (RFC 6238), to try the staff's second step as they do. */
function appCode(key) {
  const bits = [...key].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  const step = Buffer.alloc(8);
  step.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const mac = createHmac("sha1", Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)))).update(step).digest();
  return String((mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

const temp = mkdtempSync(join(tmpdir(), "swasthyoid-e2e-"));
const database = `e2e_${randomBytes(6).toString("hex")}`;
const fernet = () => `${randomBytes(32).toString("base64url")}=`;
const url = new URL(process.env.DATABASE_URL);
url.pathname = `/${database}`;
const env = { ...process.env, DATABASE_URL: url.href, APP_ENV: "development", PYTHONUTF8: "1", PYTHONPATH: ROOT, DOCUMENT_STORE: join(temp, "documents"),
  PII_KEY: fernet(), DOCUMENT_KEY: fernet(), EXTRACTION_KEY: fernet(), HMAC_KEY: randomBytes(32).toString("hex"), JWT_SECRET: randomBytes(32).toString("hex"),
  TIMELINE_CONSENT_HOURS: "24", SAFETY_POLL_SECONDS: "1", DRUG_CATALOG_PATH: join(ROOT, "swasthyoid/devtools/synthetic_catalog.csv"),
  DRUG_CATALOG_SOURCE: "SYNTHETIC catalog: made-up names", VITE_API_MODE: "live", SWASTHYOID_API_TARGET: `http://127.0.0.1:${API}` };
for (const name of ["SWASTHYOID_TEST_MODE_CONFIRM", "EMERGENCY_ACCESS_ENABLED", "PROXY_SECRET", "OPENROUTER_API_KEY"]) delete env[name];
const onServer = (sql) => spawnSync(PYTHON, ["-c", "import os, sys, psycopg\nwith psycopg.connect(os.environ['DATABASE_URL'], autocommit=True) as c: c.execute(sys.argv[1])", sql],
  { env: process.env, encoding: "utf8" });
const running = [];
function start(name, command, args) {
  const child = spawn(command, args, { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"] });
  const seen = { name, child, said: "" };
  for (const out of [child.stdout, child.stderr]) out.on("data", (d) => { seen.said = (seen.said + d).slice(-2000); });
  running.push(seen);
}

// ---- Chrome: one signed-in person per page, each with cookies and storage of their own
let socket, sent = 0;
const answers = new Map(), thrown = [];
const send = (method, params = {}, sessionId) => new Promise((done, failed) => {
  answers.set(++sent, { done, failed });
  socket.send(JSON.stringify({ id: sent, method, params, sessionId }));
});
async function openChrome() {
  start("chrome", CHROME, ["--headless=new", `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${join(temp, "chrome")}`, "--no-first-run",
    ...(process.env.CI ? ["--no-sandbox"] : []), "about:blank"]); // GitHub's runners allow Chrome no sandbox; only our own pages open here
  const { webSocketDebuggerUrl } = await until("Chrome", async () => (await fetch(`http://127.0.0.1:${DEBUG}/json/version`)).json());
  socket = new WebSocket(webSocketDebuggerUrl);
  await new Promise((done, failed) => { socket.onopen = done; socket.onerror = failed; });
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.method === "Runtime.exceptionThrown") thrown.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    const waiting = answers.get(m.id);
    answers.delete(m.id);
    if (m.error) waiting?.failed(new Error(m.error.message)); else waiting?.done(m.result);
  };
}

/** Runs in the page: where to click for this text (or selector), or why that is not possible yet. */
function place(text, within, byText) {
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

const people = [];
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
    name, run, text,
    go: (path) => tell("Page.navigate", { url: `http://localhost:${WEB}${path}` }),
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

async function journeys(password, healthId) {
  const patient = await person("patient", 390, 844), doctor = await person("doctor", 1280, 800);
  const today = new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10).split("-").reverse().join("/"); // in Bangladesh, as typed

  await step("a page of the record asks a stranger to sign in", async () => {
    await patient.go("/patient/timeline");
    await until("the sign-in page", () => patient.run(() => location.pathname === "/patient/login"));
  });
  await step("a wrong password is refused, the right one opens the page that was asked for", async () => {
    await patient.type("#phone", PATIENT);
    await patient.type("#password", "not-the-password");
    await patient.press(bn["login.verify"], "form");
    await patient.see(bn["err.invalid_password"]);
    await patient.type("#password", password);
    await patient.press(bn["login.verify"], "form");
    await patient.see(bn["tl.heading"]);
    await patient.go("/patient");
    await patient.see(healthId);
  });
  await step("a paper is checked by the patient, and only then is in the timeline", async () => {
    await patient.go("/patient/timeline");
    await patient.seeNot("E2E-MEDICINE", bn["tl.checkNow"]);
    await patient.press(bn["tl.checkNow"]);
    await patient.type("#paper-text", `${bn["reading.cat.date"]}: ${today}\n\nE2E-MEDICINE 5 mg\n0+0+1`);
    await patient.press(bn["reading.save"]);
    await patient.see(bn["reading.history"]);
    const boxes = await patient.run(() => document.querySelectorAll(".history input[type=checkbox]").length);
    for (let n = 0; n < boxes; n++) { // each number is matched with the paper by hand
      await patient.run((i) => { [...document.querySelectorAll(".history input[type=checkbox]")][i].id = "e2e-tick"; }, n);
      await patient.pressAt("#e2e-tick");
      await patient.run(() => document.getElementById("e2e-tick").removeAttribute("id"));
    }
    await patient.press(bn["reading.keep"]);
    await patient.see(bn["verify.done"]);
  });
  await step("a symptom is written, and the timeline finds it by its date", async () => {
    await patient.go("/patient/symptoms");
    await patient.type("#own-symptom_text", "E2E-SYMPTOM");
    await patient.press(bn["vitals.save"], "form");
    await patient.see(bn["sym.saved"]);
    await patient.go("/patient/timeline");
    await patient.see("E2E-SYMPTOM");
    await patient.press(bn["tl.more"]);
    await patient.type("#tl-from", today);
    await patient.seeNot("SYNTH-DRUG-003", "E2E-MEDICINE");
    await patient.type("#tl-from", "");
    await patient.type("#tl-to", "2020");
    await patient.see(bn["tl.noMatch"]);
  });
  await step("the doctor gets in only with the code from the patient's own phone", async () => {
    await doctor.go("/doctor/login");
    await doctor.type("#phone", DOCTOR);
    await doctor.type("#password", password);
    await doctor.press(bn["login.verify"], "form");
    await doctor.see(bn["2fa.enrolTitle"]); // nothing opens with the password alone
    const key = await until("the key for the app", () => doctor.run(() => document.querySelector("main ol .mono")?.textContent.replaceAll(" ", "")));
    await doctor.type("#second-code", appCode(key));
    await doctor.press(bn["2fa.continue"], "form");
    await doctor.see(bn["2fa.codesTitle"]);
    await doctor.run(() => document.querySelector("main input[type=checkbox]").click());
    await doctor.press(bn["2fa.continue"]);
    await doctor.type("#health-id", healthId);
    await doctor.press(bn["cat.safety"]);
    await doctor.press(bn["req.method.otp"]);
    await doctor.press(bn["req.send"]);
    await doctor.see(bn["req.codeTitle"]);
    await patient.go("/patient/consent?tab=requests");
    const code = await until("the code", () => patient.run(() => document.querySelector(".qr-code")?.textContent));
    await doctor.type("#consent-code", "0");
    await doctor.press(bn["req.confirm"]);
    await until("the wrong code to be refused", () => doctor.run(() => !!document.querySelector("form .error-note")));
    await doctor.type("#consent-code", code);
    await doctor.press(bn["req.confirm"]);
    await until("the record", () => doctor.run(() => /^\/doctor\/patients\/.+/.test(location.pathname)));
  });
  const record = await doctor.run(() => location.pathname.split("/").slice(0, 4).join("/"));
  await step("the doctor reads the checked medicine and the patient's own words", async () => {
    await doctor.go(`${record}/timeline`);
    await doctor.see("E2E-MEDICINE");
    await doctor.see("E2E-SYMPTOM");
  });
  await step("the made-up conflict of two medicines raises an alert, which the doctor acknowledges", async () => {
    await doctor.go(`${record}/alerts`);
    await doctor.press(bn["al.ack"]);
    await doctor.see(bn["al.acknowledged"]);
  });
  await step("the patient ends the access, and the doctor's next look is refused", async () => {
    await patient.go("/patient/consent");
    await patient.press(bn["consent.revoke"], "main");
    await patient.press(bn["consent.revokeYes"], "[role=alertdialog]");
    await patient.see(bn["consent.noDoctors"]);
    await doctor.see(bn["bar.revoked"], 30); // the open page asks the server every 15 seconds
    await doctor.go(`${record}/timeline`);
    await doctor.seeNot("E2E-MEDICINE", bn["ws.unknown"]);
    await patient.go("/patient/consent?tab=past");
    await patient.see("Dr. SYNTH Doctor");
  });
}

let failure = null;
try {
  const made = onServer(`CREATE DATABASE ${database}`);
  if (made.status !== 0) throw new Error(`the database could not be made: ${made.stderr?.trim().split("\n").at(-1) ?? made.error}`);
  const seed = spawnSync(PYTHON, ["-m", "swasthyoid.devtools.seed"], { cwd: ROOT, env, encoding: "utf8" });
  const password = /^ {2}password +(\S+)/m.exec(seed.stdout ?? "")?.[1], healthId = /Health ID (\S+?);/.exec(seed.stdout ?? "")?.[1];
  if (!password || !healthId) throw new Error(`the seed failed: ${seed.stderr?.slice(-800) ?? seed.error}`);
  start("api", PYTHON, ["-m", "uvicorn", "swasthyoid.api.main:app", "--host", "127.0.0.1", "--port", String(API), "--log-level", "warning"]);
  start("web", process.execPath, [join(ROOT, "web/node_modules/vite/bin/vite.js"), "web", "--port", String(WEB), "--strictPort"]);
  await Promise.all([openChrome(), until("the API", async () => (await fetch(`http://127.0.0.1:${API}/health`)).ok, 60),
    until("the web", async () => (await fetch(`http://localhost:${WEB}/`)).ok, 60)]);
  start("safety", PYTHON, ["-m", "swasthyoid.workers.safety"]); // after the API's own schema step
  await journeys(password, healthId);
} catch (e) {
  failure = e;
  console.error(`FAIL ${e.message}`);
  for (const p of people) console.error(`--- ${p.name}: ${await p.run(() => `${location.pathname}\n${document.body.innerText.slice(0, 900)}`).catch(() => "no page")}`);
  for (const { name, child, said } of running) if (name !== "chrome" && (child.exitCode !== null || name === "api")) console.error(`--- ${name} (exit ${child.exitCode}): ${said}`);
} finally {
  if (socket) await Promise.race([send("Browser.close").catch(() => {}), wait(3000)]); // closed by itself, it lets go of its folder
  for (const { child } of running) child.kill();
  await wait(500);
  const gone = onServer(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
  if (gone.status !== 0) console.error(`the database ${database} is still there: ${gone.stderr?.trim().split("\n").at(-1)}`);
  rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
if (!failure) console.log("all journeys passed");
process.exit(failure ? 1 : 0);
