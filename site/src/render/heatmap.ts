/** Band x minute heatmap of converted band power, as an SVG string. */

import { N_BANDS } from "../core/bands";
import type { BandMatrix } from "../core/minuteBandPower";
import { bandLabelHz, toDbFs } from "../recordings/levels";
import { escapeHtml, px } from "./escape";
import { HATCH_BACKGROUND, HATCH_LINE, INK_2, rampColour } from "./palette";

/** Colours span this many dB below the loudest cell; quieter cells share the lightest colour. */
export const HEATMAP_RANGE_DB = 40;
const WIDTH = 760;
const PLOT_LEFT = 40;
const PLOT_RIGHT = 8;
const PLOT_TOP = 4;
const AXIS_HEIGHT = 16;
const CELL_HEIGHT = 4.4;
/** Cells overlap by a hair so anti-aliasing leaves no seams between them. */
const CELL_OVERLAP = 0.3;
const FONT_SIZE = 8;
const MAX_MINUTE_LABELS = 8;
/** Bands labelled on the y axis: 31.6 Hz, 125.9 Hz, 501.2 Hz, 2 kHz and 7.9 kHz. */
const LABELLED_BANDS: readonly number[] = [0, 6, 12, 18, 24];

export interface HeatmapOptions {
  /** Unique per page: the hatch pattern id is derived from it. */
  readonly idPrefix: string;
  readonly ariaLabel: string;
}

export function heatmapScale(matrix: BandMatrix): { maxDb: number; minDb: number } | null {
  let maxDb = -Infinity;
  for (const row of matrix) for (const p of row) if (Number.isFinite(p)) maxDb = Math.max(maxDb, toDbFs(p));
  return Number.isFinite(maxDb) ? { maxDb, minDb: maxDb - HEATMAP_RANGE_DB } : null;
}

/** Caption text for the colour scale. */
export function heatmapRangeText(matrix: BandMatrix): string {
  const scale = heatmapScale(matrix);
  return scale === null
    ? "No band measured"
    : `Colour: ${Math.round(scale.minDb)} (light) to ${Math.round(scale.maxDb)} dB FS (dark), uncalibrated`;
}

function minuteLabelStep(minutes: number): number {
  return Math.max(1, Math.ceil(minutes / MAX_MINUTE_LABELS));
}

export function heatmapSvg(matrix: BandMatrix, options: HeatmapOptions): string {
  const minutes = matrix.length;
  const plotHeight = N_BANDS * CELL_HEIGHT;
  const height = PLOT_TOP + plotHeight + AXIS_HEIGHT;
  const cellWidth = (WIDTH - PLOT_LEFT - PLOT_RIGHT) / Math.max(minutes, 1);
  const scale = heatmapScale(matrix);
  const hatchId = `${options.idPrefix}-not-measured`;

  const cells: string[] = [];
  matrix.forEach((row, m) => {
    for (let b = 0; b < N_BANDS; b++) {
      const p = row[b] as number;
      const x = PLOT_LEFT + m * cellWidth;
      const y = PLOT_TOP + (N_BANDS - 1 - b) * CELL_HEIGHT;
      const fill =
        Number.isNaN(p) || scale === null
          ? `url(#${hatchId})`
          : rampColour((toDbFs(p) - scale.minDb) / HEATMAP_RANGE_DB);
      cells.push(
        `<rect x="${px(x)}" y="${px(y)}" width="${px(cellWidth + CELL_OVERLAP)}" height="${px(CELL_HEIGHT + CELL_OVERLAP)}" fill="${fill}"/>`,
      );
    }
  });

  const yLabels = LABELLED_BANDS.map((b) => {
    const y = PLOT_TOP + (N_BANDS - 1 - b + 0.5) * CELL_HEIGHT + FONT_SIZE / 3;
    return `<text x="${PLOT_LEFT - 4}" y="${px(y)}" font-size="${FONT_SIZE}" fill="${INK_2}" text-anchor="end">${escapeHtml(bandLabelHz(b))}</text>`;
  });

  const step = minuteLabelStep(minutes);
  const xLabels: string[] = [];
  for (let m = 0; m < minutes; m += step) {
    const x = PLOT_LEFT + (m + 0.5) * cellWidth;
    xLabels.push(
      `<text x="${px(x)}" y="${px(height - 4)}" font-size="${FONT_SIZE}" fill="${INK_2}" text-anchor="middle">min ${m + 1}</text>`,
    );
  }

  return [
    `<svg class="fig" viewBox="0 0 ${WIDTH} ${px(height)}" role="img" aria-label="${escapeHtml(options.ariaLabel)}">`,
    `<defs><pattern id="${hatchId}" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">`,
    `<rect width="4" height="4" fill="${HATCH_BACKGROUND}"/><line x1="0" y1="0" x2="0" y2="4" stroke="${HATCH_LINE}" stroke-width="1.4"/></pattern></defs>`,
    ...cells,
    ...yLabels,
    ...xLabels,
    "</svg>",
  ].join("");
}
