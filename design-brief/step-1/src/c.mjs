// গ · আকাশ ও পাতা: a direction board. Solid blue signs with white pictograms, square corners, one arrow per action. "পাতা" is the page, not the leaf:
// green stays free for "checked".
import { DOC, LEFT, NOTDX, PENDING, PROV, SID, pic } from "./lib.mjs";

export const name = "আকাশ ও পাতা";
export const fonts = "family=Anek+Bangla:wght@400;500;600;700;800";
export const vars = {
  light: "--bg:#ffffff;--sf:#eaf3f9;--ink:#0c2130;--mu:#455868;--ln:#c4d5e1;--br:#075a94;--on:#ffffff;--onm:#dcebf6;--bt:#075a94;--sky:#cde4f3;--skyt:#0c2130;--deep:#0b2f4a;--wtb:#f0b429;--wti:#2a1a00;--rpb:#6a2c91;--okb:#0b6b4b;--dgb:#a81e17;--nb:#455868",
  dark: "--bg:#0b1720;--sf:#13242f;--ink:#e6f0f6;--mu:#a5b9c7;--ln:#2c4454;--br:#0f5f99;--on:#ffffff;--onm:#dcebf6;--bt:#94cdf4;--sky:#16384f;--skyt:#e6f0f6;--deep:#071017;--wtb:#e0a526;--wti:#2a1a00;--rpb:#7f45a6;--okb:#1b7a58;--dgb:#b5332b;--nb:#4b6071",
};

