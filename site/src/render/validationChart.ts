/** Per-class relative vessel activity on the VTUAD test split (median and interquartile range). */

import type { ClassActivity } from "../content";
import { escapeHtml, px } from "./escape";
import { INK, INK_2, INK_3, PETROL, RULE, STONE } from "./palette";

const WIDTH = 520;
const ROW_HEIGHT = 22;
const PLOT_LEFT = 150;
const PLOT_RIGHT = 450;
const TOP = 8;
const AXIS_GAP = 14;
const TICKS: readonly number[] = [0, 0.25, 0.5, 0.75, 1];

export function validationChartSvg(rows: readonly ClassActivity[]): string {
  const x = (v: number): number => PLOT_LEFT + Math.min(1, Math.max(0, v)) * (PLOT_RIGHT - PLOT_LEFT);
  const plotBottom = TOP + rows.length * ROW_HEIGHT;
  const height = plotBottom + AXIS_GAP + 18;
  const total = rows.reduce((sum, r) => sum + r.n, 0);
  const parts = [
    `<svg class="fig" viewBox="0 0 ${WIDTH} ${height}" role="img" aria-label="Relative vessel activity by class on the VTUAD test split">`,
  ];
  for (const t of TICKS) {
    parts.push(
      `<line x1="${px(x(t))}" x2="${px(x(t))}" y1="${TOP}" y2="${plotBottom}" stroke="${RULE}" stroke-width=".6"/>`,
      `<text x="${px(x(t))}" y="${plotBottom + AXIS_GAP}" font-size="9" fill="${INK_2}" text-anchor="middle">${t}</text>`,
    );
  }
  rows.forEach((row, i) => {
    const mid = TOP + i * ROW_HEIGHT + ROW_HEIGHT / 2;
    const colour = row.noShip ? STONE : PETROL;
    parts.push(
      `<text x="${PLOT_LEFT - 8}" y="${px(mid + 3)}" font-size="10" fill="${INK}" text-anchor="end">${escapeHtml(row.label)}</text>`,
      `<rect x="${px(x(row.q1))}" y="${px(mid - 4)}" width="${px(x(row.q3) - x(row.q1))}" height="8" fill="${colour}" fill-opacity=".22"/>`,
      `<line x1="${px(x(row.median))}" x2="${px(x(row.median))}" y1="${px(mid - 6)}" y2="${px(mid + 6)}" stroke="${colour}" stroke-width="2"/>`,
      `<text x="${PLOT_RIGHT + 10}" y="${px(mid + 3)}" font-size="9" fill="${INK_3}">n = ${row.n}</text>`,
    );
  });
  parts.push(
    `<text x="${(PLOT_LEFT + PLOT_RIGHT) / 2}" y="${height - 2}" font-size="9" fill="${INK_2}" text-anchor="middle">Relative vessel activity: median and interquartile range, ${total} test recordings</text>`,
    "</svg>",
  );
  return parts.join("");
}
