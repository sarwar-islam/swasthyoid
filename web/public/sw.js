// Two things, each only for a patient who turned it on: opens the app without internet (src/offline.ts) and shows reminders when the app is
// closed (src/push.ts). They register this file, and remove it when neither needs it. It keeps the app's own page and files; an answer of the
// server (/api) is never kept or looked at.
const CACHE = "swasthyoid-shell-1";
const PAGE = "/patient/offline";
const WAIT_MS = 8000;
// a server that answers "Vary: Origin" would otherwise hide a kept file from the page, whose script tags send an Origin
const kept = (request) => caches.match(request, { ignoreVary: true });

/** The page and the files it names, as they are on the server now; files of an older release are dropped. */
async function keep() {
  const page = await fetch(PAGE, { cache: "no-cache" });
  if (!page.ok) return;
  const files = [...new Set([...(await page.clone().text()).matchAll(/["'](\/assets\/[^"']+\.(?:js|css))["']/g)].map((m) => m[1]))]; // addAll refuses one named twice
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

// ---- reminders. The words are those of src/i18n/strings.ts (push.sw.*); push.test.tsx compares them.
const SAY = {
  bn: { dose: "ওষুধের সময় হয়েছে", open: "বিস্তারিত দেখতে অ্যাপ খুলুন।", taken: "খেয়েছি", snoozed: "১০ মিনিট পরে",
    failed: "লেখা যায়নি", failedBody: "অ্যাপ খুলে আবার চেষ্টা করুন।", test: "পরীক্ষার বিজ্ঞপ্তি", testBody: "এই ফোনে রিমাইন্ডার আসছে।",
    vaccine: "টিকার একটি তারিখ এসেছে", familyDose: "পরিবারের একজনের ওষুধের সময় হয়েছে", familyVaccine: "পরিবারের একজনের টিকার একটি তারিখ এসেছে",
    task: "আপনার রিমাইন্ডারের সময় হয়েছে", familyTask: "পরিবারের একজনের রিমাইন্ডারের সময় হয়েছে", done: "করেছি" },
  en: { dose: "It is time for your medicine", open: "Open the app to see more.", taken: "Taken", snoozed: "In 10 minutes",
    failed: "That was not saved", failedBody: "Open the app and try again.", test: "Test notification", testBody: "Reminders reach this device.",
    vaccine: "A vaccination date has come", familyDose: "It is time for a family member's medicine", familyVaccine: "A family member's vaccination date has come",
    task: "It is time for your reminder", familyTask: "It is time for a family member's reminder", done: "Done" },
};
const REMINDERS = "/patient/reminders";
const FAMILY = "/patient/family"; // d.f: for someone this person looks after (Family.tsx); whose it is stays in the app
const LOOK = { icon: "/icon-192.png", badge: "/badge-96.png" };

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data.json(); } catch { /* the browser wants a notice for every message, so an unreadable one shows the plain words */ }
  const say = SAY[d.l] ?? SAY.bn;
  if (d.k === "test") return event.waitUntil(self.registration.showNotification(say.test, { ...LOOK, body: say.testBody, tag: "test", lang: d.l, data: { url: `${REMINDERS}/phone` } }));
  if (d.k === "vaccine") return event.waitUntil(self.registration.showNotification(d.f ? say.familyVaccine : say.vaccine, { ...LOOK, body: say.open, tag: d.g, lang: d.l, data: { url: d.f ? FAMILY : "/patient/vaccinations" } }));
  // d.o: not only medicines, also something the patient wrote down to do. A name comes only when the patient chose to see it on the lock screen
  const names = (d.n ?? []).join(", ") + (d.c > (d.n ?? []).length && d.n ? " …" : "");
  event.waitUntil(self.registration.showNotification(d.o ? (d.f ? say.familyTask : say.task) : d.f ? say.familyDose : say.dose, { ...LOOK, body: names ? `${names}\n${say.open}` : say.open, tag: d.g, lang: d.l ?? "bn",
    data: { url: d.f ? FAMILY : d.r ? `${REMINDERS}?now=${d.r.join(",")}` : REMINDERS, token: d.a, l: d.l },
    // one press cannot say that several medicines were taken
    actions: !d.a ? [] : [...(d.c === 1 ? [{ action: "taken", title: d.o ? say.done : say.taken }] : []), { action: "snoozed", title: say.snoozed }] }));
});

self.addEventListener("notificationclick", (event) => {
  const { url = REMINDERS, token, l } = event.notification.data ?? {};
  event.notification.close();
  event.waitUntil(event.action && token ? answer(token, event.action, url, l) : show(url));
});
async function show(url) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  const there = windows.find((w) => w.url === new URL(url, self.location.origin).href);
  return there ? there.focus() : self.clients.openWindow(url); // a new window: what is being typed in another one stays
}
async function answer(token, action, url, l) {
  const said = await fetch("/api/v1/push/answer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, action }) }).catch(() => null);
  const say = SAY[l] ?? SAY.bn;
  if (!said?.ok) await self.registration.showNotification(say.failed, { ...LOOK, body: say.failedBody, tag: "failed", lang: l, data: { url } });
}

// the browser made this device a new address; without the old one here the app puts it right when it opens (src/push.ts keepPush)
self.addEventListener("pushsubscriptionchange", (event) => {
  const old = event.oldSubscription;
  const key = old?.options?.applicationServerKey;
  if (!key) return;
  event.waitUntil((async () => {
    const fresh = event.newSubscription ?? await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    await fetch("/api/v1/push/renew", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ old, new: fresh }) });
  })());
});
