// Two Silences film. Every frame is a pure function of t (seconds): window.seek(t) sets the whole stage.
// Beats are timed from the measured voice (vo/durations.js) and its word times (vo/words.js).
// window.TIMELINE, window.EVENTS (sound cues) and window.DIEGETIC (the public VTUAD clip) drive the mix.
// Product screens are exact screenshots of the demo site (capture.mjs); assets/shots/meta.js holds their part boxes.
(function () {
  const $ = (id) => document.getElementById(id);
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const ease = (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const out = (x) => 1 - Math.pow(1 - clamp(x), 3);
  const seg = (u, a, b) => ease((u - a) / (b - a));
  const lerp = (a, b, p) => a + (b - a) * p;
  const css = (el, o) => { for (const k in o) el.style[k] = o[k]; };
  const spr = (x) => (x <= 0 ? 0 : x >= 1.2 ? 1 : 1 - Math.exp(-6.5 * x) * Math.cos(11 * x));
  const show = (el, p, dy = 18) => css(el, { opacity: p, transform: `translateY(${(1 - p) * dy}px)` });
  const pop = (el, t, a, dur = 0.6, from = 0.72, base = "") => { const p = spr((t - a) / dur); css(el, { opacity: clamp((t - a) / 0.15), transform: `${base} scale(${from + (1 - from) * p})` }); };
  const S = window.SHOTS, P = (k, n) => S[k].parts[n];

  // ---------- timeline ----------
  const W = window.WORDS, D = window.DUR;
  const ORDER = ["hook", "problem", "loud", "brand", "bands", "separate", "honest", "test", "prereg", "results", "close"];
  const GAP = 0.75, LEAD = 0.35;
  const TAIL = { hook: 1.4, problem: 0.4, loud: 1.2, brand: 0.6, bands: 2.4, separate: 0.4, honest: 0.6, test: 0.6, prereg: 1.0, results: 0.8, close: 3.6 };
  const T = {}; let acc = 0.3;
  for (const id of ORDER) { const len = D[id] + GAP + (TAIL[id] || 0); T[id] = { start: acc, voice: acc + LEAD, len }; acc += len; }
  const TOTAL = +acc.toFixed(3);
  const EVENTS = [], DIEGETIC = [];
  const ev = (t, type, o = {}) => EVENTS.push({ t: +t.toFixed(3), type, ...o });
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9']/g, "");
  // absolute time of the n-th word starting with `w` in line `id` (its end with end = true)
  function at(id, w, n = 0, end = false) {
    let k = 0;
    for (const x of W[id] || []) if (norm(x[0]).startsWith(norm(w))) { if (k === n) return T[id].voice + (end ? x[2] : x[1]); k++; }
    console.warn("word not found", id, w); return T[id].voice + D[id] / 2;
  }
  const endOf = (id) => T[id].voice + D[id];

  // the ship itself: a few seconds of the same public VTUAD clip, as the Try page result appears
  const SHIP_T = at("bands", "watch") - 0.3;
  DIEGETIC.push({ file: "vo/ship.wav", t: +SHIP_T.toFixed(3), dur: 7.5, gain: 1.0 });
  window.TIMELINE = { order: ORDER, beats: ORDER, T, total: TOTAL, duck: [[SHIP_T, SHIP_T + 7.5]] };
  window.EVENTS = EVENTS; window.DIEGETIC = DIEGETIC;

  const FADE = 0.55, end = (id) => T[id].start + FADE + 0.05;
  const WIN = {
    "s-hook": [-1, end("problem")], "s-problem": [T.problem.start, end("loud")], "s-loud": [T.loud.start, end("brand")],
    "s-brand": [T.brand.start, end("bands")], "s-bands": [T.bands.start, end("separate")], "s-how": [T.separate.start, end("test")],
    "s-test": [T.test.start, end("prereg")], "s-prereg": [T.prereg.start, end("results")], "s-results": [T.results.start, end("close")],
    "s-close": [T.close.start, TOTAL + 1],
  };
  for (const id in WIN) if (id !== "s-hook") ev(WIN[id][0] + 0.05, "whoosh", { v: 0.8 });

  // ---------- camera over a screenshot ----------
  // rect = [x, y, w, h] in the shot's CSS pixels; bar = window title bar height above the image
  function frame(cam, rect, fill = 0.86, bar = 0, cx = 960, cy = 540) {
    const [x, y, w, h] = rect, k = Math.min((1920 * fill) / w, (1080 * fill) / h);
    css(cam, { transform: `translate(${cx - k * (x + w / 2)}px, ${cy - k * (y + bar + h / 2)}px) scale(${k})` });
    return { k, ox: cx - k * (x + w / 2), oy: cy - k * (y + bar + h / 2) };
  }
  const mixR = (a, b, p) => a.map((v, i) => lerp(v, b[i], p));
  // keys: [[time, rect, fill]], eased between neighbours
  function path(t, keys) {
    if (t <= keys[0][0]) return [keys[0][1], keys[0][2]];
    for (let i = 1; i < keys.length; i++) if (t < keys[i][0]) {
      const p = seg(t, keys[i - 1][0], keys[i][0]);
      return [mixR(keys[i - 1][1], keys[i][1], p), lerp(keys[i - 1][2], keys[i][2], p)];
    }
    const l = keys[keys.length - 1]; return [l[1], l[2]];
  }
  function highlight(el, cam, rect, bar, p, pad = 14) {
    const [x, y, w, h] = rect, { k, ox, oy } = cam;
    css(el, { left: ox + k * x - pad + "px", top: oy + k * (y + bar) - pad + "px", width: k * w + 2 * pad + "px", height: k * h + 2 * pad + "px", opacity: p });
  }

  // ---------- 1 hook: the bay ----------
  const SVGNS = "http://www.w3.org/2000/svg";
  const art = $("hook-art");
  const mk = (tag, attrs, parent = art) => { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
  const SEA = 420;
  const waveD = (ph) => { let d = `M0 ${SEA}`; for (let x = 0; x <= 1920; x += 24) d += ` L${x} ${SEA + 5 * Math.sin(x / 70 + ph)}`; return d; };
  mk("rect", { x: 0, y: SEA, width: 1920, height: 1080 - SEA, fill: "#06232a" });
  const wave = mk("path", { d: waveD(0), stroke: "#cfe3e2", "stroke-width": 2, fill: "none", opacity: 0.7 });
  // St Croix Island, with its colony as small marks
  const isl = mk("g", { opacity: 0 });
  mk("path", { d: "M1360 420 C1400 360 1450 330 1520 322 C1590 318 1650 350 1700 420 Z", fill: "#0f3d46", stroke: "#cfe3e2", "stroke-width": 2 }, isl);
  for (let i = 0; i < 26; i++) mk("ellipse", { cx: 1440 + ((i * 37) % 210), cy: 372 - ((i * 13) % 34) + (i % 3) * 6, rx: 4, ry: 7, fill: "#f7f4ec", class: "pg" }, isl);
  mk("text", { x: 1530, y: 300, "text-anchor": "middle", fill: "#cfe3e2", "font-size": 24, "font-family": "Plex" }, isl).textContent = "St Croix Island";
  // two tankers alongside: ship-to-ship refuelling
  const tank = mk("g", { opacity: 0 });
  const hull = (x, w, h) => { mk("path", { d: `M${x} ${SEA - h} h${w} l-26 ${h} h${-w + 52} z`, fill: "#0f3d46", stroke: "#cfe3e2", "stroke-width": 2 }, tank); mk("rect", { x: x + w - 120, y: SEA - h - 46, width: 70, height: 46, fill: "#0f3d46", stroke: "#cfe3e2", "stroke-width": 2 }, tank); };
  hull(760, 330, 40); hull(980, 260, 30);
  mk("text", { x: 1010, y: 300, "text-anchor": "middle", fill: "#cfe3e2", "font-size": 24, "font-family": "Plex" }, tank).textContent = "ship-to-ship refuelling";
  // sound spreading under the water
  const rings = [0, 1, 2, 3, 4].map(() => mk("path", { d: "", stroke: "#cfe3e2", "stroke-width": 2, fill: "none", opacity: 0 }));
  ev(T.hook.start + 1.0, "pop", { k: 0, v: 0.6 }); ev(at("hook", "since") - 0.1, "pop", { k: 2, v: 0.6 });
  const N85 = at("hook", "85");
  for (let k = 0; k < 10; k++) ev(N85 - 0.5 + k * 0.08, "count", { k });
  ev(N85 + 0.35, "thud");
  function hook(t) {
    const u = t - T.hook.start;
    wave.setAttribute("d", waveD(u * 1.3));
    css(isl, {}); isl.setAttribute("opacity", seg(u, 0.2, 1.2));
    tank.setAttribute("opacity", seg(t, T.hook.start + 0.9, T.hook.start + 1.8));
    const src = [1000, SEA + 10];
    rings.forEach((r, i) => {
      const ph = ((u * 0.45 + i / 5) % 1), rad = 40 + ph * 900;
      r.setAttribute("d", `M${src[0] - rad} ${SEA + 2} A ${rad} ${rad * 0.55} 0 0 0 ${src[0] + rad} ${SEA + 2}`);
      r.setAttribute("opacity", (u > 1.2 ? 0.55 : 0) * (1 - ph) * seg(u, 1.2, 2.2));
    });
    // penguins thin out as the number falls
    const fall = seg(t, N85 - 0.6, N85 + 0.6);
    document.querySelectorAll(".pg").forEach((p, i) => p.setAttribute("opacity", i % 7 < 1 ? 1 : 1 - fall));
    show($("hook-kicker"), seg(u, 0.1, 0.9), 10);
    show($("hook-stat"), seg(t, N85 - 1.4, N85 - 0.7), 24);
    $("hook-n").textContent = "−" + Math.round(85 * out((t - (N85 - 0.6)) / 1.2)) + "%";
  }

  // ---------- 2 problem: the site hero ----------
  const HT = S["home-top"];
  const SRC_AT = [["wind", 0], ["waves", 0], ["animals", 0], ["ships", 0]].map(([w, n]) => at("problem", w, n));
  const SRC_POS = [[560, 870], [770, 870], [990, 870], [1240, 870]];
  SRC_AT.forEach((s, k) => ev(s, "pop", { k }));
  function problem(t) {
    const a = T.problem.start;
    const [r, f] = path(t, [[a, [0, 0, 1600, 499], 0.9], [a + 2.4, [0, 0, 1600, 499], 0.9], [SRC_AT[0] - 0.4, [0, 0, 1600, 499], 0.84], [T.loud.start + 1, [0, 0, 1600, 499], 0.85]]);
    frame($("pb-cam"), r, f, 20, 960, lerp(540, 450, seg(t, SRC_AT[0] - 1.2, SRC_AT[0] - 0.2)));
    SRC_AT.forEach((s, k) => { pop($(`src${k}`), t, s); css($(`src${k}`), { left: SRC_POS[k][0] + "px", top: SRC_POS[k][1] + "px" }); });
  }

  // ---------- 3 loudness misleads ----------
  const LD = { fact: at("loud", "in"), b0: at("loud", "one", 0), b1: at("loud", "cargo"), diff: at("loud", "18"), w: at("loud", "counting") };
  ev(LD.b0, "pop", { k: 1 }); ev(LD.b1, "pop", { k: 3 }); ev(LD.diff, "chime", { v: 0.7 }); ev(LD.w, "thud");
  function loud(t) {
    const a = T.loud.start, F = S.fact;
    // the site's fact card, then the two numbers it states, drawn as bars
    const up = seg(t, LD.b0 - 0.6, LD.b0 + 0.3), gone = seg(t, LD.w - 0.5, LD.w);
    css($("ld-cam"), { opacity: 1 - gone });
    // read along the site's sentence, then step back so the bars can take over
    const pan = seg(t, a + 1.2, LD.b0 - 0.4), near = [lerp(0, F.w - 760, pan), 0, 760, F.h];
    const [r, f] = path(t, [[LD.b0 - 0.5, near, 0.9], [LD.b0 + 0.4, [0, 0, F.w, F.h], 0.92]]);
    frame($("ld-cam"), t < LD.b0 - 0.5 ? near : r, f, 0, 960, lerp(540, 300, up));
    show($("lb0"), seg(t, LD.b0, LD.b0 + 0.5) * (1 - gone)); show($("lb1"), seg(t, LD.b1, LD.b1 + 0.5) * (1 - gone));
    // bar length = level above a -90 dB FS floor
    const len = (db) => ((db + 90) / 40) * 100;
    css($("lb0i"), { width: len(-57.0) * out((t - LD.b0) / 0.9) + "%" }); css($("lb1i"), { width: len(-75.6) * out((t - LD.b1) / 0.9) + "%" });
    show($("ld-diff"), seg(t, LD.diff, LD.diff + 0.5) * (1 - gone), 12);
    show($("ld-cap"), 0); css($("ld-cap"), { opacity: seg(t, LD.b0, LD.b0 + 0.5) * (1 - gone) });
    show($("ld-weather"), seg(t, LD.w, LD.w + 0.6), 20);
  }

  // ---------- 4 brand ----------
  const BR = { q: at("brand", "how") };
  ev(T.brand.start + 0.4, "chime"); ev(BR.q, "pop", { k: 4 });
  const brLen = $("br-path").getTotalLength();
  function brand(t) {
    const u = t - T.brand.start;
    css($("br-path"), { strokeDasharray: brLen, strokeDashoffset: brLen * (1 - out((u - 0.2) / 1.1)) });
    show($("br-wm"), seg(u, 0.4, 1.1), 20);
    show($("br-q"), seg(t, BR.q - 0.1, BR.q + 0.5), 16);
  }

  // ---------- 5 the Try page on a public recording ----------
  const BD = { load: T.bands.start + 0.3, res: at("bands", "here's") + 0.6, watch: at("bands", "watch"), low: at("bands", "low") };
  const TR = "try-result";
  ev(BD.res, "flip"); ev(BD.watch, "pop", { k: 2 });
  function bands(t) {
    const heat = P(TR, "heat"), trace = P(TR, "trace");
    const both = [heat[0], heat[1] - 50, heat[2], trace[1] + trace[3] - heat[1] + 60];
    const [r, f] = path(t, [[T.bands.start, [0, 0, 1600, 1000], 0.92], [BD.res - 0.2, [300, 62, 1300, 600], 0.9], [BD.watch - 0.2, both, 0.88], [BD.low + 1.2, [heat[0] + heat[2] * 0.25, heat[1] - 10, heat[2] * 0.62, heat[3] + 20], 0.9], [T.separate.start + 1, [heat[0] + heat[2] * 0.25, heat[1] - 10, heat[2] * 0.62, heat[3] + 20], 0.9]]);
    const cam = frame($("bd-cam"), r, f, 40);
    // the result arrives: the conversion finishes and the page redraws
    css($("bd-res"), { opacity: seg(t, BD.res, BD.res + 0.5) });
    // minute 3, where the band levels jump
    const m3 = [heat[0] + heat[2] * (2 / 6), heat[1], heat[2] * (4 / 6), heat[3]];
    highlight($("bd-hl"), cam, m3, 40, seg(t, BD.watch + 0.4, BD.watch + 0.9));
    css($("bd-cap"), { opacity: seg(t, BD.load + 0.6, BD.load + 1.2) });
  }

  // ---------- 6–7 how: separate ship from sea, honest error bars ----------
  const SP = { title: T.separate.start + 0.3, c0: at("separate", "quiet"), c1: at("separate", "real"), c2: at("separate", "known"), shape: at("separate", "shape") };
  const HO = { s3: T.honest.start, floor: at("honest", "below") };
  [SP.c0, SP.c1, SP.c2].forEach((s, k) => ev(s, "pop", { k: k + 1 }));
  ev(HO.s3 + 0.1, "whoosh", { v: 0.7 }); ev(HO.floor + 0.2, "pop", { k: 5 });
  // the three small traces: flat noisy sea, a ship's rise and fall, and their sum
  const rnd = (i) => { const x = Math.sin(i * 12.9898) * 43758.5453; return x - Math.floor(x); };
  const SEAV = [...Array(81).keys()].map((i) => 0.25 + 0.08 * (rnd(i) - 0.5));
  const SHIPV = [...Array(81).keys()].map((i) => 0.62 * Math.exp(-Math.pow((i - 40) / 13, 2)));
  const trace = (vals, color, dash = "") => { let d = ""; vals.forEach((v, i) => { d += `${i ? "L" : "M"}${(i / 80) * 406} ${190 - v * 200}`; }); return `<path d="${d}" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" ${dash}/>`; };
  $("mx0s").innerHTML = trace(SEAV, "#a9a294");
  $("mx1s").innerHTML = trace(SHIPV, "#0b4f5c");
  function how(t) {
    const H = S.how, s2 = P("how", "s2"), s3 = P("how", "s3");
    // separate: the mixing step, drawn; then the site's step 2 card
    const mixOn = seg(t, SP.title - 0.2, SP.title + 0.4) * (1 - seg(t, SP.shape + 0.9, SP.shape + 1.5));
    css($("sp-mix"), { opacity: mixOn });
    show($("sp-title"), seg(t, SP.title, SP.title + 0.6));
    [SP.c0, SP.c1, SP.c2].forEach((s, k) => pop($(`mx${k}`), t, s - 0.15));
    show($("op0"), seg(t, SP.c1 - 0.3, SP.c1 + 0.2), 8); show($("op1"), seg(t, SP.c2 - 0.3, SP.c2 + 0.2), 8);
    const g = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin((t - SP.c2) * 2.2)); // the strength is varied
    $("mx2s").innerHTML = trace(SEAV, "#a9a294", 'stroke-dasharray="2 9" opacity="0.8"') + trace(SEAV.map((v, i) => v + SHIPV[i] * (t > SP.c2 ? g : 1)), "#17140c");
    show($("sp-strength"), seg(t, SP.shape - 0.2, SP.shape + 0.4), 10);
    const camOn = seg(t, SP.shape + 0.9, SP.shape + 1.5);
    css($("hw-cam"), { opacity: camOn });
    const [r, f] = path(t, [[SP.shape + 0.9, [0, 0, H.w, H.h], 0.92], [HO.s3 - 0.6, s2, 0.82], [HO.s3 + 0.6, s3, 0.82], [T.test.start + 1, s3, 0.84]]);
    const cam = frame($("hw-cam"), r, f, 0);
    // below the floor: the site's own "below floor" mark, bottom right of step 3
    highlight($("hw-hl"), cam, [s3[0] + s3[2] * 0.62, s3[1] + s3[3] * 0.62, s3[2] * 0.34, s3[3] * 0.3], 0, seg(t, HO.floor + 0.1, HO.floor + 0.6) * camOn);
  }

  // ---------- 8 the two silences ----------
  const TS = { strike: at("test", "port"), pause: at("test", "pause") };
  ev(TS.strike, "pop", { k: 2 }); ev(TS.pause, "pop", { k: 3 });
  function test(t) {
    const Sl = S.silences, tl = P("silences", "tl");
    const [r, f] = path(t, [[T.test.start, [0, 0, Sl.w, Sl.h], 0.92], [TS.strike - 0.5, [0, 0, Sl.w, Sl.h], 0.92], [TS.strike + 0.4, [tl[0] - 30, tl[1] - 20, tl[2] + 60, tl[3] + 40], 0.8], [T.prereg.start + 1, [tl[0] - 30, tl[1] - 20, tl[2] + 60, tl[3] + 40], 0.82]]);
    const cam = frame($("ts-cam"), r, f, 0);
    const which = t < TS.pause - 0.1 ? P("silences", "t1") : P("silences", "t2");
    highlight($("ts-hl"), cam, [which[0] - 8, which[1] - 4, which[2], which[3] + 8], 0, seg(t, TS.strike + 0.3, TS.strike + 0.7));
  }

  // ---------- 9 pre-registered ----------
  const PR = { card: T.prereg.start + 0.2, r0: at("prereg", "committed"), r1: at("prereg", "working"), r2: at("prereg", "failure") };
  ev(PR.card + 0.1, "send"); [PR.r0, PR.r1, PR.r2].forEach((s, k) => ev(s, "check", { k }));
  function prereg(t) {
    pop($("pr-card"), t, PR.card, 0.7, 0.94);
    [PR.r0, PR.r1, PR.r2].forEach((s, k) => show($(`rl${k}`), seg(t, s, s + 0.5), 12));
  }

  // ---------- 10 results go to the organisers ----------
  const RS = { zero: at("results", "belong") };
  ev(RS.zero, "pop", { k: 1 });
  function results(t) {
    const tl = P("silences", "tl");
    frame($("rs-cam"), [tl[0] - 20, tl[1] - 20, tl[2] + 40, tl[3] + 40], 0.78, 0, 540, 540);
    show($("rs-zero"), seg(t, RS.zero - 0.2, RS.zero + 0.4), 20);
  }

  // ---------- 11 close ----------
  const CL = { line: at("close", "public"), cmd: at("close", "run"), cta: at("close", "github") };
  ev(T.close.start + 0.2, "chime"); ev(CL.cmd, "tick"); ev(CL.cta, "pop", { k: 4 }); ev(TOTAL - 2.2, "final");
  function close(t) {
    const u = t - T.close.start;
    show($("cl-lock"), seg(u, 0.1, 0.8), 18);
    show($("cl-line"), seg(t, CL.line - 0.1, CL.line + 0.5), 14);
    css($("cl-cmd"), { opacity: seg(t, CL.cmd - 0.1, CL.cmd + 0.4), transform: `translateX(-50%) translateY(${(1 - seg(t, CL.cmd - 0.1, CL.cmd + 0.4)) * 12}px)` });
    show($("cl-cta"), seg(t, CL.cta - 0.2, CL.cta + 0.4), 14);
    show($("cl-fine"), seg(t, CL.cta + 0.3, CL.cta + 0.9), 8);
  }

  const RUN = { "s-hook": hook, "s-problem": problem, "s-loud": loud, "s-brand": brand, "s-bands": bands, "s-how": how, "s-test": test, "s-prereg": prereg, "s-results": results, "s-close": close };
  window.seek = function (t) {
    for (const id in WIN) {
      const [a, b] = WIN[id], el = $(id);
      const on = t > a - 0.01 && t < b + 0.01;
      el.style.visibility = on ? "visible" : "hidden";
      if (!on) { el.style.opacity = 0; continue; }
      // the incoming scene fades in over the outgoing one, which stays solid until it is covered
      el.style.opacity = id === "s-hook" ? 1 : seg(t, a, a + FADE);
      const u = t - a, s = 1.016 - 0.016 * out(u / 1.4);
      css(el, { transformOrigin: "960px 540px", transform: `scale(${s})` });
      RUN[id](t);
    }
  };
  EVENTS.sort((a, b) => a.t - b.t);
  document.fonts.ready.then(() => window.seek(0));
})();
