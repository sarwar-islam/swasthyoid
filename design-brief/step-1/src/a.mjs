// ক · নদী ও মাটি: warm paper, hand-drawn river, the timeline is a river and an unchecked paper is a boat still sailing on it
import { DOC, LEFT, NOTDX, PENDING, PROV, SID, ic } from "./lib.mjs";

export const name = "নদী ও মাটি";
export const fonts = "family=Baloo+Da+2:wght@600;700&family=Hind+Siliguri:wght@400;500;600;700&family=Atkinson+Hyperlegible:wght@400;700";
export const vars = {
  light: "--bg:#faf9f6;--sf:#ffffff;--sand:#f1eadb;--ink:#1b2a3d;--mu:#525c6b;--ln:#d9d2c3;--br:#1d3557;--on:#ffffff;--bt:#1d3557;--bs:#e1e9f1;--sky:#e4ebf0;--r1:#2f5c8a;--r2:#7fa5c8;--bank:#e6d9bd;--far:#b4c0ca;--fold:#e2d8c3;--boat:#ffffff;--boat2:#dfe5ea;--line:#1b2a3d;--pole:#1b2a3d;--deck:#e2d8c3;--side:#1d3557;--sidet:#ffffff;--sidem:#c3d1e0;--sidea:#335075",
  dark: "--bg:#12151a;--sf:#1c2129;--sand:#262a31;--ink:#ece9e2;--mu:#b1b8c2;--ln:#3a414c;--br:#a9c4e6;--on:#0f1b2b;--bt:#a9c4e6;--bs:#223247;--sky:#182130;--r1:#2a4d78;--r2:#5b83b3;--bank:#33322f;--far:#2b3646;--fold:#414955;--boat:#f1ece0;--boat2:#c9c6bd;--line:#0f1b2b;--pole:#c4b48d;--deck:#4a4335;--side:#1a2230;--sidet:#ece9e2;--sidem:#b1b8c2;--sidea:#2c3a50",
};

