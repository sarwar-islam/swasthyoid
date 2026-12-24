// Shared by the three directions: the project's own icons, the solid pictograms, and the status words and colours that never change.
import { createRequire } from "node:module";
const need = createRequire(new URL("../../../web/package.json", import.meta.url));
const { createElement } = need("react");
const { renderToStaticMarkup } = need("react-dom/server");
const L = need("lucide-react");

export const ic = (name, size = 22, sw = 2) => {
  if (!L[name]) throw new Error(`no icon ${name}`);
  return renderToStaticMarkup(createElement(L[name], { size, strokeWidth: sw, "aria-hidden": "true" })).replace(/ class="[^"]*"/, "");
};

// Solid pictograms for direction C: fill = currentColor, details cut out in the tile's colour (--cut)
const P = {
  home: '<path d="M12 2.5 2 11h3v10h5.2v-6h3.6v6H19V11h3z"/>',
  list: '<circle cx="4.6" cy="5" r="2.6"/><circle cx="4.6" cy="12" r="2.6"/><circle cx="4.6" cy="19" r="2.6"/><path d="M10 3.4h12v3.2H10zM10 10.4h12v3.2H10zM10 17.4h12v3.2H10z"/>',
  camera: '<path d="M8.6 4 7 7H3a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h18a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1h-4l-1.6-3z"/><circle cx="12" cy="13" r="4.4" fill="var(--cut)"/><circle cx="12" cy="13" r="2.4"/>',
  shield: '<path d="M12 1.8 3.2 5v6.6c0 5 3.7 8.8 8.8 10.6 5.1-1.8 8.8-5.6 8.8-10.6V5z"/><path d="m7.8 11.8 3 3 5.4-5.8" fill="none" stroke="var(--cut)" stroke-width="2.4"/>',
  grid: '<path d="M3 3h7.5v7.5H3zM13.5 3H21v7.5h-7.5zM3 13.5h7.5V21H3zM13.5 13.5H21V21h-7.5z"/>',
  phone: '<path d="M6.6 2.5 9.8 3l1.4 4.6-2.2 2a13 13 0 0 0 5.4 5.4l2-2.2 4.6 1.4.5 3.2c0 2-1.6 3.8-3.6 3.6C10 20.6 3.4 14 3 6.1c-.2-2 1.6-3.6 3.6-3.6z"/>',
  doc: '<path d="M4.5 1.5h9.7l5.3 5.3v15.7h-15z"/><path d="M8 11h8M8 14.5h8M8 18h5M13.8 2v5.2H19" fill="none" stroke="var(--cut)" stroke-width="1.7"/>',
  eye: '<path d="M12 4.5C6.3 4.5 2.5 8.6 1 12c1.5 3.4 5.3 7.5 11 7.5s9.5-4.1 11-7.5c-1.5-3.4-5.3-7.5-11-7.5z"/><circle cx="12" cy="12" r="4.3" fill="var(--cut)"/><circle cx="12" cy="12" r="2.2"/>',
  bell: '<path d="M12 1.8a1.8 1.8 0 0 0-1.8 1.8v.5a6.7 6.7 0 0 0-4.9 6.5V16l-2 2.6v1h17.4v-1l-2-2.6v-5.4a6.7 6.7 0 0 0-4.9-6.5v-.5A1.8 1.8 0 0 0 12 1.8zM9.3 20.8h5.4a2.7 2.2 0 0 1-5.4 0z"/>',
  pill: '<g transform="rotate(-45 12 12)"><path d="M6 7h5.2v10H6A5 5 0 0 1 6 7zM12.8 7H18a5 5 0 0 1 0 10h-5.2z"/></g>',
  flask: '<path d="M8.5 1.8h7v2.4h-1.2v5l5.4 9.6a2.2 2.2 0 0 1-1.9 3.4H6.2a2.2 2.2 0 0 1-1.9-3.4l5.4-9.6v-5H8.5z"/><path d="M8.2 14.5h7.6" fill="none" stroke="var(--cut)" stroke-width="1.7"/>',
  heart: '<path d="M12 21.5S1.8 15.8 1.8 8.7A5.3 5.3 0 0 1 12 6.3a5.3 5.3 0 0 1 10.2 2.4c0 7.1-10.2 12.8-10.2 12.8z"/><path d="M4 12h4l1.8-3.6 3 6.4L14.6 12H20" fill="none" stroke="var(--cut)" stroke-width="1.7"/>',
  person: '<circle cx="12" cy="7" r="4.8"/><path d="M3 22c0-5.2 4-8.4 9-8.4s9 3.2 9 8.4z"/>',
  doctor: '<circle cx="12" cy="6.5" r="4.6"/><path d="M2.5 22c0-5.4 4.2-8.8 9.5-8.8s9.5 3.4 9.5 8.8z"/><path d="M8.3 14v2.8a2.3 2.3 0 0 0 4.6 0M10.6 19.1c0 2 4.7 2 4.7-.4" fill="none" stroke="var(--cut)" stroke-width="1.5"/><circle cx="15.3" cy="17.3" r="1.5" fill="var(--cut)"/>',
  people: '<circle cx="8" cy="7.5" r="4"/><circle cx="17" cy="8.8" r="3.2"/><path d="M.8 20.5c0-4.6 3.2-7.3 7.2-7.3s7.2 2.7 7.2 7.3zM16.8 20.5h6.4c0-4-2.7-6.5-6.2-6.5-.8 0-1.5.1-2.1.4 1.2 1.5 1.9 3.5 1.9 6.1z"/>',
  stop: '<path d="M7.6 1.5h8.8l6.1 6.1v8.8l-6.1 6.1H7.6l-6.1-6.1V7.6z"/><path d="M6.5 12h11" stroke="var(--cut)" stroke-width="3"/>',
  clock: '<circle cx="12" cy="12" r="10.5"/><path d="M12 5.5V12l4.3 2.8" fill="none" stroke="var(--cut)" stroke-width="2.2"/>',
  alert: '<path d="M12 1.8.8 21.8h22.4z"/><path d="M12 8.6v6.2" stroke="var(--cut)" stroke-width="2.6"/><circle cx="12" cy="18.2" r="1.5" fill="var(--cut)"/>',
  code: '<path d="M2.5 2.5h8v8h-8zM13.5 2.5h8v8h-8zM2.5 13.5h8v8h-8zM13.5 13.5h3v3h-3zM18.5 13.5h3v3h-3zM16 17h3v3h-3zM13.5 19.5h2v2h-2zM19.5 19.5h2v2h-2z"/><path d="M5.3 5.3h2.4v2.4H5.3zM16.3 5.3h2.4v2.4h-2.4zM5.3 16.3h2.4v2.4H5.3z" fill="var(--cut)"/>',
  check: '<path d="m3 12.5 6 6L21 6" fill="none" stroke="currentColor" stroke-width="3.6"/>',
  arrow: '<path d="M3 12h17M13 4.5l7.5 7.5-7.5 7.5" fill="none" stroke="currentColor" stroke-width="3"/>',
  search: '<circle cx="10.5" cy="10.5" r="7" fill="none" stroke="currentColor" stroke-width="3"/><path d="m16 16 6 6" stroke="currentColor" stroke-width="3"/>',
  funnel: '<path d="M2 3h20l-8 10v8l-4-2.2V13z"/>',
  copy: '<path d="M2 2h13v13H2z"/><path d="M8 8h14v14H8z" stroke="var(--cut)" stroke-width="1.6"/>',
  calendar: '<path d="M2.5 4.5h19v17h-19zM6 1.5h3v4H6zM15 1.5h3v4h-3z"/><path d="M2.5 9.5h19" stroke="var(--cut)" stroke-width="1.8"/>',
  chart: '<path d="M2 20.5h20v2H2zM4 12h4v7H4zM10 7h4v12h-4zM16 2.5h4V19h-4z"/>',
};
export const pic = (name, size = 24) => {
  if (!P[name]) throw new Error(`no pictogram ${name}`);
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${P[name]}</svg>`;
};

// Status words: the app's own (web/src/i18n/strings.ts). Never shortened.
export const PROV = {
  staff: ["যাচাইকারী মিলিয়েছেন", "FileCheckCorner", "check"],
  patient: ["রোগী নিজে মিলিয়েছেন", "UserCheck", "person"],
  own: ["রোগীর নিজের দেওয়া · যাচাই হয়নি", "UserRound", "person"],
  wait: ["যাচাই বাকি", "Clock", "clock"],
};
export const SID = "SID-4827190356";
export const DOC = "ডা. সিনথেটিক চিকিৎসক";
export const LEFT = "২৩:৫৯:৫৭";
export const PENDING = "[রিভিউয়ার-অনুমোদন বাকি] SYNTH-DDI-0001-এর অনুমোদিত ব্যাখ্যা এখানে বসবে।";
export const NOTDX = "সতর্কতা রোগনির্ণয় নয়, আর সতর্কতা না থাকা মানেও নিরাপদ নয়।";

export const STATUS = {
  light: "--ok:#0b6b4b;--oks:#e0f2e7;--okl:#6db894;--rp:#6a2c91;--rps:#f5edf9;--rpl:#9a5bc0;--wt:#7a4400;--wts:#ffedc7;--wtl:#c98200;--dg:#a81e17;--dgs:#fce6e2;--dgl:#dc8379;--em:#b42318;--emo:#ffffff",
  dark: "--ok:#82dab0;--oks:#15332a;--okl:#3f8b6a;--rp:#d9b8f2;--rps:#2b1e36;--rpl:#9461b8;--wt:#f6cb74;--wts:#37290e;--wtl:#b98316;--dg:#ffb1a6;--dgs:#411a16;--dgl:#b9574c;--em:#b42318;--emo:#ffffff",
};

// "sel{...}" rules, each selector prefixed with the direction's class; "&" is the artboard itself
export const scope = (cls, css) => css.replace(/\/\*[\s\S]*?\*\//g, "").split("}").map((r) => r.trim()).filter(Boolean).map((r) => {
  const [sel, body] = r.split("{");
  return `${sel.split(",").map((s) => s.trim().startsWith("&") ? s.trim().replace("&", `.${cls}`) : `.${cls} ${s.trim()}`).join(",")}{${body.trim()}}`;
}).join("\n");
