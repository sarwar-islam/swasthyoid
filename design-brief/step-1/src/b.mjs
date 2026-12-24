// খ · আলো ও ছায়া: a personal journal. Type leads, the margin says when and who checked, colour appears only where it carries a meaning.
// Consent is a door: open, light falls on the page; closed, the page is in shade.
import { DOC, LEFT, NOTDX, PENDING, PROV, SID, ic } from "./lib.mjs";

export const name = "আলো ও ছায়া";
export const fonts = "family=Tiro+Bangla&family=Hind+Siliguri:wght@400;500;600;700&family=Atkinson+Hyperlegible:wght@400;700";
export const vars = {
  light: "--bg:#fdfbf7;--tint:#f3ece0;--ink:#2b201c;--mu:#625249;--ln:#d5c8b7;--rule:#cbb7a4;--br:#4a332b;--on:#fdfbf7;--shade:#3a2924;--shade2:#4d3931;--beam:#fbf0d9;--beami:#2b201c;--beamm:#5d4a3f;--ons:#f6ecdf;--onsm:#d9c9ba",
  dark: "--bg:#181412;--tint:#241e1b;--ink:#f1e9df;--mu:#c0b3a7;--ln:#453a34;--rule:#5a4a41;--br:#e0d3c8;--on:#221815;--shade:#0d0a09;--shade2:#2b2320;--beam:#efe2c8;--beami:#2b201c;--beamm:#5d4a3f;--ons:#f1e9df;--onsm:#c0b3a7",
};

