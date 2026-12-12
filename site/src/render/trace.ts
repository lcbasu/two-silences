/** Per-minute level of the three band groups, as an SVG line chart. */

import type { GroupLevel } from "../recordings/levels";
import { escapeHtml, px } from "./escape";
import { INK_2, INK_3, PETROL, RULE } from "./palette";

const WIDTH = 760;
const HEIGHT = 110;
const PLOT_LEFT = 40;
const PLOT_RIGHT = 96;
const PLOT_TOP = 8;
const PLOT_BOTTOM = 22;
const FONT_SIZE = 8;
const TICK_DB = 10;
const PADDING_DB = 3;
const POINT_RADIUS = 2.5;

const STYLE: Readonly<Record<GroupLevel["group"]["key"], { colour: string; dash: string; width: number }>> = {
  low: { colour: PETROL, dash: "", width: 1.8 },
  mid: { colour: INK_2, dash: "5 3", width: 1.3 },
  high: { colour: INK_3, dash: "1.5 2.5", width: 1.3 },
};

export function dbAxis(levels: readonly GroupLevel[]): { lo: number; hi: number } | null {
  const all = levels.flatMap((l) => l.perMinuteDb).filter(Number.isFinite);
  if (all.length === 0) return null;
  return {
    lo: Math.floor((Math.min(...all) - PADDING_DB) / TICK_DB) * TICK_DB,
    hi: Math.ceil((Math.max(...all) + PADDING_DB) / TICK_DB) * TICK_DB,
  };
}

export function traceSvg(levels: readonly GroupLevel[], ariaLabel: string): string {
  const axis = dbAxis(levels);
  const minutes = Math.max(0, ...levels.map((l) => l.perMinuteDb.length));
  const plotWidth = WIDTH - PLOT_LEFT - PLOT_RIGHT;
  const plotHeight = HEIGHT - PLOT_TOP - PLOT_BOTTOM;
  const parts = [`<svg class="fig" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${escapeHtml(ariaLabel)}">`];
  if (axis === null || minutes === 0) {
    parts.push(`<text x="${WIDTH / 2}" y="${HEIGHT / 2}" font-size="10" fill="${INK_3}" text-anchor="middle">No band measured</text></svg>`);
    return parts.join("");
  }
  const x = (m: number): number => PLOT_LEFT + (minutes === 1 ? plotWidth / 2 : (m / (minutes - 1)) * plotWidth);
  const y = (db: number): number => PLOT_TOP + ((axis.hi - db) / (axis.hi - axis.lo)) * plotHeight;

  for (let db = axis.lo; db <= axis.hi; db += TICK_DB) {
    parts.push(
      `<line x1="${PLOT_LEFT}" x2="${PLOT_LEFT + plotWidth}" y1="${px(y(db))}" y2="${px(y(db))}" stroke="${RULE}" stroke-width=".6"/>`,
      `<text x="${PLOT_LEFT - 4}" y="${px(y(db) + 3)}" font-size="${FONT_SIZE}" fill="${INK_2}" text-anchor="end">${db}</text>`,
    );
  }
  parts.push(
    `<text x="${PLOT_LEFT}" y="${HEIGHT - 6}" font-size="${FONT_SIZE}" fill="${INK_2}">min 1</text>`,
    `<text x="${PLOT_LEFT + plotWidth}" y="${HEIGHT - 6}" font-size="${FONT_SIZE}" fill="${INK_2}" text-anchor="end">min ${minutes}</text>`,
  );

  for (const level of levels) {
    const style = STYLE[level.group.key];
    const points = level.perMinuteDb
      .map((db, m) => (Number.isFinite(db) ? `${px(x(m))},${px(y(db))}` : null))
      .filter((p): p is string => p !== null);
    if (points.length === 0) continue;
    const dash = style.dash === "" ? "" : ` stroke-dasharray="${style.dash}"`;
    if (points.length > 1) {
      parts.push(
        `<polyline points="${points.join(" ")}" fill="none" stroke="${style.colour}" stroke-width="${style.width}"${dash}/>`,
      );
    } else {
      const [cx, cy] = (points[0] as string).split(",");
      parts.push(`<circle cx="${cx}" cy="${cy}" r="${POINT_RADIUS}" fill="${style.colour}"/>`);
    }
    const lastDb = [...level.perMinuteDb].reverse().find(Number.isFinite) as number;
    parts.push(
      `<text x="${PLOT_LEFT + plotWidth + 6}" y="${px(y(lastDb) + 3)}" font-size="${FONT_SIZE}" fill="${style.colour}">${escapeHtml(level.group.label)}</text>`,
    );
  }
  parts.push("</svg>");
  return parts.join("");
}
