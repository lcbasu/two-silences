/** HTML for the Try a recording page states (mock screens 4–9). Pure functions of their inputs. */

import { MAX_UPLOAD_MEGABYTES, type UploadError } from "../recordings/upload";
import { bandLabelHz, floorCheck, groupLevels, loudestBand, unmeasuredBands } from "../recordings/levels";
import type { Recording } from "../recordings/recording";
import { REPO_URL } from "../content";
import { escapeHtml } from "./escape";
import { heatmapRangeText, heatmapSvg } from "./heatmap";
import { infoIcon, uploadIcon, warningIcon } from "./icons";
import { traceSvg } from "./trace";

const SECONDS_PER_MINUTE = 60;
export const WAV_INPUT_ID = "wav-input";
const WAV_ACCEPT = ".wav,.wave,audio/wav,audio/x-wav,audio/wave";
const HERTZ_PER_KILOHERTZ = 1000;

export function formatDuration(seconds: number): string {
  const whole = Math.floor(seconds);
  const m = Math.floor(whole / SECONDS_PER_MINUTE);
  const s = whole % SECONDS_PER_MINUTE;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatRate(sampleRateHz: number): string {
  const khz = sampleRateHz / HERTZ_PER_KILOHERTZ;
  return `${Number.isInteger(khz) ? khz : khz.toFixed(1)} kHz`;
}

export function formatUtc(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });
  return `${date} ${time} UTC`;
}

function formatDb(db: number): string {
  return Number.isFinite(db) ? db.toFixed(1).replace("-", "−") : "n/a";
}

export function recordingHeading(r: Recording): string {
  const p = r.provenance;
  return p.kind === "vtuad" ? `${r.classLabel}, ${formatUtc(p.recordedAt)}` : r.title;
}

export function recordingMeta(r: Recording): string {
  const length = `${formatDuration(r.durationS)} at ${formatRate(r.sampleRateHz)}`;
  const p = r.provenance;
  switch (p.kind) {
    case "vtuad":
      return `VTUAD <code>${escapeHtml(p.clipId)}</code> · ${length} · hydrophone ${escapeHtml(p.hydrophone)} · AIS: ${escapeHtml(p.ais)}`;
    case "synthetic":
      return `<b>Synthetic sample, not a recording.</b> ${escapeHtml(p.note)} · ${length}`;
    case "upload":
      return `<code>${escapeHtml(p.fileName)}</code> · ${length} · read in this tab, never uploaded`;
  }
}

function listSubtitle(r: Recording): string {
  const p = r.provenance;
  const length = `${Math.round(r.durationS)} s`;
  if (p.kind === "vtuad") return `${formatUtc(p.recordedAt)} · ${length}`;
  if (p.kind === "synthetic") return `Synthetic · ${length}`;
  return `Your file · ${length}`;
}

export function sampleListItems(samples: readonly Recording[], activeId: string | null): string {
  return samples
    .map((r) => {
      const code = r.provenance.kind === "vtuad" ? r.provenance.clipId : r.id;
      const on = r.id === activeId;
      return (
        `<li><a class="ci${on ? " on" : ""}" href="#${encodeURIComponent(r.id)}"${on ? ' aria-current="page"' : ""}>` +
        `<code>${escapeHtml(code)}</code><span>${escapeHtml(r.classLabel)}</span><em>${escapeHtml(listSubtitle(r))}</em></a></li>`
      );
    })
    .join("");
}

function contextNote(r: Recording): string {
  if (r.shipNearby === false) {
    const why =
      r.provenance.kind === "vtuad" ? "AIS shows no vessel within 6 km" : "This synthetic sample holds no ship";
    return (
      `<div class="ms-note">${infoIcon()}<div><b>No ship.</b> ${why}: what you see is wind, waves and animals. ` +
      `The low bands stay flat; a passing ship would lift them for several minutes.</div></div>`
    );
  }
  const floor = floorCheck(r.minutes, r.backgroundLowBandP95DbFs);
  if (floor.status === "below") {
    return (
      `<div class="ms-note">${infoIcon()}<div><b>Below the detection floor.</b> The loudest minute at 20–200 Hz is ` +
      `${formatDb(floor.peakDb)} dB FS, inside the background spread for this hydrophone (95th percentile ` +
      `${formatDb(floor.p95Db)} dB FS). A model could not tell this passage from background, so it would give no number ` +
      `rather than a guess. Small boats with outboard engines often sit here.</div></div>`
    );
  }
  const missing = unmeasuredBands(r.minutes);
  if (missing.length > 0) {
    const first = missing[0] as number;
    return (
      `<div class="ms-note">${infoIcon()}<div><b>${missing.length} of 25 bands not measured.</b> At ` +
      `${formatRate(r.sampleRateHz)} the file holds no sound above ${formatRate(r.sampleRateHz / 2)}, so bands from ` +
      `${escapeHtml(bandLabelHz(first))} up are left empty (hatched), never filled in.</div></div>`
    );
  }
  return "";
}

