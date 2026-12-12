// Exact screenshots of the running demo site, the only product screens the film shows.
//   (cd site && npx vite --port 5302) &   then   node capture.mjs [vtuad.wav]
// The WAV is a public VTUAD vessel clip (CC BY 4.0); the Try page converts it in the browser, live.
// Writes assets/shots/*.png (gitignored) and copies the site's own fonts to assets/fonts.
import { chromium } from "playwright";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const dir = path.dirname(new URL(import.meta.url).pathname);
const SITE = process.env.SITE || "http://localhost:5302";
const WAV = process.argv[2] || path.join(dir, "..", "data/vtuad/wav/strict_interval_wav/inclusion_4000_exclusion_6000/vessel/14.wav");
const shots = path.join(dir, "assets", "shots"), fonts = path.join(dir, "assets", "fonts");
mkdirSync(shots, { recursive: true }); mkdirSync(fonts, { recursive: true });

const fs = path.join(dir, "..", "site", "node_modules", "@fontsource");
for (const [src, dst] of [
  ["-variable/source-serif-4/files/source-serif-4-latin-opsz-normal.woff2", "serif.woff2"],
  ["/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2", "plex-400.woff2"],
  ["/ibm-plex-sans/files/ibm-plex-sans-latin-500-normal.woff2", "plex-500.woff2"],
  ["/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2", "plex-600.woff2"],
  ["/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2", "mono-400.woff2"],
]) copyFileSync(fs + src, path.join(fonts, dst));

const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await b.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2.4 });
const meta = {};
// boxes of parts inside a shot, in the shot's own CSS pixels, so the film's camera can frame them
const parts = (root, sels) => p.evaluate(([root, sels]) => {
  const r = root ? document.querySelector(root).getBoundingClientRect() : { left: 0, top: 0 };
  const o = {};
  for (const [k, s] of Object.entries(sels)) {
    const e = document.querySelectorAll(s.split("@")[0])[+(s.split("@")[1] || 0)];
    if (!e) continue; const b = e.getBoundingClientRect();
    o[k] = [b.left - r.left, b.top - r.top, b.width, b.height].map(Math.round);
  }
  return o;
}, [root, sels]);
const shot = async (name, sel, sels = {}) => {
  const el = p.locator(sel).first(); await el.scrollIntoViewIfNeeded(); await p.waitForTimeout(250);
  const box = await el.boundingBox(); meta[name] = { w: Math.round(box.width), h: Math.round(box.height), parts: await parts(sel, sels) };
  await el.screenshot({ path: path.join(shots, name + ".png") });
};

await p.goto(SITE + "/"); await p.waitForSelector("#strip svg, #strip canvas, #strip .tsstrip-h", { timeout: 15000 });
await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(400);
await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(200);
await p.screenshot({ path: path.join(shots, "home-top.png") });
meta["home-top"] = { w: 1600, h: 1000, parts: await parts(null, { hero: ".tshero", art: ".art", head: ".tshero h1", strip: "#strip" }) };
await shot("problem", "section:has(#problem-title)", { title: "#problem-title", tri: ".tri" });
await shot("fact", "#fact");
await shot("how", "#how", { s1: ".steps > li@0", s2: ".steps > li@1", s3: ".steps > li@2" });
await shot("silences", "#write-up", { tl: "#timeline", t0: "#timeline > li@0", t1: "#timeline > li@1", t2: "#timeline > li@2", t3: "#timeline > li@3", note: "#write-up .note" });
await shot("run", "section:has(#run-title)");

await p.goto(SITE + "/try/#upload"); await p.waitForTimeout(800);
const input = p.locator("input[type=file]").first();
await input.setInputFiles(WAV);
await p.waitForSelector("progress.prog", { timeout: 15000 }).catch(() => {});
await p.waitForTimeout(250);
await p.screenshot({ path: path.join(shots, "try-loading.png") }); meta["try-loading"] = { w: 1600, h: 1000, parts: await parts(null, { main: "#main" }) };
await p.waitForSelector("progress.prog", { state: "detached", timeout: 180000 });
await p.waitForTimeout(800);
await p.screenshot({ path: path.join(shots, "try-result.png") });
meta["try-result"] = { w: 1600, h: 1000, parts: await parts(null, { head: ".ehead", heat: ".fig@0", trace: ".fig@1", res: ".eres" }) };
await b.close();
writeFileSync(path.join(shots, "meta.js"), "window.SHOTS=" + JSON.stringify(meta) + ";\n");
console.log("captured", Object.keys(meta).join(", "));