export const css = `
&{background:var(--bg);color:var(--ink);font:400 18px/1.7 "Atkinson Hyperlegible","Hind Siliguri",sans-serif;position:relative;overflow:hidden;box-sizing:border-box}
*{box-sizing:border-box;min-width:0}
h1,h2,h3,.t{font-family:"Tiro Bangla","Hind Siliguri",serif;font-weight:400;line-height:1.4;margin:0;text-wrap:balance}
p,ul,ol,dl,dd,dt{margin:0;padding:0;list-style:none}
a{color:inherit;text-decoration:none}
button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-align:inherit}
svg{flex:none;display:block}
small{font-size:16px;line-height:1.6;color:var(--mu)}
.nw{white-space:nowrap}
.mg{position:absolute;left:80px;top:0;bottom:0;width:4px;border-left:1px solid var(--rule);border-right:1px solid var(--rule)}
.top{display:flex;align-items:flex-start;justify-content:space-between;height:84px;padding:0 16px 0 100px;position:relative}
.brand{display:flex;align-items:center;min-height:60px;font:400 21px/1.3 "Tiro Bangla",serif}
.sos{position:relative;display:grid;justify-items:center;align-content:start;gap:1px;width:112px;height:78px;padding-top:6px;background:var(--em);color:var(--emo);font-weight:700;font-size:16px;line-height:1.45;clip-path:polygon(0 0,100% 0,100% 100%,50% 84%,0 100%);text-align:center}
.sos b{display:flex;align-items:center;gap:6px;font-size:21px;line-height:1.3}
.r{position:relative;display:grid;grid-template-columns:80px minmax(0,1fr);padding-right:16px}
.r>*:first-child{padding-left:14px}
.r>*:last-child{padding-left:20px}
.lead h1{font-size:19px;color:var(--mu)}
.big{font:400 58px/1.1 "Tiro Bangla",serif}
.say{padding-block:14px;border-top:1px solid var(--ln)}
.say h2{font-size:26px}
.say.one{padding-block:10px 24px;border-top:0}
.say.one h2{font-size:33px;line-height:1.36}
.say.one .big{font-size:92px;line-height:1}
.lk{display:inline-flex;align-items:center;gap:8px;min-height:44px;font-weight:600;text-decoration:underline;text-decoration-thickness:1.5px;text-underline-offset:5px}
.go{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;min-height:56px;margin-top:14px;padding:0 18px;border-radius:3px;background:var(--br);color:var(--on);font-weight:700;font-size:19px}
.add{position:relative;display:grid;grid-template-columns:80px minmax(0,1fr) auto;align-items:center;width:100%;min-height:92px;padding-right:20px;background:var(--shade);color:var(--ons)}
.add i{display:grid;place-items:center}
.add b{padding-left:20px;font:400 27px/1.35 "Tiro Bangla",serif}
.add span{display:block;font:400 17px/1.5 "Hind Siliguri",sans-serif;color:var(--onsm)}
.cap{padding:26px 16px 6px 100px;position:relative;font-size:19px;color:var(--mu)}
.dt{font:400 30px/1.15 "Tiro Bangla",serif;padding-top:14px}
.dt span{display:block;font-size:17px;line-height:1.5;color:var(--mu)}
.en{padding-block:12px;border-top:1px solid var(--ln)}
.en h3{font-size:20px;line-height:1.5}
.bd{display:inline-flex;align-items:flex-start;gap:7px;font-size:16px;line-height:1.5;font-weight:600}
.bd svg{margin-top:2px}
.staff{color:var(--ok)}
.patient{color:var(--ink)}
.own{color:var(--rp)}
.wait{color:var(--wt)}
.idl{display:flex;align-items:center;justify-content:space-between;gap:8px}
.idl b{display:block;font-size:20px;line-height:1.4}
.idx a{display:flex;align-items:baseline;gap:8px;min-height:46px;padding-top:8px;font-weight:500}
.idx a::before{content:"";order:1;flex:1;border-bottom:2px dotted var(--rule)}
.idx a svg{order:2;align-self:center}
.idx a span{order:0}
nav.bar{display:grid;grid-template-columns:.85fr 1.12fr 1.16fr .94fr .93fr;position:absolute;left:0;right:0;bottom:0;background:var(--bg);border-top:1px solid var(--ink)}
nav.bar a{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;min-height:68px;font-size:15px;line-height:1.5;color:var(--mu);white-space:nowrap}
nav.bar a.on{color:var(--ink);font-weight:700;box-shadow:inset 0 5px 0 var(--br)}
.ph{padding-bottom:70px}
.h{padding-bottom:12px}
.h h1{font-size:32px}
.sr{display:flex;align-items:center;gap:18px;padding-bottom:10px}
.sr a{display:flex;align-items:center;gap:8px;min-height:44px;font-weight:600}
.mo{position:relative;padding:4px 16px 4px 100px;background:var(--tint);font-size:20px;border-top:1px solid var(--ln)}
.jl>.r{border-top:1px solid var(--ln)}
.jl>.r:first-child{border-top:0}
.jl .c{padding-block:14px 16px}
.jl h3{font-size:24px;line-height:1.4;overflow-wrap:anywhere}
.jl .kind{color:var(--mu);font-size:17px;line-height:1.5}
.jl .wt .kind,.jl .ow .kind{color:var(--ink)}
.jl .big{font-size:46px;padding-top:16px}
.jl .big span{display:block;font-size:17px;line-height:1.5;color:var(--mu)}
.jl .wt{background:var(--wts)}
.jl .wt .big span{color:var(--ink)}
.jl .ow{background:var(--rps);outline:2px dashed var(--rpl);outline-offset:-4px}
.jl .ow .big span{color:var(--ink)}
.door{position:relative;background:var(--shade);color:var(--beami);height:568px}
.door>svg{position:absolute;left:0;top:0}
.door>div{position:absolute;left:34px;right:34px;top:222px}
.door h2{font-size:29px;text-align:center}
.door p{text-align:center;color:var(--beamm)}
.door .cl{display:block;font:400 54px/1.25 "Tiro Bangla",serif;text-align:center;font-variant-numeric:tabular-nums}
.door .wh{color:var(--beami);font-weight:600;margin:8px 0 4px}
.stop{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;min-height:56px;margin-top:14px;border-radius:3px;background:#a81e17;color:#ffffff;font-weight:700;font-size:19px}
.door small{display:block;text-align:center;color:var(--beamm);margin-top:6px}
/* doctor */
&.d{font-size:16px;line-height:1.65}
.mast{display:flex;align-items:center;gap:26px;height:58px;padding:0 40px;background:var(--shade);color:var(--ons)}
.mast .brand{font-size:23px;min-height:0;margin-right:8px;white-space:nowrap}
.mast a{display:flex;align-items:center;height:58px;color:var(--onsm);white-space:nowrap}
.mast a.on{color:var(--ons);font-weight:700;box-shadow:inset 0 -4px 0 var(--ons)}
.mast a.end{margin-left:auto}
.id1{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:end;gap:44px;padding:18px 40px 12px}
.id1 h1{font-size:44px;line-height:1.2;white-space:nowrap}
.id1 dt{font-size:15px;color:var(--mu)}
.id1 dd{font-weight:600;font-size:17px;white-space:nowrap}
.tb{display:flex;gap:28px;margin:0 40px;border-top:1px solid var(--ink);border-bottom:1px solid var(--ln)}
.tb a{display:flex;align-items:center;min-height:46px;color:var(--mu);white-space:nowrap}
.tb a.on{color:var(--ink);font-weight:700;box-shadow:inset 0 4px 0 var(--br)}
.tb a.bad{color:var(--dg);font-weight:700;gap:7px}
.art{display:grid;grid-template-columns:96px minmax(0,1fr) auto;gap:0 24px;align-items:center;margin:20px 40px 0;padding:18px 26px 18px 0;background:var(--dgs);border-top:4px solid var(--dg)}
.art .big{font-size:86px;text-align:right;color:var(--dg);line-height:1}
.art h2{font-size:29px;color:var(--dg)}
.art .go{margin:0;width:auto;min-height:50px;font-size:17px;white-space:nowrap}
.cols{display:grid;grid-template-columns:minmax(0,1.32fr) minmax(0,1.32fr) minmax(0,1fr);margin:20px 40px 0}
.cols>section{padding:0 26px;border-left:1px solid var(--rule)}
.cols>section:first-child{padding-left:0;border:0}
.cols>section:last-child{padding-right:0}
.cols h2{font-size:23px;padding-bottom:6px;border-bottom:1px solid var(--ink)}
.cols h2~h2{margin-top:20px}
.it{display:grid;grid-template-columns:74px minmax(0,1fr);gap:16px;padding:12px 0;border-bottom:1px solid var(--ln)}
.it .dt{font-size:30px;padding:0}
.it .dt span{font-size:14px;line-height:1.45}
.it h3{font-size:21px;line-height:1.35}
.ag>h2:first-child+.it h3{font-size:25px}
.it h3 b{font-weight:400;white-space:nowrap}
.it.x{grid-template-columns:minmax(0,1fr)}
sup{font:700 14px/1 "Hind Siliguri",sans-serif;margin-left:4px}
.said{margin-top:12px;padding:12px 14px;border:2px dashed var(--rpl);background:var(--rps)}
.said h3{font-size:27px}
.fn{margin:22px 40px 0;padding-top:4px;border-top:1px solid var(--ink);display:grid;grid-template-columns:96px minmax(0,1fr) minmax(0,1fr);gap:0 24px}
.fn p{display:flex;align-items:center;gap:8px}
.fn a{display:flex;align-items:center;min-height:44px;text-decoration:underline;text-underline-offset:4px}
.fn h2{font-size:20px;grid-row:1/3;padding-top:8px}
.none div{display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid var(--ln)}
.none dd{color:var(--mu)}
.nd{margin:8px 40px 0;padding-bottom:22px;color:var(--mu)}
`;

