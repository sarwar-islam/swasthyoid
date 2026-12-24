// Builds the step 1 mock-ups: node design-brief/step-1/build.mjs [canvas folder]
//   preview.html         every screen on one page, to look at and measure here
//   <canvas folder>/...  the same screens as artboards for the Design canvas
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { STATUS, scope } from "./src/lib.mjs";
const here = new URL("./", import.meta.url);
const dirs = [];
for (const [cls, f, l] of [["A", "a", "ক"], ["B", "b", "খ"], ["C", "c", "গ"]]) if (existsSync(new URL(`src/${f}.mjs`, here))) dirs.push({ cls, letter: l, ...(await import(`./src/${f}.mjs`)) });
const heights = existsSync(new URL("heights.json", here)) ? JSON.parse(readFileSync(new URL("heights.json", here), "utf8")) : {};
const TITLE = { home: "হোম", timeline: "টাইমলাইন", consent: "সম্মতি", doctor: "ডাক্তারের সারাংশ" }, MODE = { light: "হালকা", dark: "গাঢ়" };
const file = (cls, s, m) => cls === "A" && s === "home" && m === "light" ? "Main.dc.html" : `${cls}-${s}-${m}.dc.html`;
const css = (d) => scope(d.cls, d.css) + `\n.${d.cls}.light{${STATUS.light};${d.vars.light};color-scheme:light}\n.${d.cls}.dark{${STATUS.dark};${d.vars.dark};color-scheme:dark}`;
const tidy = (s) => s.replace(/(\d*\.\d*?[1-9])0+(?=\D)/g, "$1").replace(/<br>/g, "<br/>");
const W = (s) => s === "doctor" ? 1280 : 375;
const all = dirs.flatMap((d) => Object.keys(d.screens).flatMap((s) => ["light", "dark"].map((m) => ({ d, s, m, f: file(d.cls, s, m), key: `${d.cls}-${s}` }))));
const root = ({ d, s, m, key }, h) => `<div class="${d.cls} ${m}${s === "doctor" ? " d" : ""}" style="width:${W(s)}px;${heights[key] ? `height:${heights[key]}px` : ""}">${tidy(d.screens[s](h))}</div>`;
const link = (d) => `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${d.fonts}&amp;display=swap"/>`;

writeFileSync(new URL("preview.html", here), `<!doctype html><html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>SwasthyoID ধাপ ১</title>${dirs.map(link).join("")}<style>body{margin:0;background:#8b9096;font-family:sans-serif}.x{display:flex;gap:40px;padding:24px;align-items:flex-start;width:max-content}\n${dirs.map(css).join("\n")}</style></head><body>
${dirs.map((d) => ["light", "dark"].map((m) => `<div class="x">${all.filter((a) => a.d === d && a.m === m).map((a) => `<div id="${a.key}-${m}">${root(a, (k) => `#${d.cls}-${k}-${m}`)}</div>`).join("")}</div>`).join("")).join("\n")}</body></html>`);

const out = process.argv[2];
if (out) {
  mkdirSync(`${out}/project`, { recursive: true });
  const boards = {}, notes = {};
  let y = 0;
  for (const d of dirs) {
    notes[`t${d.cls}`] = { x: 0, y, text: `${d.letter} · ${d.name}`, kind: "title1", maxW: 5490 };
    y += 240;
    let x = 0;
    for (const m of ["light", "dark"]) {
      const row = all.filter((a) => a.d === d && a.m === m);
      for (const a of row) {
        const w = W(a.s), h = heights[a.key], title = `${d.letter} · ${TITLE[a.s]} · ${MODE[m]}`;
        boards[a.f] = { x, y, w, h, title };
        x += w + 80;
        writeFileSync(`${out}/project/${a.f}`, `<!doctype html>\n<html lang="bn">\n<head>\n<meta charset="utf-8">\n<title>${title}</title>\n<script src="./support.js"></script>\n</head>\n<body>\n<x-dc>\n<helmet>\n${link(d)}\n<style>\nbody{margin:0}\n${css(d)}\n</style>\n</helmet>\n${root(a, (k) => file(d.cls, k, m))}\n</x-dc>\n<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${w},"height":${h}}}'>\nclass Component extends DCLogic {\nrenderVals() {\nreturn {};\n}\n}\n</script>\n</body>\n</html>\n`);
      }
      x += 120;
    }
    y += Math.max(...Object.keys(d.screens).map((s) => heights[`${d.cls}-${s}`])) + 240;
  }
  writeFileSync(`${out}/project/canvas.json`, JSON.stringify({ v: 3, createdOnFiles: { v: 1, at: new Date().toISOString().slice(0, 19) + "Z" }, title: "SwasthyoID নতুন design, ধাপ ১", launch: { view: "canvas" }, pages: [], boards, order: Object.keys(boards), notes, designSystems: [] }, null, 1));
}
console.log(`${all.length} screens`);