export const css = `
&{background:var(--bg);color:var(--ink);font:400 18px/1.7 "Atkinson Hyperlegible","Hind Siliguri",sans-serif;position:relative;overflow:hidden;box-sizing:border-box}
*{box-sizing:border-box;min-width:0}
h1,h2,h3{font-family:"Baloo Da 2","Hind Siliguri",sans-serif;font-weight:700;line-height:1.35;margin:0;text-wrap:balance}
p,ul,ol,dl,dd{margin:0;padding:0;list-style:none}
a{color:inherit;text-decoration:none}
button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-align:inherit}
svg{flex:none;display:block}
small{font-size:16px;line-height:1.6;color:var(--mu)}
b{font-weight:700}
.nw{white-space:nowrap}
.top{display:flex;align-items:center;justify-content:space-between;height:60px;padding:0 16px;position:relative}
.brand{display:flex;align-items:center;gap:6px;min-height:44px;font:700 18px/1 "Atkinson Hyperlegible",sans-serif;color:var(--bt)}
.sos{display:flex;align-items:center;gap:6px;min-height:44px;padding:0 13px;border-radius:22px;background:var(--em);color:var(--emo);font-weight:700;font-size:16px;line-height:1.4;white-space:nowrap}
.scene{position:relative;background:var(--sky);height:404px}
.scene>svg{position:absolute;left:0;bottom:0}
.hi{position:relative;padding:4px 16px 0}
.hi h1{font-size:30px}
.id{display:flex;align-items:center;justify-content:space-between;gap:8px}
.id b{display:block;font-size:20px;line-height:1.3}
.id small{color:var(--ink)}
.cp{display:flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;border-radius:12px;background:var(--sf);color:var(--bt);font-weight:600;font-size:17px}
main{display:block;padding:0 16px 24px;position:relative}
.sheet{position:relative;background:var(--sf);border:1.5px solid var(--ln);border-radius:16px 0 16px 16px;padding:16px}
.sheet::after{content:"";position:absolute;top:-1.5px;right:-1.5px;width:0;height:0;border-style:solid;border-width:0 26px 26px 0;border-color:transparent var(--cutbg,var(--bg)) var(--fold) transparent}
.bd{display:inline-flex;align-items:flex-start;gap:7px;font-size:16px;line-height:1.5;font-weight:600}
.bd svg{margin-top:2px}
.staff{color:var(--ok)}
.patient{color:var(--ink)}
.own{color:var(--rp)}
.wait{color:var(--wt)}
.pill{padding:3px 12px;border-radius:16px}
.pill.wait{background:var(--wts)}
.focus{margin-top:-46px;padding:18px 16px 16px}
.focus .row{display:flex;gap:16px;align-items:center;margin-bottom:14px}
.focus h2{font-size:24px;margin-top:8px;padding-right:12px}
.go{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:54px;border-radius:14px;background:var(--br);color:var(--on);font-weight:700;font-size:19px}
.add{display:flex;align-items:center;gap:16px;width:100%;margin-top:16px;padding:16px;border-radius:20px;background:var(--sand)}
.add span{flex:1;display:block}
.add b{display:block;font:700 22px/1.35 "Baloo Da 2","Hind Siliguri",sans-serif}
.add small{display:block;color:var(--ink)}
.sec{font-size:22px;margin:28px 0 6px}
.li{display:flex;align-items:center;gap:14px;min-height:64px;padding:11px 0;border-bottom:1.5px solid var(--ln)}
.li:last-child{border-bottom:0}
.li>span{flex:1;display:block;line-height:1.5}
.li>span>b{display:block}
.li>span>small{display:block}
.li>svg:last-child{color:var(--mu)}
.disc{display:grid;place-items:center;width:46px;height:46px;border-radius:50%;background:var(--bs);color:var(--bt);flex:none}
.num{min-width:34px;height:34px;padding:0 10px;border-radius:17px;background:var(--br);color:var(--on);font-weight:700;line-height:34px;text-align:center}
.trio{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:10px}
.trio a{display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center;font-weight:600;font-size:17px;line-height:1.45}
.trio i{display:grid;place-items:center;width:68px;height:68px;border-radius:50% 44% 52% 46%;background:var(--sand);color:var(--bt)}
nav.bar{display:grid;grid-template-columns:.85fr 1.12fr 1.16fr .94fr .93fr;align-items:end;background:var(--sf);border-top:1.5px solid var(--ln);padding:8px 4px 10px;position:absolute;left:0;right:0;bottom:0}
nav.bar a{display:flex;flex-direction:column;align-items:center;gap:3px;min-height:54px;justify-content:flex-end;font-size:15px;line-height:1.5;color:var(--mu);white-space:nowrap}
nav.bar a.on{color:var(--bt);font-weight:700}
nav.bar a.cam i{display:grid;place-items:center;width:56px;height:56px;margin-top:-34px;border-radius:50%;background:var(--br);color:var(--on);box-shadow:0 0 0 6px var(--sf)}
nav.bar a.cam{color:var(--ink);font-weight:600}
.ph{padding-bottom:86px}
.ti{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:0 16px}
.ti h1{font-size:28px}
.find{display:flex;gap:8px;padding:8px 16px 14px}
.find label{flex:1;display:flex;align-items:center;gap:10px;min-height:48px;padding:0 14px;border:1.5px solid var(--mu);border-radius:14px;background:var(--sf);color:var(--mu);font-size:17px;white-space:nowrap}
.find button{display:flex;align-items:center;gap:8px;min-height:48px;padding:0 14px;border-radius:14px;background:var(--bs);color:var(--bt);font-weight:600;font-size:17px}
.river{position:relative;padding:6px 16px 20px 0}
.river>svg.w{position:absolute;left:0;top:0;width:76px;height:calc(100% + 40px)}
.mo{position:relative;display:inline-block;margin:0 0 10px 14px;padding:3px 16px;border-radius:18px;background:var(--bank);color:var(--ink);font:700 19px/1.5 "Baloo Da 2","Hind Siliguri",sans-serif}
.ev{position:relative;padding-left:86px;margin-bottom:16px}
.ev>i{position:absolute;left:14px;top:12px;width:48px;height:48px;border-radius:50%;display:grid;place-items:center;background:var(--sf);border:3px solid var(--c)}
.ev.own>i{border-style:dashed}
.ev .sheet{color:var(--ink);padding:12px 14px 6px}
.ev.own .sheet{border:2px dashed var(--rpl);border-radius:16px;background:var(--rps)}
.ev.own .sheet::after{display:none}
.ev.wait>svg{position:absolute;left:2px;top:4px}
.ev.wait .sheet{border-color:var(--wtl);background:var(--wts);padding-bottom:14px}
.ev time{display:block;font-size:16px;color:var(--mu);line-height:1.5}
.ev.wait time,.ev.own time{color:var(--ink)}
.ev h3{font-size:20px;line-height:1.4;overflow-wrap:anywhere}
.ev p{line-height:1.6}
.ev .src{display:flex;align-items:center;gap:6px;min-height:44px;color:var(--bt);font-weight:600;font-size:17px;text-decoration:underline;text-underline-offset:4px}
.ev .go{margin-top:10px;min-height:50px;font-size:18px}
.old{position:relative;margin-left:86px;display:flex;align-items:center;justify-content:center;gap:8px;min-height:50px;width:calc(100% - 86px);border:1.5px solid var(--mu);border-radius:14px;font-weight:600;background:var(--bg)}
.tabs{display:grid;grid-template-columns:auto auto auto;gap:4px;margin:8px 16px 0;padding:4px;border-radius:16px;background:var(--sand)}
.tabs a{display:flex;align-items:center;justify-content:center;gap:6px;min-height:46px;border-radius:12px;font-size:17px;font-weight:600;white-space:nowrap;padding:0 6px}
.tabs a.on{background:var(--sf);color:var(--bt);font-weight:700}
.bridge{display:block;margin-top:14px;width:375px}
.pass{margin:-20px 16px 0;padding:18px 16px 16px}
.pass h2{font-size:25px;padding-right:18px}
.can{display:grid;gap:4px;margin:8px 0 14px}
.can li{display:flex;align-items:center;gap:10px;font-weight:600}
.can svg{color:var(--bt)}
.left{display:flex;align-items:baseline;justify-content:space-between;gap:8px;padding-top:12px;border-top:1.5px solid var(--ln)}
.left b{font:700 30px/1.3 "Baloo Da 2",sans-serif;color:var(--bt);font-variant-numeric:tabular-nums}
.stop{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:56px;margin-top:10px;border:2px solid var(--dg);border-radius:14px;color:var(--dg);font-weight:700;font-size:19px}
.hint{display:block;text-align:center;margin-top:8px}
/* doctor */
&.d{font-size:16px;line-height:1.65;display:grid;grid-template-columns:220px minmax(0,1fr)}
.side{background:var(--side);color:var(--sidet);padding:22px 14px;display:flex;flex-direction:column;gap:4px}
.side .brand{font-size:20px;color:var(--sidet);padding:0 10px;min-height:32px}
.side small{padding:0 10px 18px;color:var(--sidem)}
.side a.m{display:flex;align-items:center;gap:12px;min-height:46px;padding:0 12px;border-radius:12px;color:var(--sidem);font-weight:500}
.side a.m.on{background:var(--sidea);color:var(--sidet);font-weight:700}
.side .end{margin-top:auto}
.wk{padding:20px 28px 26px}
.who{display:flex;align-items:center;gap:26px;padding-bottom:14px}
.who h1{font:700 27px/1.3 "Atkinson Hyperlegible",sans-serif;white-space:nowrap}
.who dl{display:flex;gap:26px;flex:1}
.who dt{font-size:14px;color:var(--mu);line-height:1.5}
.who dd{font-weight:600;white-space:nowrap}
.warn{display:flex;align-items:center;gap:8px;min-height:44px;padding:0 18px;border-radius:22px;background:var(--em);color:var(--emo);font-weight:700;white-space:nowrap}
.tb{display:flex;gap:4px;border-bottom:1.5px solid var(--ln);margin-bottom:18px}
.tb a{display:flex;align-items:center;min-height:46px;padding:0 15px;font-weight:500;color:var(--mu);white-space:nowrap}
.tb a.on{color:var(--bt);font-weight:700;box-shadow:inset 0 -4px 0 var(--bt)}
.two{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:24px;align-items:start}
.al{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:4px 18px;align-items:center;padding:16px 18px;border-radius:16px;background:var(--dgs);border:1.5px solid var(--dgl)}
.al>svg{color:var(--dg)}
.al h2{font-size:22px;color:var(--dg)}
.al p{grid-column:2}
.al .op{grid-row:1/3;grid-column:3;display:flex;align-items:center;gap:8px;min-height:48px;padding:0 20px;border-radius:12px;background:var(--br);color:var(--on);font-weight:700;white-space:nowrap}
.all{display:flex;align-items:center;gap:14px;margin:18px 0 6px;padding:8px 12px 8px 16px;border-radius:16px;background:var(--sand)}
.all h2{font-size:20px;white-space:nowrap}
.all b{font-size:20px;white-space:nowrap}
.all .bd{margin-left:auto}
.wk h2.h{font-size:20px;margin:16px 0 4px}
table{width:100%;table-layout:fixed;border-collapse:separate;border-spacing:0;overflow:clip}
th{font-weight:500;font-size:14px;color:var(--mu);text-align:left;padding:4px 10px 6px 0;border-bottom:1.5px solid var(--ln)}
td{height:48px;padding:1px 10px 1px 0;border-bottom:1px solid var(--ln);white-space:nowrap;vertical-align:middle}
td b{font-size:17px}
td .bd{font-size:15px}
.cite{display:inline-grid;place-items:center;min-width:34px;height:30px;border-radius:8px;background:var(--bs);color:var(--bt);font-weight:700}
a.cite{min-width:44px;height:44px;padding:7px 4px;background-clip:content-box}
.said{padding:16px 18px;border:2px dashed var(--rpl);border-radius:16px;background:var(--rps)}
.said h2{font-size:19px;color:var(--rp)}
.said b{display:block;font-size:24px;line-height:1.4}
.none{margin-top:16px;padding:2px 0}
.none div{display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid var(--ln)}
.none dt{font-weight:600}
.none dd{color:var(--mu)}
.flow{position:relative;margin-top:20px;height:112px}
.flow>svg{position:absolute;left:0;top:0}
.flow ol{position:relative;display:grid;grid-template-columns:repeat(6,minmax(0,1fr))}
.flow li{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;font-size:15px;line-height:1.4}
.flow i{display:grid;place-items:center;width:42px;height:42px;border-radius:50%;background:var(--sf);border:3px solid var(--c)}
.flow li.own i{border-style:dashed}
.flow b{display:block;white-space:nowrap}
`;