const head = (h) => `<header class="top"><a class="brand" href="${h("home")}">SwasthyoID</a><a class="sos" href="tel:999"><span>জরুরি সাহায্য</span><b>${ic("Phone", 18, 2.6)}৯৯৯</b></a></header>`;
const TO = { home: 1, timeline: 1, consent: 1 };
const bar = (h, on) => `<nav class="bar" aria-label="প্রধান মেনু">${[["home", "House", "হোম"], ["timeline", "Activity", "টাইমলাইন"], ["add", "Camera", "কাগজ তুলুন"], ["consent", "ShieldCheck", "সম্মতি"], ["more", "LayoutGrid", "আরও"]].map(([k, i, t]) => `<a href="${TO[k] ? h(k) : "#"}"${k === on ? ' class="on"' : ""}>${ic(i, 23, 1.6)}<span>${t}</span></a>`).join("")}</nav>`;
const bd = (k, size = 18) => `<span class="bd ${k}">${ic(PROV[k][1], size, 2)}<span>${PROV[k][0]}</span></span>`;
const arrow = ic("ArrowRight", 21, 1.8);
const W = '<i class="mg"></i>';

const home = (h) => `<div class="ph">${W}${head(h)}<div class="r lead"><span></span><h1>সিনথেটিক রোগী, আজ আপনার জন্য</h1></div>
<section class="r say one"><span class="big">১</span><div><h2>কাগজ মিলিয়ে দেখা বাকি</h2><p>প্রেসক্রিপশন, <span class="nw">২৩ ডিসেম্বর ২০২৬</span></p>${bd("wait")}<a class="go" href="#">মিলিয়ে দেখুন${arrow}</a></div></section>
<section class="r say"><span class="big">১</span><div><h2>ডাক্তার আপনার রেকর্ড দেখতে পারেন</h2><p>${DOC}<br>সময় বাকি <span class="nw">${LEFT}</span></p><a class="lk" href="${h("consent")}">দেখুন বা বন্ধ করুন</a></div></section>
<section class="r say"><span class="big">১</span><div><h2>অনুরোধ উত্তরের অপেক্ষায়</h2><a class="lk" href="${h("consent")}">অনুরোধ খুলুন</a></div></section>
<section class="r say"><span class="big">৩</span><div><h2>নতুন বিজ্ঞপ্তি</h2><a class="lk" href="#">পড়ুন</a></div></section>
<button class="add"><i>${ic("Camera", 36, 1.6)}</i><b>নতুন কাগজ তুলুন<span>ফোনে ছবি তুললেই হবে</span></b>${arrow}</button>
<h2 class="cap">সাম্প্রতিক কাগজ</h2>
<a class="r" href="${h("timeline")}"><p class="dt">২৩<span>নভেম্বর</span></p><div class="en"><h3><span class="nw">SYNTH-DRUG-001</span> <span class="nw">500 mg</span></h3>${bd("patient")}</div></a><a class="r" href="${h("timeline")}"><p class="dt">১<span>নভেম্বর</span></p><div class="en"><h3><span class="nw">SYNTH-TEST-A</span> <span class="nw">5.9 mg/dL</span></h3>${bd("staff")}</div></a>
<h2 class="cap">প্রতিদিনের যত্ন</h2><div class="r"><span></span><nav class="idx" aria-label="প্রতিদিনের যত্ন"><a href="#"><span>মাপ লিখুন</span>${ic("HeartPulse", 24, 1.7)}</a><a href="#"><span>রিমাইন্ডার</span>${ic("AlarmClock", 24, 1.7)}</a><a href="#"><span>অসুস্থ লাগছে?</span>${ic("MessageCircleQuestionMark", 24, 1.7)}</a></nav></div>
<div class="r" style="margin-top:22px"><span></span><div class="en idl"><p><small>আপনার Health ID</small><b>${SID}</b></p><button class="lk">${ic("Copy", 20, 1.8)}কপি</button></div></div></div>${bar(h, "home")}`;