function results(r: Recording): string {
  const levels = groupLevels(r.minutes);
  const loudest = loudestBand(r.minutes);
  const dbs = levels.map((l) => formatDb(l.medianDb)).join(" / ");
  const groups = levels.map((l) => l.group.label).join(", ");
  return (
    `<div class="eres">` +
    `<div><span>Minutes converted</span><b>${r.minutes.length}</b><em>whole minutes, 30 × 2 s segments each</em></div>` +
    `<div><span>Band levels (median minute)</span><b>${dbs}</b><em>dB FS: ${escapeHtml(groups)}</em></div>` +
    `<div><span>Loudest band</span><b>${loudest === null ? "n/a" : escapeHtml(bandLabelHz(loudest))}</b><em>third-octave centre, median minute</em></div>` +
    `</div>`
  );
}

export function recordingView(r: Recording): string {
  const levels = groupLevels(r.minutes);
  const heading = recordingHeading(r);
  return (
    `<div class="ehead"><div><h1>${escapeHtml(heading)}</h1><p>${recordingMeta(r)}</p></div></div>` +
    contextNote(r) +
    `<div class="epanel"><div class="eplab"><span>Band power per minute, 25 third-octave bands, 31.6 Hz – 7.9 kHz</span>` +
    `<span>${escapeHtml(heatmapRangeText(r.minutes))}</span></div>` +
    heatmapSvg(r.minutes, { idPrefix: `hm-${r.id}`, ariaLabel: `Band by minute heatmap of ${heading}` }) +
    `</div>` +
    `<div class="epanel"><div class="eplab"><span>Level per minute in three band groups, dB FS</span>` +
    `<span>Ships show as a rise and fall under 250 Hz; wind lifts 1–8 kHz</span></div>` +
    traceSvg(levels, `Level per minute of ${heading} in three band groups`) +
    `</div>` +
    results(r) +
    `<p class="ehow">Computed in your browser with the organisers' reference conversion, ported line for line: ` +
    `2 s Hann periodograms, power summed in each third-octave band, averaged per minute. ` +
    `These are the numbers the model reads. The model itself is not on this page; it runs from the ` +
    `<a href="${REPO_URL}">code</a>. No server, no tracking.</p>`
  );
}

export interface LoadingState {
  readonly heading: string;
  readonly detail: string;
  /** 0–100, or null before the size of the work is known. */
  readonly percent: number | null;
}

export function loadingView(state: LoadingState): string {
  const progress =
    state.percent === null
      ? `<progress class="prog" aria-label="Converting"></progress>`
      : `<progress class="prog" max="100" value="${Math.round(state.percent)}" aria-label="Converting"></progress>`;
  return (
    `<div class="loading" aria-busy="true"><p class="ms-t">${escapeHtml(state.heading)}</p>` +
    `<div class="skel w80"></div><div class="skel w60"></div><div class="skel blk"></div>` +
    `<p class="ms-s" role="status">${escapeHtml(state.detail)}</p>${progress}</div>`
  );
}

export function conversionDetail(sampleRateHz: number, durationS: number, percent: number): string {
  return `Computing 25 band levels for ${Math.round(durationS)} s at ${formatRate(sampleRateHz)}… ${Math.round(percent)} %`;
}

export function uploadErrorView(error: UploadError): string {
  return (
    `<div class="ms-err" role="alert">${warningIcon()}<div><b>This file was not read.</b> ` +
    `<code>${escapeHtml(error.fileName)}</code> ${escapeHtml(error.detail)}</div></div>`
  );
}

export function uploadIntroView(): string {
  return (
    `<div class="ehead"><div><h1>Upload your own file</h1>` +
    `<p>A WAV up to ${MAX_UPLOAD_MEGABYTES} MB and at least one minute long. It is read in this tab and never ` +
    `uploaded: this site publishes public VTUAD data only.</p></div></div>` +
    `<label class="drop">${uploadIcon(20)}<span><b>Choose a WAV file</b> or drop it here</span>` +
    `<em>PCM 8/16/24/32-bit or float WAV, any sample rate; the first channel is used</em>` +
    `<input class="sr-only" id="${WAV_INPUT_ID}" type="file" accept="${WAV_ACCEPT}" /></label>`
  );
}

export function sampleErrorView(message: string): string {
  return (
    `<div class="ms-err" role="alert">${warningIcon()}<div><b>The sample passages could not be loaded.</b> ` +
    `${escapeHtml(message)} Reload the page to try again; uploading your own WAV still works.</div></div>`
  );
}

/**
 * The upload view, top to bottom: the drop zone, then any error for the latest file, then the last
 * file that converted. The drop zone stays first so choosing another file never means scrolling past
 * an old result, and an error is never shown under a result it does not belong to.
 */
export function uploadView(uploaded: Recording | null, error: UploadError | null): string {
  return [uploadIntroView(), error === null ? "" : uploadErrorView(error), uploaded === null ? "" : recordingView(uploaded)].join("");
}
