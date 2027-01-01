/** The open pages of the built site in a real Chrome: search and sharing tags, the size of the first download, every width, both languages,
 * the menu by keyboard, accessibility, the forms' errors, the demo, and the app after a new release and without internet.
 *
 *     npm --prefix web run build && node web/e2e/site.mjs        (Node 24 and Chrome; CHROME names another)
 *
 * It serves web/dist by the rules of web/vercel.json, with no API behind it (/api answers 503). Nothing leaves this computer.
 */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { bn, en } from "../src/i18n/strings.ts";
import { DEMO } from "../src/content/demo.ts";
import { openChrome, until } from "./chrome.mjs";

const WEB = fileURLToPath(new URL("..", import.meta.url)), DIST = join(WEB, "dist"), PORT = 5193;
const SITE = "https://swasthyoid.vercel.app";
const WIDTHS = [320, 375, 430, 600, 768, 960, 1024, 1100, 1160, 1239, 1240, 1280, 1440, 1920];
const LIMIT_KB = 120;
if (!existsSync(join(DIST, "app.html"))) throw new Error("build the site first: npm --prefix web run build");

const host = JSON.parse(readFileSync(join(WEB, "vercel.json"), "utf8"));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon",
  ".woff2": "font/woff2", ".webmanifest": "application/manifest+json", ".xml": "application/xml", ".txt": "text/plain" };
const rules = host.rewrites.map(({ source, destination }) => {
  const [, name, names, more] = /^\/:(\w+)\(([a-z|-]+)\)(\/:path\*)?$/.exec(source); // the two shapes vercel.json uses
  return { at: new RegExp(`^/(${names})${more ? "(?:/.*)?" : ""}$`), to: (found) => destination.replace(`:${name}`, found) };
});
const headers = Object.fromEntries(host.headers[0].headers.filter(({ key }) => !/^(Strict-Transport|Access-Control)/.test(key)).map(({ key, value }) => [key, value]));
const gone = new Set(), api = []; // files a "new release" has taken away; what was asked of the API
const isFile = (path) => existsSync(join(DIST, path)) && statSync(join(DIST, path)).isFile();
const server = createServer((request, answer) => {
  const { pathname } = new URL(request.url, "http://localhost");
  if (pathname.startsWith("/api/")) {
    api.push(pathname);
    return answer.writeHead(503, { ...headers, "content-type": "application/json" }).end('{"code":"unavailable","message":"synthetic"}');
  }
  const rule = rules.map(({ at, to }) => at.exec(pathname) && to(at.exec(pathname)[1])).find(Boolean);
  const file = pathname === "/" ? "/index.html" : isFile(pathname) && !gone.has(pathname) ? pathname : rule;
  answer.writeHead(file ? 200 : 404, { ...headers, "content-type": TYPES[extname(file ?? "/404.html")] ?? "application/octet-stream" }).end(readFileSync(join(DIST, file ?? "404.html")));
});

const page = async (path) => { const r = await fetch(`http://localhost:${PORT}${path}`); return { status: r.status, html: await r.text() }; };
const tag = (html, pattern) => [...html.matchAll(pattern)].map((m) => m[1]);