const boat = (s = 1, x = 0, y = 0) => `<g transform="translate(${x} ${y}) scale(${s})" stroke="var(--line)" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"><path d="M0-58-31-7 0 7z" fill="var(--boat)"/><path d="M0-58 31-7 0 7z" fill="var(--boat2)"/><path d="M-70-20 0 7 70-20 40 27h-80z" fill="var(--boat)"/><path d="M0 7 70-20 40 27H8z" fill="var(--boat2)" stroke="none"/><path d="M-70-20 0 7 70-20 40 27h-80z" fill="none"/><path d="M-43 1l26 10M-40 9l30 11.500M-14-14l8-13M-17-8l11-18" fill="none" stroke="var(--r1)" stroke-width="2.200"/></g>`;
const mark = `<svg width="32" height="26" viewBox="-74 -62 148 96" aria-hidden="true">${boat()}</svg>`;
const kash = (x, y, h, lean) => `<path d="M${x} ${y}q${lean / 3} ${-h / 2} ${lean} ${-h}" fill="none" stroke="var(--fold)" stroke-width="2.600"/><path d="M${x + lean * 0.62} ${y - h * 0.64}q${lean * 0.1 - 9} ${-h * 0.3} ${lean * 0.75} ${-h * 0.56}q${10} ${h * 0.24} ${-lean * 0.75 + 5} ${h * 0.56}z" fill="var(--boat)" stroke="var(--fold)" stroke-width="1.500"/>`;
const wave = (x, y, w) => `<path d="M${x} ${y}q${w / 4}-7 ${w / 2} 0t${w / 2} 0" fill="none" stroke="var(--r2)" stroke-width="2.600" stroke-linecap="round"/>`;
const scene = `<svg width="375" height="240" viewBox="0 0 375 240" aria-hidden="true"><circle cx="262" cy="66" r="21" fill="var(--boat)"/><path d="M0 92q46-26 96-13t92-7q58-21 108-1t79 1v60H0z" fill="var(--far)"/><path d="M0 112q70-20 150-9t225-7v40H0z" fill="var(--bank)"/><path d="M0 124q94-10 188 0t187-2v118H0z" fill="var(--r1)"/>${wave(22, 150, 54)}${wave(284, 143, 60)}${wave(228, 178, 44)}${wave(40, 184, 70)}<path d="M106 172q54 12 118 0" fill="none" stroke="var(--r2)" stroke-width="3" stroke-linecap="round"/>${boat(1.12, 166, 137)}<path d="M286 240q22-44 89-50v50z" fill="var(--bank)"/>${kash(318, 214, 82, -15)}${kash(336, 208, 100, 7)}${kash(355, 206, 78, 20)}</svg>`;

