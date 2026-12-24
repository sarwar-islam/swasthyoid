// Paste in the preview page: real contrast of every text, cut or overflowing text, small targets, small type.
(async () => {
  await document.fonts.ready; await new Promise((r) => setTimeout(r, 800));
  const px = (c) => { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m[3] ?? 1 }; };
  const lum = ({ r, g, b }) => [r, g, b].map((v) => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  const out = [], low = {};
  for (const box of document.querySelectorAll(".x>div")) {
    const root = box.firstElementChild, R = root.getBoundingClientRect(), id = box.id, seen = new Set();
    const say = (t) => { if (!seen.has(t)) { seen.add(t); out.push(id + ": " + t); } };
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) {
      const t = n.textContent.trim(), e = n.parentElement; if (!t) continue;
      const s = getComputedStyle(e), range = document.createRange(); range.selectNodeContents(n);
      const b = range.getBoundingClientRect(); if (!b.width) continue;
      let p = e, bg; while (p && !bg) { const c = px(getComputedStyle(p).backgroundColor); if (c.a > .99) bg = c; if (!bg && p.matches(".door>div")) { const h = getComputedStyle(p).getPropertyValue("--beam").trim(); bg = px(`rgb(${[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))})`); } p = p.parentElement; } // the door's light is drawn, not a background
      const c = ratio(px(e.closest("svg") ? s.fill : s.color), bg); low[id] = Math.min(low[id] ?? 99, c);
      if (c < 4.5) say(`contrast ${c.toFixed(2)} "${t.slice(0, 30)}"`);
      if (b.right > R.right - 6 || b.left < R.left + 6) say(`at the edge "${t.slice(0, 30)}" ${Math.round(b.left - R.left)}..${Math.round(b.right - R.left)}`);
      if (parseFloat(s.fontSize) < (id.includes("doctor") ? 14 : 15)) say(`small ${s.fontSize} "${t.slice(0, 30)}"`);
      for (let q = e; q && q !== root; q = q.parentElement) { const Q = q.getBoundingClientRect(); if (/inline/.test(getComputedStyle(q).display) === false && (b.right > Q.right + 1.5 || b.left < Q.left - 1.5) && !q.matches("nav.bar a,nav.bar a *")) { say(`leaves ${q.tagName}.${q.className} "${t.slice(0, 26)}" by ${Math.round(Math.max(b.right - Q.right, Q.left - b.left))}`); break; } }
    }
    for (const e of root.querySelectorAll("a,button")) { const b = e.getBoundingClientRect(); if (b.height < 43.5) say(`target ${Math.round(b.width)}x${Math.round(b.height)} "${e.textContent.trim().slice(0, 24)}"`); }
    const labels = [...root.querySelectorAll("nav.bar a>span")].map((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); });
    labels.forEach((l, i) => { if (i && l.left < labels[i - 1].right + 3) say(`bottom bar words touch at ${i}`); });
  }
  const h1 = [...document.querySelectorAll("[id$=-light]")].map((e) => { const R = e.getBoundingClientRect(), t = e.querySelector("h1")?.getBoundingClientRect(); return `${e.id} h1@${t ? Math.round(t.top - R.top) : "-"}`; });
  return JSON.stringify({ fonts: [...new Set([...document.fonts].filter((f) => f.status === "loaded").map((f) => f.family.replace(/"/g, "") + " " + f.weight))], lowest: Object.fromEntries(Object.entries(low).map(([k, v]) => [k, +v.toFixed(2)])), h: Object.fromEntries([...document.querySelectorAll("[id$=-light]")].map((e) => [e.id.replace("-light", ""), e.firstElementChild.scrollHeight])), h1, out }, null, 0);
})()
