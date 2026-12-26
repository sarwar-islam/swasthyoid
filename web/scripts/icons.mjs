// The app's pictures from their one source, public/favicon.svg: `node scripts/icons.mjs` after changing it, and commit what it writes. Chrome
// draws them (CHROME names another one), so the Bangla on the sharing picture is shaped as on the site. Not part of the build.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const CHROME = process.env.CHROME ?? ["C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find(existsSync);
const logo = readFileSync("public/favicon.svg", "utf8");
const drawing = logo.slice(logo.indexOf(">") + 1, logo.lastIndexOf("</svg>")).replace(/<rect[^>]*\/>/, "");
const svg = (size, inside, view = "0 0 24 24") => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${view}">${inside}</svg>`;
const ground = '<rect x="-12" y="-12" width="48" height="48" fill="#1d3557"/>';
const font = (name, file, weight) => `@font-face{font-family:"${name}";font-weight:${weight};src:url(${pathToFileURL(`node_modules/@fontsource/${file}`)})}`;

const temp = mkdtempSync(join(tmpdir(), "swasthyoid-icons-"));
function draw(width, height, body, style = "") {
  const [page, picture] = [join(temp, "page.html"), join(temp, "picture.png")];
  writeFileSync(page, `<!doctype html><meta charset="utf-8"><style>*{margin:0;box-sizing:border-box}svg{display:block}html{background:transparent;overflow:hidden}${style}</style>${body}`);
  const ran = spawnSync(CHROME, ["--headless", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files", "--default-background-color=00000000", "--force-device-scale-factor=1",
    "--virtual-time-budget=3000", `--user-data-dir=${join(temp, "chrome")}`, `--window-size=${width},${height}`, `--screenshot=${picture}`, pathToFileURL(page).href]);
  if (!existsSync(picture)) throw new Error(`Chrome drew nothing: ${ran.stderr}`);
  const png = readFileSync(picture);
  rmSync(picture);
  if (png.readUInt32BE(16) !== width || png.readUInt32BE(20) !== height) throw new Error(`${width}x${height} came out as ${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`);
  return png;
}
try {
  const boat = logo.replace("<svg ", '<svg width="100%" height="100%" ');
  const square = (size) => draw(size, size, `<div style="width:${size}px;height:${size}px">${boat}</div>`);
  for (const size of [192, 512]) writeFileSync(`public/icon-${size}.png`, square(size));
  // a maskable icon is cut to any shape: the drawing stays in the middle 80 percent. Apple rounds the corners itself.
  writeFileSync("public/icon-maskable-512.png", draw(512, 512, svg(512, ground + drawing, "-4 -4 32 32")));
  writeFileSync("public/apple-touch-icon.png", draw(180, 180, svg(180, ground + drawing, "-2 -2 28 28")));
  // Android shows only the shape of a badge, in one colour
  writeFileSync("public/badge-96.png", draw(96, 96, svg(96, drawing.replace(/fill="#[0-9a-f]+"/g, 'fill="#fff"').replace(/stroke="#7fa5c8"/, 'stroke="#fff"').replace('stroke="#1b2a3d"', 'stroke="none"'))));
  const small = [16, 32].map((size) => [size, square(size)]);
  const head = Buffer.alloc(6 + 16 * small.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(small.length, 4);
  let at = head.length;
  small.forEach(([size, png], i) => {
    head.writeUInt8(size, 6 + 16 * i);
    head.writeUInt8(size, 7 + 16 * i);
    head.writeUInt16LE(1, 10 + 16 * i);
    head.writeUInt16LE(32, 12 + 16 * i);
    head.writeUInt32LE(png.length, 14 + 16 * i);
    head.writeUInt32LE(at, 18 + 16 * i);
    at += png.length;
  });
  writeFileSync("public/favicon.ico", Buffer.concat([head, ...small.map(([, png]) => png)]));

  const fonts = [font("Baloo", "baloo-da-2/files/baloo-da-2-bengali-700-normal.woff2", 700), font("Hind", "hind-siliguri/files/hind-siliguri-bengali-500-normal.woff2", 500),
    font("Atkinson", "atkinson-hyperlegible/files/atkinson-hyperlegible-latin-700-normal.woff2", 700)].join("");
  const waves = (y, colour) => `<path d="M-60 ${y}q75-34 150 0t150 0 150 0 150 0 150 0 150 0 150 0 150 0 150 0" fill="none" stroke="${colour}" stroke-width="5" stroke-linecap="round"/>`;
  for (const [lang, title, line, note] of [
    ["bn", "আপনার স্বাস্থ্যের কাগজ, এক জায়গায়", "আপনি অনুমতি দিলে তবেই ডাক্তার দেখেন", "পরীক্ষামূলক সংস্করণ · শুধু বানানো তথ্য"],
    ["en", "Your health papers, in one place", "A doctor sees them only when you allow it", "Prototype · made-up data only"]]) {
    writeFileSync(`public/og-${lang}.png`, draw(1200, 630, `<main lang="${lang}"><svg class="water" width="1200" height="630">${waves(505, "#7fa5c8")}${waves(548, "#4f7ba3")}${waves(591, "#365d84")}</svg>
      <div class="brand">${svg(110, drawing, "2 3 20 16")}SwasthyoID</div><h1>${title}</h1><p>${line}</p><small>${note}</small></main>`,
      `${fonts}main{position:relative;width:1200px;height:630px;padding:64px 76px;background:#1d3557;color:#fff;font-family:Atkinson,Hind}.water{position:absolute;left:0;top:0}
       .brand{display:flex;align-items:center;gap:22px;font:700 46px Atkinson}h1{font:700 ${lang === "bn" ? 72 : 66}px/1.25 Atkinson,Baloo;margin-top:44px;max-width:1020px;text-wrap:balance}p{font:500 38px/1.4 Atkinson,Hind;color:#d9e6f2;margin-top:18px}
       small{position:absolute;right:76px;top:88px;font:500 24px Atkinson,Hind;color:#cfe0ef}`));
  }
} finally {
  rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