async function served() {
  const seen = new Set();
  for (const [path, address, lang] of [["/", "/bn", "bn"], ["/bn", "/bn", "bn"], ["/en", "/en", "en"], ["/privacy", "/privacy", "bn"], ["/terms", "/terms", "bn"], ["/demo", "/demo", "bn"]]) {
    const { status, html } = await page(path);
    assert.equal(status, 200, path);
    assert.ok(html.includes(`<html lang="${lang}"`), `${path}: language`);
    assert.deepEqual(tag(html, /rel="canonical" href="([^"]+)"/g), [SITE + address]);
    assert.deepEqual(tag(html, /og:url" content="([^"]+)"/g), [SITE + address]);
    assert.deepEqual(tag(html, /og:image" content="([^"]+)"/g), [`${SITE}/og-${lang}.png`]);
    assert.deepEqual(tag(html, /twitter:card" content="([^"]+)"/g), ["summary_large_image"]);
    assert.ok(!html.includes("noindex"), `${path} may be found`);
    const [title] = tag(html, /<title>([^<]+)</g);
    assert.ok(title.length > 20 && (path === "/bn" || !seen.has(title)), `${path}: a title of its own`);
    seen.add(title);
  }
  assert.equal(tag((await page("/en")).html, /hreflang="([^"]+)"/g).join(), "bn,en,x-default");
  assert.ok((await page("/en")).html.includes(en["land.hero"]) && (await page("/bn")).html.includes(bn["land.hero"]), "the words are in the served page");
  for (const path of ["/patient", "/patient/login", "/doctor/patients/x", "/verifier/login", "/console"]) {
    const { status, html } = await page(path);
    assert.ok(status === 200 && html.includes('name="robots" content="noindex"'), `${path} is kept out of search`);
  }
  assert.equal((await page("/no-such-page")).status, 404);
  for (const file of ["og-bn.png", "og-en.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png", "favicon.ico", "sitemap.xml", "robots.txt"]) assert.ok(isFile(file), file);
  for (const { src, sizes } of JSON.parse(readFileSync(join(DIST, "manifest.webmanifest"), "utf8")).icons.filter(({ type }) => type === "image/png")) {
    const png = readFileSync(join(DIST, src));
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);
  }
}

/** What the visitor's browser fetched for the page it shows. */
const fetched = () => performance.getEntriesByType("resource").map((r) => new URL(r.name).pathname);
const fits = () => {
  const wide = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  if (wide <= 0) return "";
  const guilty = [...document.querySelectorAll("body *")].find((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1 && !e.closest(".sr-only"));
  return `${wide}px too wide: ${guilty?.outerHTML.slice(0, 120)}`;
};

let chrome = null, failure = null;
setTimeout(() => { console.error("FAIL not finished within 3 minutes"); process.exit(1); }, 180_000).unref();
const temp = mkdtempSync(join(tmpdir(), "swasthyoid-site-"));
try {
  await new Promise((done) => server.listen(PORT, done));
  chrome = await openChrome(temp, `http://localhost:${PORT}`);
  const { person, step } = chrome;
  const axe = readFileSync(join(WEB, "node_modules/axe-core/axe.min.js"), "utf8");
  const accessible = async (who, where) => {
    await who.tell("Runtime.evaluate", { expression: axe });
    const found = await who.run(async () => (await window.axe.run(document)).violations.filter((v) => ["serious", "critical"].includes(v.impact))
      .map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target).join(" | ")}`));
    assert.deepEqual(found, [], where);
  };
  const size = (who, width, height = 800) => who.tell("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  const key = async (who, name, code, text) => {
    await who.tell("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key: name, code: name, windowsVirtualKeyCode: code, ...(text ? { text } : {}) });
    await who.tell("Input.dispatchKeyEvent", { type: "keyUp", key: name, code: name, windowsVirtualKeyCode: code });
  };
  const visitor = await person("visitor", 390, 844);
  /** The served page is there before the app is: a press in between does nothing, and a focus is lost when the app draws its own page over it.
   * So the heading itself must be the app's; the root is marked earlier, before anything is drawn. */
  const alive = () => until("the app has taken over", () => visitor.run(() => Object.keys(document.querySelector("#root main h1") ?? {}).some((k) => k.startsWith("__reactFiber"))));

  await step("each page has its own tags in the served file, the portals are kept out of search", served);

  await step(`the first page's own JavaScript is at most ${LIMIT_KB} KB, with nothing of the portals`, async () => {
    await visitor.go("/bn");
    await visitor.see(bn["land.hero"]);
    await alive();
    const files = await visitor.run(fetched), js = files.filter((f) => f.endsWith(".js")), fonts = files.filter((f) => f.endsWith(".woff2"));
    const kb = js.reduce((sum, f) => sum + gzipSync(readFileSync(join(DIST, f))).length, 0) / 1024;
    console.log(`     ${js.length} JS files, ${kb.toFixed(1)} KB compressed; ${fonts.length} fonts`);
    assert.ok(kb <= LIMIT_KB, `${kb.toFixed(1)} KB`);
    assert.ok(!js.some((f) => /Workspace|Admin|Reviewer|Verifier|Patients|Shells|\/all-/.test(f)), js.join());
    assert.deepEqual(api, [], "a new visitor asks the server nothing");
  });

  await step(`the landing page and the demo fit ${WIDTHS.length} widths in both languages`, async () => {
    for (const [path, words] of [["/bn", bn["land.hero"]], ["/en", en["land.hero"]], ["/demo", null]]) {
      await size(visitor, WIDTHS[0]);
      await visitor.go(path);
      await visitor.see(words ?? DEMO.en.banner);
      for (const width of WIDTHS) {
        await size(visitor, width);
        assert.equal(await visitor.run(fits), "", `${path} at ${width}`);
      }
    }
    await size(visitor, 390, 844);
  });

  await step("with the largest words nothing runs off the page", async () => {
    await visitor.run(() => localStorage.setItem("swasthyoid.text", "larger"));
    for (const path of ["/bn", "/en", "/privacy", "/demo", "/patient/login", "/patient/register", "/doctor/register"]) {
      await size(visitor, WIDTHS[0]);
      await visitor.go(path);
      await until(`${path} is drawn in the chosen size`, () => visitor.run((p) => location.pathname === p && !!document.querySelector("main h1") && getComputedStyle(document.documentElement).fontSize === "20.8px", path));
      for (const width of WIDTHS) {
        await size(visitor, width);
        assert.equal(await visitor.run(fits), "", `${path} at ${width}`);
      }
    }
    await visitor.run(() => localStorage.removeItem("swasthyoid.text"));
    await size(visitor, 390, 844);
  });

  await step("the language button goes between /bn and /en, and the choice stays", async () => {
    await visitor.go("/bn");
    await visitor.see(bn["land.hero"]);
    await alive();
    await visitor.pressAt(".menu-toggle");
    await visitor.press(bn["lang.switchLabel"], "#land-menu");
    await visitor.see(en["land.hero"]);
    assert.deepEqual(await visitor.run(() => [location.pathname, document.documentElement.lang]), ["/en", "en"]);
    await visitor.go("/");
    await visitor.see(en["land.hero"]);
  });

  await step("the menu opens and closes by keyboard, and the focus comes back", async () => {
    await visitor.go("/en");
    await visitor.see(en["land.hero"]);
    await alive();
    await visitor.run(() => document.querySelector(".menu-toggle").focus());
    await key(visitor, "Enter", 13, "\r");
    await until("open", () => visitor.run(() => document.querySelector(".menu-toggle").getAttribute("aria-expanded") === "true"));
    await key(visitor, "Escape", 27);
    await until("closed", () => visitor.run(() => document.querySelector(".menu-toggle").getAttribute("aria-expanded") === "false" && document.activeElement.className.includes("menu-toggle")));
  });

  await step("no serious accessibility problem on the open pages, in both themes, also with stronger contrast", async () => {
    for (const [theme, contrast] of [["light", "normal"], ["dark", "normal"], ["light", "more"], ["dark", "more"]]) {
      await visitor.run((t, c) => { localStorage.setItem("swasthyoid.theme.v3", t); localStorage.setItem("swasthyoid.contrast", c); }, theme, contrast);
      for (const path of ["/bn", "/en", "/privacy", "/terms", "/demo", "/demo?step=check", "/demo?step=consent", "/demo?step=summary", "/patient/login", "/patient/register", "/doctor/register", "/verifier/register", "/patient/offline", "/no-such-page"]) {
        await visitor.go(path);
        await until(`${path} is drawn`, () => visitor.run((t) => !!document.querySelector("main h1") && document.documentElement.dataset.theme === t && document.title !== "SwasthyoID", theme));
        await accessible(visitor, `${path} (${theme}, contrast ${contrast})`);
      }
    }
    await visitor.run(() => { localStorage.setItem("swasthyoid.theme.v3", "light"); localStorage.removeItem("swasthyoid.contrast"); });
  });

  await step("the registration form says what is wrong, at the field", async () => {
    await visitor.go("/patient/register");
    await visitor.type("#phone", "123");
    await key(visitor, "Tab", 9);
    await visitor.see(en["login.fixPhone"]);
    assert.equal(await visitor.run(() => document.querySelector("#phone").getAttribute("aria-invalid")), "true");
    assert.deepEqual(api.filter((path) => path.includes("register")), [], "nothing was sent");
  });

  await step("the demo goes from the photo to the doctor's page, and asks the server nothing", async () => {
    const w = DEMO.en, asked = api.length;
    await visitor.go("/demo");
    await visitor.see(w.photoText);
    await visitor.press(w.next, "main");
    await visitor.see(w.unclear);
    await visitor.press(w.fix, "main");
    await visitor.see(w.fixed);
    await visitor.press(w.doctor, "main nav");
    await visitor.see(w.closed);
    await visitor.press(w.toConsent, "main");
    await visitor.press(w.allow, "main");
    await visitor.see(w.allowed);
    await visitor.press(w.summary, "main nav");
    await visitor.see(w.line2);
    await visitor.see(w.banner);
    await visitor.run(() => history.back());
    await visitor.see(w.consentText);
    assert.equal(api.length, asked);
  });

  await step("after a new release the open page brings the new files; when they stay away it says so", async () => {
    await visitor.go("/en");
    await visitor.see(en["land.hero"]);
    await alive();
    gone.add(JSON.parse(readFileSync(join(DIST, "app.html"), "utf8").match(/id="offline-files">(\[.*?\])</)[1]).find((f) => f.includes("/Login-")));
    await visitor.run(() => { window.before = true; });
    await visitor.press(en["land.create"], "main");
    await until("the page was loaded again", () => visitor.run(() => !window.before));
    await visitor.see(en["crash.title"]); // it is still gone: said in words, with a button, and not round for ever
    gone.clear();
    await visitor.press(en["crash.reload"], "main");
    await visitor.see(en["login.phoneHint"]);
  });

  await step("the copy for no internet has every file the patient's app needs", async () => {
    await visitor.go("/patient/login");
    await visitor.see(en["login.phoneHint"]);
    await visitor.run(async () => { await navigator.serviceWorker.register("/sw.js"); });
    await until("the files are kept", () => visitor.run(async () => !!await caches.match("/patient/offline", { ignoreVary: true })));
    server.close(); // no internet
    server.closeAllConnections();
    await visitor.go("/patient/offline");
    await visitor.see(en["off.title"]);
    await visitor.go("/patient/timeline"); // every page of the app leads there
    await visitor.see(en["off.title"]);
  });
  console.log("the open site is in order");
} catch (e) {
  failure = e;
  console.error(`FAIL ${e.message}`);
  await chrome?.tell();
} finally {
  await chrome?.close();
  server.closeAllConnections();
  server.close();
  rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
process.exit(failure ? 1 : 0);