const src = `<a class="lk" href="#">${ic("FileText", 20, 1.8)}মূল কাগজ দেখুন</a>`;
const ev = (k, day, mon, kind, title, body) => `<li class="r ${k}"><p class="big">${day}<span>${mon}</span></p><article class="c"><p class="kind">${kind}</p><h3>${title}</h3>${body}</article></li>`;
const timeline = (h) => `<div class="ph">${W}${head(h)}<div class="r h"><span></span><div><h1>চিকিৎসার ইতিহাস</h1></div></div><div class="r"><span></span><div class="sr"><a href="#">${ic("Search", 22, 1.8)}খুঁজুন</a><a href="#">${ic("SlidersHorizontal", 22, 1.8)}বাছাই</a></div></div>
<h2 class="mo">ডিসেম্বর ২০২৬</h2><ol class="jl">${ev("wt", "২৩", "ডিসেম্বর", "প্রেসক্রিপশন", "এখনো মেলানো হয়নি", `${bd("wait")}<a class="go" href="#">মিলিয়ে দেখুন${arrow}</a>`)}</ol>
<h2 class="mo">নভেম্বর ২০২৬</h2><ol class="jl">${ev("", "২৩", "নভেম্বর", "ওষুধ", "<span class='nw'>SYNTH-DRUG-001</span> <span class='nw'>500 mg</span>", `<p>1+0+1</p>${bd("patient")}<br>${src}`)}${ev("ow", "১০", "নভেম্বর", "রক্তচাপ, বাসায় মাপা", "130/85 mmHg", bd("own"))}${ev("", "১", "নভেম্বর", "ল্যাব রিপোর্ট", "<span class='nw'>SYNTH-TEST-A</span> <span class='nw'>5.9 mg/dL</span>", `${bd("staff")}<br>${src}`)}</ol>
<div class="r" style="border-top:1px solid var(--ink)"><span></span><div><a class="lk" href="#">${ic("History", 20, 1.8)}আরও পুরনো দেখুন</a></div></div></div>${bar(h, "timeline")}`;

