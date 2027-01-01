// After `vite build`: one HTML file per kind of page, each with its own title and sharing tags in the served HTML.
//   index.html, bn.html, en.html   the landing page, already drawn (src/prerender.tsx)
//   privacy.html, terms.html, demo.html   open to everyone: their own tags, and the app draws them
//   app.html   the portals: kept out of search, and it names the files the copy without internet needs (public/sw.js reads them)
//   404.html   a path that is not the app's; the host adds the status
// The hosts choose the file (vercel.json, deploy/web.conf). Uses Vite's own SSR build.
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { build } from "vite";

const SITE = (process.env.VITE_SITE_URL ?? "https://swasthyoid.vercel.app").replace(/\/$/, "");
const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

await build({ logLevel: "warn", build: { ssr: "src/prerender.tsx", outDir: "dist-ssr", emptyOutDir: true, copyPublicDir: false } });
try {
  const { render, bn, en } = await import(pathToFileURL("dist-ssr/prerender.js").href);
  const html = readFileSync("dist/index.html", "utf8");
  const root = '<div id="root"></div>', head = "<title>SwasthyoID</title>";
  if (!html.includes(root) || !html.includes(head)) throw new Error("dist/index.html has no empty #root or no place for the head");
  // Before the first paint: the visitor's own colours and size of words, and no Bangla page for a visitor who chose English (the app then draws it; /bn and
  // /en stay what they say). Keep this script byte-identical: the hosts' CSP pins its hash.
  const before = `<script>try{var d=document.documentElement,t=localStorage.getItem("swasthyoid.theme.v3");if(t==="dark")d.setAttribute("data-theme","dark");else if(t==="system")d.removeAttribute("data-theme");["text","contrast"].forEach(function(k){var v=localStorage.getItem("swasthyoid."+k);if(v)d.setAttribute("data-"+k,v)});if(location.pathname==="/"&&localStorage.getItem("swasthyoid.lang")==="en")document.getElementById("root").innerHTML=""}catch(e){}</script>`;

  const assets = readdirSync("dist/assets");
  const font = (name) => {
    const file = assets.find((f) => f.startsWith(name) && f.endsWith(".woff2"));
    if (!file) throw new Error(`no font ${name}`);
    return `<link rel="preload" href="/assets/${file}" as="font" type="font/woff2" crossorigin />`;
  };
  const FONTS = { bn: [font("baloo-da-2-bengali-700"), font("hind-siliguri-bengali-400")], en: [font("atkinson-hyperlegible-latin-700"), font("atkinson-hyperlegible-latin-400")] };
  const ALTERNATES = [["bn", "/bn"], ["en", "/en"], ["x-default", "/bn"]];

  /** A page everyone may find: `path` is its one address for search and sharing. */
  function open(file, { path, lang, title, desc, body = "", alternates = false }) {
    const words = lang === "bn" ? bn : en, url = SITE + path, picture = `${SITE}/og-${lang}.png`, full = `${title} · SwasthyoID`;
    const tags = [
      `<title>${escape(full)}</title>`, `<meta name="description" content="${escape(desc)}" />`, `<link rel="canonical" href="${url}" />`,
      ...(alternates ? ALTERNATES.map(([l, p]) => `<link rel="alternate" hreflang="${l}" href="${SITE}${p}" />`) : []),
      ...[["type", "website"], ["site_name", "SwasthyoID"], ["title", full], ["description", desc], ["url", url], ["locale", lang === "bn" ? "bn_BD" : "en_GB"],
        ["image", picture], ["image:width", "1200"], ["image:height", "630"], ["image:alt", words["land.ogAlt"]]]
        .map(([name, value]) => `<meta property="og:${name}" content="${escape(value)}" />`),
      ...[["card", "summary_large_image"], ["title", full], ["description", desc], ["image", picture]]
        .map(([name, value]) => `<meta name="twitter:${name}" content="${escape(value)}" />`),
      ...(body ? FONTS[lang] : []),
    ];
    writeFileSync(`dist/${file}`, html.replace('<html lang="bn"', `<html lang="${lang}"`).replace(head, () => tags.join("\n    "))
      .replace(root, () => `<div id="root">${body}</div>${before}`));
  }
  const landing = (lang) => ({ path: `/${lang}`, lang, title: (lang === "bn" ? bn : en)["land.title"], desc: (lang === "bn" ? bn : en)["land.desc"], body: render(lang), alternates: true });
  open("index.html", landing("bn")); // `/` is the Bangla page; its address for search is /bn
  open("bn.html", landing("bn"));
  open("en.html", landing("en"));
  const others = ["privacy", "terms", "demo"];
  for (const page of others) {
    const name = page === "demo" ? "demo" : `legal.${page}`;
    open(`${page}.html`, { path: `/${page}`, lang: "bn", title: bn[name === "demo" ? "demo.title" : name], desc: bn[`${name}.desc`] });
  }

  // the files of the patient's app, for the copy without internet: its pages and everything they import
  const manifest = JSON.parse(readFileSync("dist/.vite/manifest.json", "utf8"));
  const files = new Set();
  const take = (key) => {
    const { file, imports = [] } = manifest[key];
    if (files.has(file)) return;
    files.add(file);
    imports.forEach(take);
  };
  ["src/pages/patient/all.ts", "src/i18n/all.ts"].forEach(take);
  const shell = (title, more = "") => html.replace(head, () => `<title>${title}</title>\n    <meta name="robots" content="noindex" />`)
    .replace(root, () => `${root}${before}${more}`);
  writeFileSync("dist/app.html", shell("SwasthyoID", `<script type="application/json" id="offline-files">${JSON.stringify([...files].map((f) => `/${f}`))}</script>`));
  writeFileSync("dist/404.html", shell("পাতাটি পাওয়া যায়নি · SwasthyoID"));
  rmSync("dist/.vite", { recursive: true });

  const place = (path, links = "") => `  <url><loc>${SITE}${path}</loc>${links}</url>`;
  const both = ALTERNATES.map(([l, p]) => `<xhtml:link rel="alternate" hreflang="${l}" href="${SITE}${p}"/>`).join("");
  writeFileSync("dist/sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${[place("/bn", both), place("/en", both), ...others.map((page) => place(`/${page}`))].join("\n")}
</urlset>
`);
  writeFileSync("dist/robots.txt", `${readFileSync("public/robots.txt", "utf8").trimEnd()}\nSitemap: ${SITE}/sitemap.xml\n`);
  console.log("wrote index, bn, en, privacy, terms, demo, app and 404 .html, sitemap.xml and robots.txt");
} finally {
  rmSync("dist-ssr", { recursive: true, force: true });
}
