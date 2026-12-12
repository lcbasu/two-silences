// Thumbnail from the Try-a-recording beat, with the headline: node thumbnail.mjs -> thumbnail.png (1280x720) and out/thumbnail-1920.png
import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import path from "node:path";
const dir = path.dirname(new URL(import.meta.url).pathname);
const b = await chromium.launch({ channel: "chrome", headless: true });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
await p.goto("file://" + path.join(dir, "film.html")); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(200);
await p.evaluate(() => {
  const T = window.TIMELINE.T; window.seek(T.bands.start + T.bands.len * 0.62);
  const s = document.getElementById("s-bands");
  s.querySelector("#bd-cap").style.opacity = 0; s.querySelector("#bd-hl").style.opacity = 0;
  const h = document.createElement("div");
  h.style.cssText = "position:absolute;inset:0;background:linear-gradient(90deg,rgb(247 244 236/.98) 0%,rgb(247 244 236/.96) 50%,rgb(247 244 236/0) 75%)";
  h.innerHTML = '<div style="position:absolute;left:110px;top:250px;display:flex;align-items:center;gap:20px;font:400 54px var(--serif);letter-spacing:-0.03em;color:#17140c">' +
    '<svg width="70" height="70" viewBox="0 0 32 32"><path d="M2 16h3l1.6-7 1.6 14 1.6-10 1.2 3h5l1.6-8 1.6 15 1.6-11 1.2 4H30" fill="none" stroke="#0b4f5c" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>Two Silences</div>' +
    '<div style="position:absolute;left:110px;top:380px;width:980px;font:400 112px/1.0 var(--serif);letter-spacing:-0.04em;color:#17140c">Ship or storm? <span style="color:#0b4f5c">Tell them apart.</span></div>' +
    '<div style="position:absolute;left:114px;top:640px;font:500 34px var(--sans);color:#4a4538">An open method · public data · a test written down first</div>';
  s.appendChild(h);
});
await p.waitForTimeout(150); await p.screenshot({ path: path.join(dir, "out/thumbnail-1920.png") }); await b.close();
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", path.join(dir, "out/thumbnail-1920.png"), "-vf", "scale=1280:720:flags=lanczos", path.join(dir, "thumbnail.png")]);
console.log("thumbnail done");