const TO = { home: "home", timeline: "timeline", consent: "consent" };
const head = (h) => `<header class="top"><a class="brand" href="${h("home")}">${mark}SwasthyoID</a><a class="sos" href="tel:999">${ic("Phone", 18, 2.4)}<span>জরুরি সাহায্য · ৯৯৯</span></a></header>`;
const bar = (h, on) => `<nav class="bar" aria-label="প্রধান মেনু">${[["home", "House", "হোম"], ["timeline", "Activity", "টাইমলাইন"], ["add", "Camera", "কাগজ তুলুন"], ["consent", "ShieldCheck", "সম্মতি"], ["more", "LayoutGrid", "আরও"]]
  .map(([k, i, t]) => `<a href="${TO[k] ? h(k) : "#"}" class="${k === "add" ? "cam" : ""}${k === on ? "on" : ""}">${k === "add" ? `<i>${ic(i, 28)}</i>` : ic(i, 25)}<span>${t}</span></a>`).join("")}</nav>`;
const bd = (k, size = 19) => `<span class="bd ${k}">${ic(PROV[k][1], size, 2.2)}<span>${PROV[k][0]}</span></span>`;
const chev = ic("ChevronRight", 22, 2.4);
const thumb = `<svg width="82" height="100" viewBox="0 0 82 100" aria-hidden="true"><path d="M10 16 66 8l9 78-56 8z" fill="var(--sand)" stroke="var(--ln)" stroke-width="2"/><path d="M5 5h48l17 17v72H5z" fill="var(--boat)" stroke="var(--line)" stroke-width="2.4" stroke-linejoin="round"/><path d="M53 5v17h17" fill="var(--boat2)" stroke="var(--line)" stroke-width="2.4" stroke-linejoin="round"/><path d="M15 23h24M15 35h40M15 46h32M15 57h42M15 68h22" stroke="var(--r1)" stroke-width="3" stroke-linecap="round"/><circle cx="56" cy="78" r="13" fill="var(--wtl)"/><path d="M56 71v8l5 3" fill="none" stroke="#1b2a3d" stroke-width="2.800" stroke-linecap="round"/></svg>`;

