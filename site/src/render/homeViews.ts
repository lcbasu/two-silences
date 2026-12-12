/** HTML for the data-driven parts of the home page (mock screens 1–3). */

import { LOUDNESS_FACT, PREREGISTRATION, WRITEUP_DUE, loudnessDifferenceDb, type ValidationSummary } from "../content";
import type { Recording } from "../recordings/recording";
import { escapeHtml } from "./escape";
import { heatmapRangeText, heatmapSvg } from "./heatmap";
import { formatUtc } from "./tryViews";
import { validationChartSvg } from "./validationChart";

const minus = (n: number): string => n.toFixed(1).replace("-", "−");

export function loudnessFactView(): string {
  const { noShip, cargo } = LOUDNESS_FACT;
  return (
    `<div class="fact-n">${loudnessDifferenceDb().toFixed(1)} dB</div>` +
    `<div><b>A loud recording is not a busy one.</b> In the 200 Hz – 1 kHz band, a VTUAD recording with no ship ` +
    `within 6 km (<code>${noShip.clipId}</code>, ${minus(noShip.levelDbFs)} dB FS) is ` +
    `${loudnessDifferenceDb().toFixed(1)} dB louder than one with a cargo ship inside 4 km ` +
    `(<code>${cargo.clipId}</code>, ${minus(cargo.levelDbFs)} dB FS). Counting decibels counts weather.</div>`
  );
}

export function stripHeading(r: Recording): string {
  const p = r.provenance;
  const minutes = `${r.minutes.length} min`;
  switch (p.kind) {
    case "vtuad":
      return `<b>One real passage.</b> ${escapeHtml(p.ais)}, VTUAD clip <code>${escapeHtml(p.clipId)}</code>, ${escapeHtml(formatUtc(p.recordedAt))}, ${minutes}`;
    case "synthetic":
      return `<b>One synthetic passage, not a recording.</b> ${escapeHtml(r.title)}: ${escapeHtml(p.note)}`;
    case "upload":
      throw new Error("an uploaded file is never shown on the home page");
  }
}

export function stripView(r: Recording): string {
  return (
    `<div class="tsstrip-h"><span>${stripHeading(r)}</span><span>${escapeHtml(heatmapRangeText(r.minutes))}</span></div>` +
    heatmapSvg(r.minutes, { idPrefix: "strip", ariaLabel: `Band by minute heatmap: ${r.title}` })
  );
}

const PENDING = `<span class="pending">Not run yet</span>`;

export function kpisView(v: ValidationSummary): string {
  const auc =
    v.rocAuc === null
      ? `<div><b>${PENDING}</b><span>vessel vs no-vessel, ROC AUC with 95 % CI</span></div>`
      : `<div><b>${v.rocAuc.value.toFixed(2)}</b><span>vessel vs no-vessel, ROC AUC, 95 % CI ${v.rocAuc.lo.toFixed(2)}–${v.rocAuc.hi.toFixed(2)}</span></div>`;
  return (
    auc +
    `<div><b>${v.heldOutRecordings}</b><span>held-out test recordings, frozen split</span></div>` +
    `<div><b>0</b><span>South African minutes on this site</span></div>`
  );
}

export function validationPanelView(v: ValidationSummary): string {
  if (v.perClass === null) {
    return (
      `<div class="empty">Per-class results on the ${v.heldOutRecordings} held-out VTUAD recordings appear here ` +
      `once that scoring run is done. Scores on held-out South African stations go to the organisers in the write-up on ${WRITEUP_DUE}.</div>`
    );
  }
  return validationChartSvg(v.perClass);
}

export function timelineView(): string {
  const items: readonly (readonly [string, string, string])[] = [
    [PREREGISTRATION.date, "Predictions committed", `git ${PREREGISTRATION.commit}, before any event minute was scored`],
    ["6–20 Oct 2022", "Richards Bay strike", "Transnet port strike"],
    ["Oct 2023 – Feb 2025", "Algoa Bay refuelling paused", "St Croix Island, penguin colony"],
    [WRITEUP_DUE, "Write-up to organisers", "PDF + code"],
  ];
  return items
    .map(([when, what, detail]) => `<li class="tli"><span>${when}</span><b>${what}</b><em>${detail}</em></li>`)
    .join("");
}