const door = `<svg width="375" height="568" viewBox="0 0 375 568" role="img" aria-label="খোলা দরজা দিয়ে আলো পড়ছে"><path d="M134 146h108l133 116v306H0V262z" fill="var(--beam)"/><path d="M134 18h108v128H134z" fill="var(--beam)"/><path d="M126 10h124v136h-8V18H134v128h-8z" fill="var(--shade2)"/><path d="M242 18l50 16v132l-50-20z" fill="var(--shade2)"/><path d="M250 32l33 10.500v42l-33-9zM250 88l33 8.500v48l-33-12z" fill="none" stroke="var(--onsm)" stroke-width="1.500"/><circle cx="284" cy="92" r="3.600" fill="var(--beam)"/></svg>`;
const consent = (h) => `<div class="ph">${W}${head(h)}<div class="r h"><span></span><div><h1>আপনার রেকর্ড কে দেখতে পারেন</h1></div></div>
<section class="door">${door}<div><h2>${DOC}</h2><p>দেখতে পারেন</p><p class="wh">টাইমলাইন · নথি · নিরাপত্তা তথ্য</p><b class="cl">${LEFT}</b><p>পরে নিজে থেকে বন্ধ হবে</p><button class="stop">${ic("CircleStop", 24, 2.2)}দেখা বন্ধ করুন</button><small>চাপলে আগে একবার জিজ্ঞেস করা হবে</small></div></section>
<section class="r say" style="border:0;background:var(--bg)"><span class="big">১</span><div><h2>অনুরোধ উত্তরের অপেক্ষায়</h2><a class="lk" href="#">অনুরোধ খুলুন</a></div></section>
<h2 class="cap" style="padding-top:8px">এই পাতায় আরও</h2><div class="r" style="padding-bottom:18px"><span></span><nav class="idx" aria-label="সম্মতির অংশ"><a href="#"><span>ডাক্তারের কোড দিন</span>${ic("QrCode", 24, 1.7)}</a><a href="#"><span>কে কখন দেখেছেন</span>${ic("History", 24, 1.7)}</a><a href="#"><span>পরিবার ও যত্নকারী</span>${ic("UsersRound", 24, 1.7)}</a><a href="#"><span>আগের সম্মতি</span>${ic("ClipboardList", 24, 1.7)}</a><a href="#"><span>AI দিয়ে কাগজ পড়া</span>${ic("Settings2", 24, 1.7)}</a></nav></div></div>${bar(h, "consent")}`;