const home = (h) => `<div class="ph"><section class="scene">${scene}${head(h)}<div class="hi"><h1>স্বাগতম, সিনথেটিক রোগী</h1><div class="id"><p><small>আপনার Health ID</small><b>${SID}</b></p><button class="cp">${ic("Copy", 19)}কপি</button></div></div></section>
<main><section class="sheet focus" style="--cutbg:var(--r1)"><div class="row">${thumb}<div><span class="bd wait pill">${ic("Clock", 19, 2.2)}<span>যাচাই বাকি</span></span><h2>একটি প্রেসক্রিপশন মিলিয়ে দেখুন</h2><small class="nw">২৩ ডিসেম্বর ২০২৬</small></div></div><a class="go" href="#">ছবির সঙ্গে মিলিয়ে দেখুন${ic("ArrowRight", 22, 2.4)}</a></section>
<button class="add"><svg width="70" height="64" viewBox="0 0 70 64" aria-hidden="true"><path d="M20 6h30l9 52H11z" fill="var(--boat)" stroke="var(--line)" stroke-width="2.400" stroke-linejoin="round" transform="rotate(-9 35 32)"/><rect x="20" y="8" width="30" height="50" rx="6" fill="var(--br)" stroke="var(--line)" stroke-width="2.400"/><rect x="25" y="14" width="20" height="30" rx="2" fill="var(--boat)"/><path d="M28.500 21h13M28.500 27h10M28.500 33h13" stroke="var(--r1)" stroke-width="2.200" stroke-linecap="round"/><circle cx="35" cy="51" r="3" fill="var(--on)"/></svg><span><b>নতুন কাগজ তুলুন</b><small>প্রেসক্রিপশন বা রিপোর্টের ছবি</small></span>${chev}</button>
<h2 class="sec">কে আপনার রেকর্ড দেখতে পারেন</h2><a class="li" href="${h("consent")}"><i class="disc">${ic("Stethoscope", 24)}</i><span><b>${DOC}</b><small>সময় বাকি <span class="nw">${LEFT}</span></small></span>${chev}</a>
<h2 class="sec">আপনার জন্য</h2><ul><li><a class="li" href="${h("consent")}"><i class="num">১</i><span><b>অনুরোধ আপনার উত্তরের অপেক্ষায়</b></span>${chev}</a></li><li><a class="li" href="#"><i class="num">৩</i><span><b>নতুন বিজ্ঞপ্তি</b></span>${chev}</a></li></ul>
<h2 class="sec">সাম্প্রতিক কাগজ</h2><ul><li><a class="li" href="${h("timeline")}"><i class="disc">${ic("Pill", 24)}</i><span><b><span class='nw'>SYNTH-DRUG-001</span> <span class='nw'>500 mg</span></b><small class="nw">২৩ নভেম্বর ২০২৬</small>${bd("patient")}</span>${chev}</a></li><li><a class="li" href="${h("timeline")}"><i class="disc">${ic("FlaskConical", 24)}</i><span><b><span class='nw'>SYNTH-TEST-A</span> <span class='nw'>5.9 mg/dL</span></b><small class="nw">১ নভেম্বর ২০২৬</small>${bd("staff")}</span>${chev}</a></li></ul>
<h2 class="sec">প্রতিদিনের যত্ন</h2><div class="trio"><a href="#"><i>${ic("HeartPulse", 32)}</i>মাপ লিখুন</a><a href="#"><i>${ic("AlarmClock", 32)}</i>রিমাইন্ডার</a><a href="#"><i>${ic("MessageCircleQuestionMark", 32)}</i>অসুস্থ লাগছে?</a></div></main></div>${bar(h, "home")}`;

