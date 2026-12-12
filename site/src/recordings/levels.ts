/** Summary levels read straight from the band matrix: data, not model output. */

import { BAND_GROUPS, BAND_LABELS, LOW_GROUP, N_BANDS, type BandGroup } from "../core/bands";
import type { BandMatrix } from "../core/minuteBandPower";

/** Powers at or below this are digital silence; shown as the floor of the dB scale. */
export const MIN_POWER = 1e-20;
const DECIBELS_PER_DECADE = 10;

export function toDbFs(power: number): number {
  if (Number.isNaN(power)) return Number.NaN;
  return DECIBELS_PER_DECADE * Math.log10(Math.max(power, MIN_POWER));
}

/** Median of the finite values; NaN when there are none. */
export function median(values: readonly number[]): number {
  const finite = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (finite.length === 0) return Number.NaN;
  const mid = finite.length >> 1;
  return finite.length % 2 === 1
    ? (finite[mid] as number)
    : ((finite[mid - 1] as number) + (finite[mid] as number)) / 2;
}

/** Group power per minute: the sum of the measured bands in the group, NaN if none is measured. */
export function groupPowerPerMinute(matrix: BandMatrix, group: BandGroup): number[] {
  return matrix.map((row) => {
    let sum = 0;
    let measured = 0;
    for (let b = group.first; b <= group.last; b++) {
      const p = row[b] as number;
      if (Number.isFinite(p)) {
        sum += p;
        measured++;
      }
    }
    return measured === 0 ? Number.NaN : sum;
  });
}

export interface GroupLevel {
  readonly group: BandGroup;
  /** dB FS per minute (NaN where not measured). */
  readonly perMinuteDb: readonly number[];
  /** dB FS of the median minute. */
  readonly medianDb: number;
}

export function groupLevels(matrix: BandMatrix): GroupLevel[] {
  return BAND_GROUPS.map((group) => {
    const perMinuteDb = groupPowerPerMinute(matrix, group).map(toDbFs);
    return { group, perMinuteDb, medianDb: median(perMinuteDb) };
  });
}

/** Index of the band with the highest median power, or null when no band is measured. */
export function loudestBand(matrix: BandMatrix): number | null {
  let best: number | null = null;
  let bestPower = -Infinity;
  for (let b = 0; b < N_BANDS; b++) {
    const m = median(matrix.map((row) => row[b] as number));
    if (Number.isFinite(m) && m > bestPower) {
      bestPower = m;
      best = b;
    }
  }
  return best;
}

export function bandLabelHz(band: number): string {
  const label = BAND_LABELS[band];
  if (label === undefined) throw new RangeError(`no band ${band}`);
  const hz = Number(label);
  return hz >= 1000 ? `${(hz / 1000).toFixed(1)} kHz` : `${label} Hz`;
}

/** Bands that the recording could not measure because they lie above its Nyquist frequency. */
export function unmeasuredBands(matrix: BandMatrix): number[] {
  const out: number[] = [];
  for (let b = 0; b < N_BANDS; b++) if (matrix.every((row) => Number.isNaN(row[b] as number))) out.push(b);
  return out;
}

export type FloorCheck =
  | { readonly status: "unknown" }
  | { readonly status: "above"; readonly peakDb: number; readonly p95Db: number }
  | { readonly status: "below"; readonly peakDb: number; readonly p95Db: number };

/**
 * Detection floor in data terms: if even the loudest minute at 20–200 Hz sits inside the hydrophone's
 * background spread (at or under its 95th percentile), the passage cannot be told from background.
 */
export function floorCheck(matrix: BandMatrix, backgroundP95Db: number | null): FloorCheck {
  if (backgroundP95Db === null) return { status: "unknown" };
  const levels = groupPowerPerMinute(matrix, LOW_GROUP).map(toDbFs).filter(Number.isFinite);
  if (levels.length === 0) return { status: "unknown" };
  const peakDb = Math.max(...levels);
  return { status: peakDb <= backgroundP95Db ? "below" : "above", peakDb, p95Db: backgroundP95Db };
}
