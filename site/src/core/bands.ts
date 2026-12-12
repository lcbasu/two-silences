/**
 * The 25 one-third-octave bands of the challenge data, mirroring src/two_silences/bands.py.
 * Centre frequencies are 10^(1.5 + 0.1 i) Hz, i = 0..24 (31.6 Hz to 7.9 kHz).
 */

export const N_BANDS = 25;

const FIRST_BAND_EXPONENT = 1.5;
const BAND_EXPONENT_STEP = 0.1;
/** Half a third-octave band in decades: edges are centre / 10^0.05 and centre * 10^0.05. */
const HALF_BAND_DECADES = 0.05;

export const BAND_CENTRES_HZ: readonly number[] = Array.from(
  { length: N_BANDS },
  (_, i) => 10 ** (FIRST_BAND_EXPONENT + BAND_EXPONENT_STEP * i),
);

/** Column labels used by the challenge files (TOL_31.6 ... TOL_7943.3), without the prefix. */
export const BAND_LABELS: readonly string[] = [
  "31.6", "39.8", "50.1", "63.1", "79.4", "100", "125.9", "158.5", "199.5", "251.2", "316.2", "398.1", "501.2",
  "631", "794.3", "1000", "1258.9", "1584.9", "1995.3", "2511.9", "3162.3", "3981.1", "5011.9", "6309.6", "7943.3",
];

export function bandEdgesHz(centreHz: number): { lo: number; hi: number } {
  const factor = 10 ** HALF_BAND_DECADES;
  return { lo: centreHz / factor, hi: centreHz * factor };
}

/** The three summary groups shown on the site, by band index (inclusive). */
export interface BandGroup {
  readonly key: "low" | "mid" | "high";
  readonly label: string;
  readonly first: number;
  readonly last: number;
}

export const BAND_GROUPS: readonly BandGroup[] = [
  { key: "low", label: "20–200 Hz", first: 0, last: 8 },
  { key: "mid", label: "200 Hz–1 kHz", first: 9, last: 15 },
  { key: "high", label: "1–8 kHz", first: 16, last: 24 },
];

export const LOW_GROUP: BandGroup = BAND_GROUPS[0] as BandGroup;