const bends = (n) => { let d = "M38 0"; for (let i = 0; i < n; i++) d += `c${i % 2 ? 22 : -22} 40 ${i % 2 ? 22 : -22} 70 0 100`; return d; };
const water = `<svg class="w" viewBox="0 0 76 900" preserveAspectRatio="none" aria-hidden="true"><g fill="none" vector-effect="non-scaling-stroke"><path d="${bends(9)}" stroke="var(--bank)" stroke-width="44" vector-effect="non-scaling-stroke"/><path d="${bends(9)}" stroke="var(--r1)" stroke-width="30" vector-effect="non-scaling-stroke"/><path d="${bends(9)}" stroke="var(--r2)" stroke-width="2.500" stroke-dasharray="26 34" stroke-linecap="round" vector-effect="non-scaling-stroke"/></g></svg>`;
const ev = (k, icon, c, date, kind, title, text) => `<li class="ev ${k}" style="--c:var(${c})">${k === "wait" ? `<svg width="74" height="58" viewBox="-74 -62 148 116" aria-hidden="true">${boat()}</svg>` : `<i>${ic(icon, 23, 2.2)}</i>`}<article class="sheet"><time>${date} · ${kind}</time><h3>${title}</h3>${text}</article></li>`;
const src = `<a class="src" href="#">${ic("FileText", 20)}মূল কাগজ দেখুন</a>`;
const timeline = (h) => `<div class="ph">${head(h)}<div class="ti"><h1>চিকিৎসার ইতিহাস</h1></div><div class="find"><label>${ic("Search", 21)}<span>ওষুধ বা রিপোর্ট খুঁজুন</span></label><button>${ic("SlidersHorizontal", 21)}বাছাই</button></div>
<div class="river">${water}<h2 class="mo">ডিসেম্বর ২০২৬</h2><ol>${ev("wait", "", "--wtl", "২৩ ডিসেম্বর", "প্রেসক্রিপশন", "এখনো মেলানো হয়নি", `${bd("wait")}<a class="go" href="#">মিলিয়ে দেখুন${ic("ArrowRight", 21, 2.4)}</a>`)}</ol>
<h2 class="mo">নভেম্বর ২০২৬</h2><ol>${ev("patient", "Pill", "--ink", "২৩ নভেম্বর", "ওষুধ", "<span class='nw'>SYNTH-DRUG-001</span> <span class='nw'>500 mg</span>", `<p>1+0+1</p>${bd("patient")}${src}`)}${ev("own", "HeartPulse", "--rpl", "১০ নভেম্বর", "বাসার মাপ", "130/85 mmHg", `<p>রক্তচাপ</p><div style="padding-bottom:10px">${bd("own")}</div>`)}${ev("staff", "FlaskConical", "--ok", "১ নভেম্বর", "ল্যাব রিপোর্ট", "<span class='nw'>SYNTH-TEST-A</span> <span class='nw'>5.9 mg/dL</span>", `${bd("staff")}${src}`)}</ol><button class="old">${ic("History", 21)}আরও পুরনো দেখুন</button></div></div>${bar(h, "timeline")}`;