export const css = `
&{background:var(--bg);color:var(--ink);font:500 18px/1.65 "Anek Bangla","Hind Siliguri",sans-serif;position:relative;overflow:hidden;box-sizing:border-box}
*{box-sizing:border-box;min-width:0}
h1,h2,h3{font-weight:800;line-height:1.35;margin:0;text-wrap:balance}
p,ul,ol,dl,dd,dt{margin:0;padding:0;list-style:none}
a{color:inherit;text-decoration:none}
button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer;text-align:inherit}
svg{flex:none;display:block}
small{font-size:16px;line-height:1.55;color:var(--mu)}
.nw{white-space:nowrap}
.top{display:flex;align-items:stretch;justify-content:space-between;height:52px;padding-left:16px;background:var(--br);color:var(--on)}
.brand{display:flex;align-items:center;font-size:20px;font-weight:800}
.sos{display:flex;align-items:center;gap:8px;padding:0 14px;background:var(--em);color:var(--emo);font-weight:800;font-size:17px;white-space:nowrap}
.me{padding:14px 16px 18px;background:var(--br);color:var(--on)}
.me h1{font-size:32px;line-height:1.3}
.me div{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-top:6px}
.me small{display:block;color:var(--onm)}
.me b{font-size:21px;line-height:1.3;font-weight:700}
.cp{--cut:var(--on);display:flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;background:var(--on);color:#075a94;font-weight:700;font-size:17px}
.sg{display:grid;gap:4px;padding:4px 0}
.s{--cut:var(--br);display:grid;grid-template-columns:88px minmax(0,1fr) 44px;align-items:center;width:100%;min-height:84px;background:var(--sky);color:var(--skyt)}
.s>i{display:grid;place-items:center;align-self:stretch;background:var(--br);color:var(--on)}
.s>span{display:block;padding:10px 4px 10px 16px;line-height:1.5}
.s b{display:block;font-size:22px;line-height:1.35;font-weight:800}
.s em{display:block;font-style:normal;font-size:17px}
.s.w{--cut:var(--wtb);grid-template-columns:116px minmax(0,1fr) 44px;min-height:156px;background:var(--wts);color:var(--ink)}
.s.w>i{background:var(--wtb);color:var(--wti)}
.s.w b{font-size:29px;line-height:1.3}
.s.add{--cut:var(--br);background:var(--br);color:var(--on);min-height:92px;grid-template-columns:88px minmax(0,1fr) 44px}
.s.add b{font-size:26px}
.s.add em{color:var(--onm)}
.sec{font-size:22px;padding:22px 16px 6px}
.rw{display:grid;grid-template-columns:52px minmax(0,1fr);gap:14px;padding:12px 16px;border-top:2px solid var(--ln)}
.ti{--cut:var(--sky);display:grid;place-items:center;width:52px;height:52px;background:var(--sky);color:var(--bt)}
.rw h3{font-size:20px;line-height:1.4}
.bd{display:inline-flex;align-items:center;gap:8px;font-size:16px;line-height:1.4;font-weight:700}
.bd i{display:grid;place-items:center;width:24px;height:24px;color:#ffffff;flex:none;background:var(--c)}
.staff{color:var(--ok);--c:var(--okb)}
.patient{color:var(--ink);--c:var(--nb)}
.own{color:var(--rp);--c:var(--rpb)}
.wait{color:var(--wt);--c:var(--wtb)}
.wait i{color:var(--wti)}
.three{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;margin-top:4px}
.three a{--cut:var(--sky);display:grid;justify-items:center;align-content:center;gap:8px;min-height:112px;background:var(--sky);color:var(--skyt);font-weight:700;font-size:17px;text-align:center;line-height:1.4}
.three svg{color:var(--bt)}
nav.bar{--cut:var(--bg);display:grid;grid-template-columns:.85fr 1.12fr 1.16fr .94fr .93fr;position:absolute;left:0;right:0;bottom:0;background:var(--bg);border-top:4px solid var(--br)}
nav.bar a{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:68px;font-size:15px;line-height:1.5;font-weight:600;color:var(--ink);white-space:nowrap}
nav.bar a.on{--cut:var(--br);background:var(--br);color:var(--on);font-weight:800}
.ph{padding-bottom:72px}
.hd{padding:10px 16px 14px;background:var(--br);color:var(--on)}
.hd h1{font-size:30px}
.fd{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px;margin-top:8px}
.fd label,.fd button{display:flex;align-items:center;gap:10px;min-height:48px;padding:0 14px;background:var(--bg);color:var(--ink);font-size:17px;white-space:nowrap}
.fd label{color:var(--mu)}
.fd button{font-weight:700}
.mo{display:flex;justify-content:space-between;align-items:baseline;padding:7px 16px;background:var(--deep);color:#ffffff;font-size:20px}
.mo span{font-size:16px;font-weight:600}
.lg>li{display:grid;grid-template-columns:72px minmax(0,1fr);border-top:4px solid var(--bg)}
.lg .ti{--cut:var(--br);width:auto;height:auto;align-content:start;justify-items:center;gap:6px;padding:14px 0;background:var(--br);color:var(--on)}
.lg .ti b{font-size:28px;line-height:1.1;font-weight:800}
.lg .ti span{font-size:15px;line-height:1.3}
.lg .c{padding:10px 14px 12px;background:var(--sf)}
.lg h3{font-size:21px;line-height:1.4;overflow-wrap:anywhere}
.lg .kind{color:var(--mu);font-size:17px;line-height:1.5}
.lg .w .ti{--cut:var(--wtb);background:var(--wtb);color:var(--wti)}
.lg .w .c{background:var(--wts)}
.lg .w .kind,.lg .o .kind{color:var(--ink)}
.lg .o .ti{--cut:var(--rpb);background:var(--rpb)}
.lg .o .c{background:var(--rps);border:2px dashed var(--rpl);border-left:0}
.bt{--cut:var(--br);display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;min-height:54px;margin-top:10px;padding:0 16px;background:var(--br);color:var(--on);font-weight:800;font-size:19px}
.src{--cut:var(--sf);display:flex;align-items:center;gap:8px;min-height:44px;margin-top:2px;color:var(--bt);font-weight:700;font-size:17px}
.old{display:flex;align-items:center;justify-content:space-between;min-height:56px;margin-top:4px;padding:0 16px;background:var(--sky);color:var(--skyt);font-weight:700}
.tk{margin:14px 14px 12px;background:var(--sky);color:var(--skyt)}
.tk header{--cut:var(--br);display:flex;align-items:center;gap:14px;padding:12px 14px;background:var(--br);color:var(--on)}
.tk header h2{font-size:23px}
.tk header p{font-weight:700;font-size:17px;line-height:1.4}
.tk ul{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;padding:4px 0}
.tk li{--cut:var(--bg);display:grid;justify-items:center;gap:6px;padding:12px 2px 10px;background:var(--bg);color:var(--ink);font-weight:700;font-size:17px;line-height:1.35;text-align:center}
.tk li svg{color:var(--bt)}
.tk .cl{padding:12px 14px 14px;position:relative;border-top:3px dashed var(--bg)}
.tk .cl::before,.tk .cl::after{content:"";position:absolute;top:-14px;width:24px;height:24px;border-radius:50%;background:var(--bg)}
.tk .cl::before{left:-12px}
.tk .cl::after{right:-12px}
.tk .cl b{display:block;font-size:56px;line-height:1.15;font-weight:800;font-variant-numeric:tabular-nums}
.stop{--cut:var(--dgb);display:flex;align-items:center;gap:14px;width:100%;min-height:60px;margin-top:10px;padding:0 16px;background:var(--dgb);color:#ffffff;font-weight:800;font-size:22px}
.tk small{display:block;color:var(--skyt);margin-top:8px}
/* doctor */
&.d{font-size:16px;line-height:1.6;display:grid;grid-template-columns:108px minmax(0,1fr)}
.rail{--cut:var(--br);background:var(--br);color:var(--on);display:flex;flex-direction:column}
.rail b{padding:16px 0 14px;text-align:center;font-weight:800;font-size:17px;line-height:1.3}
.rail a{display:grid;justify-items:center;align-content:center;gap:6px;min-height:92px;padding:6px;text-align:center;font-weight:600;font-size:15px;line-height:1.35}
.rail a.on{--cut:var(--bg);background:var(--bg);color:var(--bt);font-weight:800}
.rail a.end{margin-top:auto}
.ptb{--cut:var(--deep);display:flex;align-items:stretch;background:var(--deep);color:#ffffff;min-height:76px}
.ptb h1{display:flex;align-items:center;padding:0 24px;font-size:28px;white-space:nowrap}
.ptb dl{display:grid;align-content:center;padding:0 22px;border-left:2px solid rgb(255 255 255 / .22)}
.ptb dt{font-size:15px;line-height:1.4}
.ptb dd{font-weight:700;font-size:17px;line-height:1.4;white-space:nowrap}
.ptb a{--cut:var(--dgb);margin-left:auto;display:flex;align-items:center;gap:12px;padding:0 24px;background:var(--dgb);color:#ffffff;font-weight:800;font-size:19px;white-space:nowrap}
.tb{display:flex;gap:4px;padding:4px 0 0;background:var(--bg)}
.tb a{display:flex;align-items:center;min-height:46px;padding:0 18px;background:var(--sky);color:var(--skyt);font-weight:600;white-space:nowrap}
.tb a.on{background:var(--br);color:var(--on);font-weight:800}
.wk{padding:0 0 22px 4px}
.al{--cut:var(--dgb);display:grid;grid-template-columns:108px minmax(0,1fr) auto;align-items:stretch;margin:4px 0 0;background:var(--dgs)}
.al>i{display:grid;place-items:center;background:var(--dgb);color:#ffffff}
.al>div{padding:14px 20px}
.al h2{font-size:25px;color:var(--dg)}
.al .bt{align-self:center;width:auto;margin:0 20px 0 0;min-height:50px;font-size:17px;white-space:nowrap}
.gp{display:grid;grid-template-columns:108px minmax(0,1fr);margin-top:4px;background:var(--sf)}
.gp>h2{--cut:var(--br);display:grid;justify-items:center;align-content:center;gap:4px;padding:8px 4px;background:var(--br);color:var(--on);font-size:17px;line-height:1.35;text-align:center}
.gp.etc td{height:38px}
.gp.o{background:var(--rps)}
.gp.o>h2{--cut:var(--rpb);background:var(--rpb);color:#ffffff}
.gp.o table{outline:2px dashed var(--rpl);outline-offset:-3px}
table{width:100%;table-layout:fixed;border-collapse:separate;border-spacing:0;overflow:clip}
th{font-weight:600;font-size:15px;color:var(--mu);text-align:left;padding:0 10px;height:34px}
td{height:52px;padding:2px 10px;border-top:2px solid var(--bg);vertical-align:middle;white-space:nowrap}
th:first-child,td:first-child{padding-left:20px}
td b{font-size:19px;font-weight:800}
.gp.top0 td b{font-size:23px}
.hdr{margin:4px 0 0 108px;background:var(--bg)}
.no{color:var(--mu)}
.cite{display:inline-grid;place-items:center;min-width:44px;height:44px;color:var(--bt);font-weight:800;text-decoration:underline;text-underline-offset:4px}
.nd{padding:14px 20px 0 128px;color:var(--mu)}
`;

