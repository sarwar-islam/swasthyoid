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
import { CHROME, openChrome, until, wait } from "./chrome.mjs";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const API = 8791, WEB = 5191;
const DOCTOR = "+8801900000105", PATIENT = "+8801700000101"; // devtools/seed.py
const PYTHON = process.env.PYTHON ?? [join(ROOT, ".venv/Scripts/python.exe"), join(ROOT, ".venv/bin/python")].find(existsSync) ?? "python";
if (!process.env.DATABASE_URL || !CHROME) throw new Error("DATABASE_URL must be set and Chrome installed (or named in CHROME)");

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

async function journeys(password, healthId, { person, step }) {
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
let chrome = null;
try {
  const made = onServer(`CREATE DATABASE ${database}`);
  if (made.status !== 0) throw new Error(`the database could not be made: ${made.stderr?.trim().split("\n").at(-1) ?? made.error}`);
  const seed = spawnSync(PYTHON, ["-m", "swasthyoid.devtools.seed"], { cwd: ROOT, env, encoding: "utf8" });
  const password = /^ {2}password +(\S+)/m.exec(seed.stdout ?? "")?.[1], healthId = /Health ID (\S+?);/.exec(seed.stdout ?? "")?.[1];
  if (!password || !healthId) throw new Error(`the seed failed: ${seed.stderr?.slice(-800) ?? seed.error}`);
  start("api", PYTHON, ["-m", "uvicorn", "swasthyoid.api.main:app", "--host", "127.0.0.1", "--port", String(API), "--log-level", "warning"]);
  start("web", process.execPath, [join(ROOT, "web/node_modules/vite/bin/vite.js"), "web", "--port", String(WEB), "--strictPort"]);
  [chrome] = await Promise.all([openChrome(temp, `http://localhost:${WEB}`), until("the API", async () => (await fetch(`http://127.0.0.1:${API}/health`)).ok, 60),
    until("the web", async () => (await fetch(`http://localhost:${WEB}/`)).ok, 60)]);
  start("safety", PYTHON, ["-m", "swasthyoid.workers.safety"]); // after the API's own schema step
  await journeys(password, healthId, chrome);
} catch (e) {
  failure = e;
  console.error(`FAIL ${e.message}`);
  await chrome?.tell();
  for (const { name, child, said } of running) if ((child.exitCode !== null || name === "api")) console.error(`--- ${name} (exit ${child.exitCode}): ${said}`);
} finally {
  await chrome?.close();
  for (const { child } of running) child.kill();
  await wait(500);
  const gone = onServer(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
  if (gone.status !== 0) console.error(`the database ${database} is still there: ${gone.stderr?.trim().split("\n").at(-1)}`);
  rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
if (!failure) console.log("all journeys passed");
process.exit(failure ? 1 : 0);