const bridge = `<svg class="bridge" width="375" height="186" viewBox="0 0 375 186" role="img" aria-label="আপনার আর ডাক্তারের মাঝে একটি সাঁকো"><rect width="375" height="186" fill="var(--sky)"/><path d="M0 98q90-14 188-2t187-6v96H0z" fill="var(--r1)"/>${wave(136, 142, 46)}${wave(196, 158, 52)}${wave(150, 122, 40)}<path d="M0 88q62-16 104 6 12 10-4 26-20 16-30 66H0zM375 82q-66-10-102 14-10 10 6 24 20 16 28 66h68z" fill="var(--bank)"/><g fill="none" stroke="var(--pole)" stroke-linecap="round"><path d="M84 97q104-34 206 0" stroke-width="13"/><path d="M84 97q104-34 206 0" stroke="var(--deck)" stroke-width="8"/><path d="M86 66q101-32 202 0" stroke-width="3.500"/><path d="M96 60 118 130M122 56 96 130M160 48l22 84M188 47l-26 86M228 53l24 78M256 57l-28 74M100 62v32M140 53v32M187 48v32M234 54v32M274 62v32" stroke-width="3.500"/></g><g stroke="var(--pole)" stroke-width="2.400"><circle cx="46" cy="58" r="31" fill="var(--sf)"/><circle cx="329" cy="56" r="31" fill="var(--sf)"/></g><g transform="translate(31 43)" color="var(--bt)">${ic("UserRound", 30)}</g><g transform="translate(314 41)" color="var(--bt)">${ic("Stethoscope", 30)}</g></svg>`;
const consent = (h) => `<div class="ph">${head(h)}<div class="ti"><h1>আপনার রেকর্ড কে দেখতে পারেন</h1></div><nav class="tabs" aria-label="সম্মতির অংশ"><a class="on" href="#">এখন</a><a href="#">অনুরোধ <span class="num" style="min-width:26px;height:26px;line-height:26px;padding:0 6px;font-size:16px">১</span></a><a href="#">আগের ও সেটিং</a></nav>${bridge}
<section class="sheet pass" style="--cutbg:var(--r1)"><h2>${DOC}</h2><p>আপনার অনুমতিতে এগুলো দেখতে পারেন:</p><ul class="can"><li>${ic("Activity", 22)}টাইমলাইন</li><li>${ic("FileText", 22)}নথি</li><li>${ic("ShieldCheck", 22)}নিরাপত্তা তথ্য</li></ul><p class="left"><span>সময় বাকি</span><b>${LEFT}</b></p><button class="stop">${ic("CircleStop", 24, 2.2)}দেখা বন্ধ করুন</button><small class="hint">চাপলে আগে একবার জিজ্ঞেস করা হবে</small></section>
<main style="padding-bottom:20px"><h2 class="sec">আরও যা করতে পারেন</h2><ul><li><a class="li" href="#"><i class="disc">${ic("QrCode", 24)}</i><span><b>ডাক্তারের কোড দিন</b><small>স্ক্যান করুন বা লিখুন</small></span>${chev}</a></li><li><a class="li" href="#"><i class="disc">${ic("History", 24)}</i><span><b>কে কখন দেখেছেন</b><small>প্রতিটি দেখা এখানে লেখা থাকে</small></span>${chev}</a></li><li><a class="li" href="#"><i class="disc">${ic("UsersRound", 24)}</i><span><b>পরিবার ও যত্নকারী</b><small>যাঁরা আপনার হয়ে দেখেন</small></span>${chev}</a></li></ul></main></div>${bar(h, "consent")}`;