const head = (h) => `<header class="top"><a class="brand" href="${h("home")}">SwasthyoID</a><a class="sos" href="tel:999">${pic("phone", 20)}জরুরি সাহায্য · ৯৯৯</a></header>`;
const TO = { home: 1, timeline: 1, consent: 1 };
const bar = (h, on) => `<nav class="bar" aria-label="প্রধান মেনু">${[["home", "home", "হোম"], ["timeline", "list", "টাইমলাইন"], ["add", "camera", "কাগজ তুলুন"], ["consent", "shield", "সম্মতি"], ["more", "grid", "আরও"]].map(([k, i, t]) => `<a href="${TO[k] ? h(k) : "#"}"${k === on ? ' class="on"' : ""}>${pic(i, 26)}<span>${t}</span></a>`).join("")}</nav>`;
const bd = (k) => `<span class="bd ${k}"><i>${pic(PROV[k][2], 15)}</i><span>${PROV[k][0]}</span></span>`.replace("<i>", '<i style="--cut:var(--c)">');
const sign = (cls, icon, size, title, sub, href = "#", tag = "a") => `<${tag} class="s ${cls}"${tag === "a" ? ` href="${href}"` : ""}><i>${pic(icon, size)}</i><span><b>${title}</b>${sub}</span>${pic("arrow", 26)}</${tag}>`;