const it = (day, mon, title, n, k, extra = "") => `<div class="it"><p class="dt">${day}<span>${mon}</span></p><div><h3>${title}<sup>[${n}]</sup></h3>${extra}${bd(k, 17)}</div></div>`;
const doctor = () => `<header class="mast"><span class="brand">SwasthyoID</span><a class="on" href="#">রোগী খুঁজুন</a><a href="#">নিরাপত্তা সতর্কতা</a><a href="#">আমার নিবন্ধন</a><a href="#">আমার অ্যাকাউন্ট</a><a class="end" href="#">লগআউট</a></header>
<section class="id1"><h1>${SID}</h1><dl><dt>রোগী যা দেখতে দিয়েছেন</dt><dd>টাইমলাইন, নথি, নিরাপত্তা তথ্য</dd></dl><dl><dt>সম্মতির সময় বাকি</dt><dd class="t" style="font-size:30px;line-height:1.2;font-variant-numeric:tabular-nums">${LEFT}</dd></dl></section>
<nav class="tb" aria-label="রোগীর রেকর্ড">${["সারাংশ", "টাইমলাইন", "সময়ের সঙ্গে পরিবর্তন", "খুঁজুন", "ভাইটাল সীমা"].map((t, i) => `<a href="#"${i ? "" : ' class="on"'}>${t}</a>`).join("")}<a class="bad" href="#">${ic("TriangleAlert", 19, 2.2)}নিরাপত্তা সতর্কতা: ১টি গুরুতর</a></nav>
<section class="art"><span class="big">১</span><div><h2>গুরুতর সতর্কতা আপনার দেখার অপেক্ষায়</h2><p>${PENDING} সূত্র [১] [২]</p></div><a class="go" href="#">সতর্কতা খুলুন${arrow}</a></section>
<div class="cols"><section class="ag"><h2>অ্যালার্জি</h2>${it("২", "অক্টোবর ২০২৬", "<b>SYNTH-ALLERGEN-01</b>", "৩", "patient")}<h2>ল্যাব ফল</h2>${it("১", "নভেম্বর ২০২৬", "<b>SYNTH-TEST-A</b> <b>5.9 mg/dL</b>", "৪", "staff")}</section>
<section><h2>নথিভুক্ত ওষুধ</h2>${it("২৩", "নভেম্বর ২০২৬", "<b>SYNTH-DRUG-001 500 mg</b>", "১", "patient", "<p>1+0+1</p>")}${it("৮", "নভেম্বর ২০২৬", "<b>SYNTH-DRUG-003</b>", "২", "patient")}</section>
<section><h2>রোগীর নিজের দেওয়া</h2><div class="said"><p>রক্তচাপ, বাসায় মাপা</p><h3>130/85 mmHg</h3><p class="nw">১০ নভেম্বর ২০২৬</p>${bd("own", 17)}</div><dl class="none"><div><dt>ভিজিট</dt><dd>নথিতে নেই</dd></div><div><dt>বাকি ফলো-আপ</dt><dd>নথিতে নেই</dd></div><div><dt>রোগনির্ণয়</dt><dd>মূল নথি দেখুন</dd></div></dl></section></div>
<section class="fn"><h2>সূত্র</h2><p>[১] <a href="#">প্রেসক্রিপশন, ২৩ নভেম্বর ২০২৬</a></p><p>[৩] <a href="#">নথি, ২ অক্টোবর ২০২৬</a></p><p>[২] <a href="#">প্রেসক্রিপশন, ৮ নভেম্বর ২০২৬</a></p><p>[৪] <a href="#">ল্যাব রিপোর্ট, ১ নভেম্বর ২০২৬</a></p></section>
<p class="nd">${NOTDX}</p>`;

export const screens = { home, timeline, consent, doctor };