const flow = [["patient", "TriangleAlert", "--ink", "২ অক্টোবর", "অ্যালার্জি"], ["staff", "FlaskConical", "--ok", "১ নভেম্বর", "ল্যাব"], ["patient", "Pill", "--ink", "৮ নভেম্বর", "ওষুধ"], ["own", "HeartPulse", "--rpl", "১০ নভেম্বর", "বাসার মাপ"], ["patient", "Pill", "--ink", "২৩ নভেম্বর", "ওষুধ"]];
const doctor = () => `<aside class="side"><span class="brand">${mark}SwasthyoID</span><small>ডাক্তার</small>${[["Search", "রোগী খুঁজুন", 1], ["TriangleAlert", "নিরাপত্তা সতর্কতা"], ["BadgeCheck", "আমার নিবন্ধন"], ["UserRound", "আমার অ্যাকাউন্ট"]].map(([i, t, on]) => `<a class="m${on ? " on" : ""}" href="#">${ic(i, 21)}${t}</a>`).join("")}<a class="m end" href="#">${ic("LogOut", 21)}লগআউট</a></aside>
<div class="wk"><header class="who"><h1>${SID}</h1><dl><div><dt>রোগী যা দেখতে দিয়েছেন</dt><dd>টাইমলাইন, নথি, নিরাপত্তা তথ্য</dd></div><div><dt>সম্মতির সময় বাকি</dt><dd style="font-variant-numeric:tabular-nums">${LEFT}</dd></div></dl><a class="warn" href="#">${ic("TriangleAlert", 21, 2.4)}১টি গুরুতর সতর্কতা</a></header>
<nav class="tb" aria-label="রোগীর রেকর্ড">${["সারাংশ", "টাইমলাইন", "সময়ের সঙ্গে পরিবর্তন", "খুঁজুন", "নিরাপত্তা সতর্কতা (১)", "ভাইটাল সীমা"].map((t, i) => `<a href="#"${i ? "" : ' class="on"'}>${t}</a>`).join("")}</nav>
<div class="two"><div><section class="al">${ic("TriangleAlert", 38, 2)}<h2>গুরুতর · আপনার দেখা বাকি</h2><p>${PENDING}<br>যে কাগজ থেকে: <a class="cite" href="#">[১]</a><a class="cite" href="#">[২]</a></p><a class="op" href="#">সতর্কতা খুলুন${ic("ArrowRight", 20, 2.4)}</a></section>
<section class="all"><h2>অ্যালার্জি</h2><b>SYNTH-ALLERGEN-01</b><span class="nw">২ অক্টোবর ২০২৬</span>${bd("patient", 18)}<a class="cite" href="#">[৩]</a></section>
<h2 class="h">নথিভুক্ত ওষুধ</h2><table><thead><tr><th scope="col" style="width:35%">নাম ও মাত্রা</th><th scope="col" style="width:13%">নিয়ম</th><th scope="col" style="width:19%">তারিখ</th><th scope="col" style="width:25%">কে মিলিয়েছেন</th><th scope="col" style="width:8%">সূত্র</th></tr></thead><tbody><tr><td><b><span class='nw'>SYNTH-DRUG-001</span> <span class='nw'>500 mg</span></b></td><td>1+0+1</td><td>২৩ নভেম্বর ২০২৬</td><td>${bd("patient", 17)}</td><td><a class="cite" href="#">[১]</a></td></tr><tr><td><b>SYNTH-DRUG-003</b></td><td>নথিতে নেই</td><td>৮ নভেম্বর ২০২৬</td><td>${bd("patient", 17)}</td><td><a class="cite" href="#">[২]</a></td></tr></tbody></table>
<h2 class="h">ল্যাব ফল</h2><table><thead><tr><th scope="col" style="width:35%">পরীক্ষা</th><th scope="col" style="width:13%">ফল</th><th scope="col" style="width:19%">তারিখ</th><th scope="col" style="width:25%">কে মিলিয়েছেন</th><th scope="col" style="width:8%">সূত্র</th></tr></thead><tbody><tr><td><b>SYNTH-TEST-A</b></td><td>5.9 mg/dL</td><td>১ নভেম্বর ২০২৬</td><td>${bd("staff", 17)}</td><td><a class="cite" href="#">[৪]</a></td></tr></tbody></table></div>
<aside><section class="said"><h2>রোগীর নিজের দেওয়া</h2><p>রক্তচাপ, বাসায় মাপা</p><b>130/85 mmHg</b><p class="nw">১০ নভেম্বর ২০২৬</p>${bd("own", 18)}</section><dl class="none"><div><dt>ভিজিট</dt><dd>নথিতে নেই</dd></div><div><dt>বাকি ফলো-আপ</dt><dd>নথিতে নেই</dd></div><div><dt>রোগনির্ণয়</dt><dd>মূল নথি দেখুন</dd></div></dl><p style="margin-top:14px"><small style="font-size:15px">${NOTDX}</small></p></aside></div>
<section class="flow" aria-label="সময়ের ধারা"><svg width="1004" height="60" viewBox="0 0 1004 60" aria-hidden="true"><g fill="none"><path d="M0 24q84-20 168 0t168 0 168 0 168 0 168 0 164 0" stroke="var(--bank)" stroke-width="32"/><path d="M0 24q84-20 168 0t168 0 168 0 168 0 168 0 164 0" stroke="var(--r1)" stroke-width="21"/><path d="M0 24q84-20 168 0t168 0 168 0 168 0 168 0 164 0" stroke="var(--r2)" stroke-width="2.500" stroke-dasharray="26 34" stroke-linecap="round"/></g></svg><ol style="grid-template-columns:repeat(5,minmax(0,1fr))">${flow.map(([k, i, c, d, t]) => `<li class="${k}" style="--c:var(${c});color:var(--ink)"><i>${ic(i, 20, 2.2)}</i><span><b>${d}</b>${t}</span></li>`).join("")}</ol></section></div>`;

export const screens = { home, timeline, consent, doctor };
