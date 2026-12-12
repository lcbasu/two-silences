/** Colours shared by the charts; they mirror the CSS custom properties in styles.css. */

export const INK = "#17140C";
export const INK_2 = "#4A4538";
export const INK_3 = "#7A7466";
export const RULE = "#E4DFD3";
export const PETROL = "#0B4F5C";
export const STONE = "#8C8A80";
/** Hatching for bands that were not measured (above Nyquist). */
export const HATCH_BACKGROUND = "#F3EFE5";
export const HATCH_LINE = "#D9D2C3";

/** Sequential ramp for band power, quiet to loud: paper, sea-grey, petrol, deep petrol. */
const RAMP: readonly (readonly [number, number, number])[] = [
  [0xf2, 0xee, 0xe3],
  [0x9d, 0xbd, 0xb8],
  [0x0b, 0x4f, 0x5c],
  [0x05, 0x26, 0x2d],
];

function hex(channel: number): string {
  return Math.round(channel).toString(16).padStart(2, "0");
}

/** Colour for t in [0, 1] (clamped) along the ramp. */
export function rampColour(t: number): string {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  const scaled = clamped * (RAMP.length - 1);
  const i = Math.min(RAMP.length - 2, Math.floor(scaled));
  const f = scaled - i;
  const a = RAMP[i] as readonly [number, number, number];
  const b = RAMP[i + 1] as readonly [number, number, number];
  return `#${hex(a[0] + (b[0] - a[0]) * f)}${hex(a[1] + (b[1] - a[1]) * f)}${hex(a[2] + (b[2] - a[2]) * f)}`;
}