const home = (h) => `<div class="ph">${head(h)}<section class="me"><h1>সিনথেটিক রোগী</h1><div><p><small>আপনার Health ID</small><b>${SID}</b></p><button class="cp">${pic("copy", 20)}কপি</button></div></section>
<div class="sg">${sign("w", "doc", 72, "১টি কাগজ মিলিয়ে দেখুন", `<em>প্রেসক্রিপশন, <span class="nw">২৩ ডিসেম্বর ২০২৬</span></em><span style="display:block;margin-top:6px">${bd("wait")}</span>`)}${sign("add", "camera", 54, "নতুন কাগজ তুলুন", "", "", "button")}${sign("", "eye", 48, "১ জন ডাক্তার দেখতে পারেন", `<em>সময় বাকি <span class="nw">${LEFT}</span></em>`, h("consent"))}${sign("", "doctor", 46, "১টি অনুরোধ", "<em>আপনার উত্তরের অপেক্ষায়</em>", h("consent"))}${sign("", "bell", 44, "৩টি নতুন বিজ্ঞপ্তি", "")}</div>
<h2 class="sec">সাম্প্রতিক কাগজ</h2><a class="rw" href="${h("timeline")}"><span class="ti">${pic("pill", 32)}</span><span><h3>SYNTH-DRUG-001 500 mg</h3><small style="display:block">২৩ নভেম্বর ২০২৬</small>${bd("patient")}</span></a><a class="rw" href="${h("timeline")}"><span class="ti">${pic("flask", 32)}</span><span><h3>SYNTH-TEST-A 5.9 mg/dL</h3><small style="display:block">১ নভেম্বর ২০২৬</small>${bd("staff")}</span></a>
<h2 class="sec">প্রতিদিনের যত্ন</h2><div class="three"><a href="#">${pic("heart", 44)}মাপ লিখুন</a><a href="#">${pic("clock", 42)}রিমাইন্ডার</a><a href="#">${pic("person", 42)}অসুস্থ লাগছে?</a></div></div>${bar(h, "home")}`.replace(/<h3>/g, "<b style=\"display:block;font-size:20px;line-height:1.4;font-weight:800\">").replace(/<\/h3>/g, "</b>");

