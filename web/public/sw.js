// Opens the app without internet, only for a patient who turned the offline copy on (src/offline.ts registers this file, and removes it
// when the copy is deleted). It keeps the app's own page and files; an answer of the server (/api) is never kept or looked at.
const CACHE = "swasthyoid-shell-1";
const PAGE = "/patient/offline";
const WAIT_MS = 8000;
// a server that answers "Vary: Origin" would otherwise hide a kept file from the page, whose script tags send an Origin
const kept = (request) => caches.match(request, { ignoreVary: true });

/** The page and the files it names, as they are on the server now; files of an older release are dropped. */
async function keep() {
  const page = await fetch(PAGE, { cache: "no-cache" });
  if (!page.ok) return;
  const files = [...(await page.clone().text()).matchAll(/["'](\/assets\/[^"']+\.(?:js|css))["']/g)].map((m) => m[1]);
  const cache = await caches.open(CACHE);
  await cache.addAll(files); // all or none: the page is replaced only when its files are here
  await cache.put(PAGE, page);
  for (const request of await cache.keys()) {
    const { pathname } = new URL(request.url);
    if (/\.(js|css)$/.test(pathname) && !files.includes(pathname)) await cache.delete(request);
  }
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(keep());
});
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("message", (event) => { if (event.data === "keep") event.waitUntil(keep().catch(() => {})); });

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== "GET" || origin !== self.location.origin || pathname.startsWith("/api")) return;
  if (request.mode === "navigate") {
    // without internet every page of the app leads to the copy
    event.respondWith(fetch(request, { signal: AbortSignal.timeout(WAIT_MS) }).catch(async () =>
      pathname === PAGE ? (await kept(PAGE)) ?? Response.error() : Response.redirect(PAGE)));
  } else if (pathname.startsWith("/assets/")) {
    // a file's name changes with its content, so a kept one is never out of date
    event.respondWith(kept(request).then((hit) => hit ?? fetch(request).then((answer) => {
      if (answer.ok && pathname.endsWith(".woff2")) {
        const copy = answer.clone();
        event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
      }
      return answer;
    })));
  }
});