const src = `<a class="src" href="#">${pic("doc", 22)}মূল কাগজ দেখুন</a>`;
const ev = (k, icon, day, mon, kind, title, body) => `<li class="${k}"><p class="ti">${pic(icon, 30)}<b>${day}</b><span>${mon}</span></p><article class="c"><p class="kind">${kind}</p><h3>${title}</h3>${body}</article></li>`;
const timeline = (h) => `<div class="ph">${head(h)}<section class="hd"><h1>চিকিৎসার ইতিহাস</h1><div class="fd"><label>${pic("search", 20)}<span>ওষুধ বা রিপোর্ট খুঁজুন</span></label><button>${pic("funnel", 20)}বাছাই</button></div></section>
<h2 class="mo">ডিসেম্বর ২০২৬</h2><ol class="lg">${ev("w", "doc", "২৩", "ডিসেম্বর", "প্রেসক্রিপশন", "এখনো মেলানো হয়নি", `${bd("wait")}<a class="bt" href="#">মিলিয়ে দেখুন${pic("arrow", 24)}</a>`)}</ol>
<h2 class="mo" style="margin-top:4px">নভেম্বর ২০২৬</h2><ol class="lg">${ev("", "pill", "২৩", "নভেম্বর", "ওষুধ", "<span class='nw'>SYNTH-DRUG-001</span> <span class='nw'>500 mg</span>", `<p>1+0+1</p>${bd("patient")}${src}`)}${ev("o", "heart", "১০", "নভেম্বর", "রক্তচাপ, বাসায় মাপা", "130/85 mmHg", bd("own"))}${ev("", "flask", "১", "নভেম্বর", "ল্যাব রিপোর্ট", "<span class='nw'>SYNTH-TEST-A</span> <span class='nw'>5.9 mg/dL</span>", `${bd("staff")}${src}`)}</ol><a class="old" href="#">আরও পুরনো দেখুন${pic("arrow", 24)}</a></div>${bar(h, "timeline")}`;

const consent = (h) => `<div class="ph">${head(h)}<section class="hd"><h1>আপনার রেকর্ড কে দেখতে পারেন</h1></section>
<section class="tk"><header>${pic("doctor", 54)}<div><p>এখন দেখতে পারেন</p><h2>${DOC}</h2></div></header><ul><li>${pic("list", 34)}টাইমলাইন</li><li>${pic("doc", 34)}নথি</li><li>${pic("shield", 34)}নিরাপত্তা তথ্য</li></ul><div class="cl"><p>সময় বাকি</p><b>${LEFT}</b><button class="stop">${pic("stop", 34)}দেখা বন্ধ করুন</button><small>চাপলে আগে একবার জিজ্ঞেস করা হবে</small></div></section>
<div class="sg">${sign("", "code", 44, "ডাক্তারের কোড দিন", "<em>স্ক্যান করুন বা লিখুন</em>")}${sign("", "doctor", 46, "১টি অনুরোধ", "<em>আপনার উত্তরের অপেক্ষায়</em>")}${sign("", "clock", 44, "কে কখন দেখেছেন", "<em>প্রতিটি দেখা এখানে লেখা থাকে</em>")}${sign("", "people", 48, "পরিবার ও যত্নকারী", "")}</div></div>${bar(h, "consent")}`;

const cols = [30, 14, 18, 30, 8];
const tr = (cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;
const table = (rows, label) => `<table aria-label="${label}"><tbody>${rows.map((r, i) => i ? tr(r) : `<tr>${r.map((c, j) => `<td style="width:${cols[j]}%">${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
const grp = (cls, icon, title, rows) => `<section class="gp ${cls}"><h2>${pic(icon, 28)}${title}</h2>${table(rows, title)}</section>`;
const c = (n) => `<a class="cite" href="#">[${n}]</a>`;
const no = '<span class="no">নথিতে নেই</span>';
const doctor = () => `<aside class="rail"><b>SwasthyoID<br>ডাক্তার</b>${[["search", "রোগী খুঁজুন", 1], ["alert", "নিরাপত্তা সতর্কতা"], ["shield", "আমার নিবন্ধন"], ["person", "আমার অ্যাকাউন্ট"]].map(([i, t, on]) => `<a href="#"${on ? ' class="on"' : ""}>${pic(i, 30)}${t}</a>`).join("")}<a class="end" href="#">${pic("arrow", 26)}লগআউট</a></aside>
<div><header class="ptb"><h1>${SID}</h1><dl><dt>রোগী যা দেখতে দিয়েছেন</dt><dd>টাইমলাইন, নথি, নিরাপত্তা তথ্য</dd></dl><dl><dt>সম্মতির সময় বাকি</dt><dd style="font-size:22px;line-height:1.25;font-variant-numeric:tabular-nums">${LEFT}</dd></dl><a href="#">${pic("alert", 30)}১টি গুরুতর সতর্কতা</a></header>
<div class="wk"><nav class="tb" aria-label="রোগীর রেকর্ড">${["সারাংশ", "টাইমলাইন", "সময়ের সঙ্গে পরিবর্তন", "খুঁজুন", "নিরাপত্তা সতর্কতা (১)", "ভাইটাল সীমা"].map((t, i) => `<a href="#"${i ? "" : ' class="on"'}>${t}</a>`).join("")}</nav>
<section class="al"><i>${pic("alert", 58)}</i><div><h2>গুরুতর সতর্কতা আপনার দেখার অপেক্ষায়</h2><p>${PENDING} ${c("১")}${c("২")}</p></div><a class="bt" href="#">সতর্কতা খুলুন${pic("arrow", 22)}</a></section>
<div class="hdr"><table><thead><tr>${["নথিতে যা লেখা", "নিয়ম বা ফল", "তারিখ", "কে মিলিয়েছেন", "সূত্র"].map((t, i) => `<th scope="col" style="width:${cols[i]}%">${t}</th>`).join("")}</tr></thead></table></div>
${grp("top0", "alert", "অ্যালার্জি", [["<b>SYNTH-ALLERGEN-01</b>", "<br>", "২ অক্টোবর ২০২৬", bd("patient"), c("৩")]])}
${grp("", "pill", "ওষুধ", [["<b>SYNTH-DRUG-001 500 mg</b>", "1+0+1", "২৩ নভেম্বর ২০২৬", bd("patient"), c("১")], ["<b>SYNTH-DRUG-003</b>", no, "৮ নভেম্বর ২০২৬", bd("patient"), c("২")]])}
${grp("", "flask", "ল্যাব", [["<b>SYNTH-TEST-A</b>", "<b>5.9 mg/dL</b>", "১ নভেম্বর ২০২৬", bd("staff"), c("৪")]])}
${grp("o", "heart", "রোগীর নিজের দেওয়া", [["<b>রক্তচাপ, বাসায় মাপা</b>", "<b>130/85 mmHg</b>", "১০ নভেম্বর ২০২৬", bd("own"), "<br>"]])}
${grp("etc", "calendar", "অন্যান্য", [["ভিজিট", no, "<br>", "<br>", "<br>"], ["বাকি ফলো-আপ", no, "<br>", "<br>", "<br>"], ["রোগনির্ণয়", '<span class="no">মূল নথি দেখুন</span>', "<br>", "<br>", "<br>"]])}
<p class="nd">${NOTDX}</p></div></div>`;

export const screens = { home, timeline, consent, doctor };
