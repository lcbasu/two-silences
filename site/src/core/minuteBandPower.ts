/**
 * TypeScript port of `minute_band_power` in src/two_silences/passages.py (the organisers' reference conversion).
 *
 * Each 2 s segment gets a periodogram (periodic Hann window, constant detrend, one-sided density scaling,
 * as scipy.signal.periodogram); band power is the PSD summed over the bins with lo <= f < hi, times the bin width.
 * A minute is the mean of its 30 segments. Bands whose upper edge is above Nyquist are not measured (NaN).
 * Only the 0 s offset is converted: the 20 s offset in passages.py exists to augment training data.
 */

import { BAND_CENTRES_HZ, N_BANDS, bandEdgesHz } from "./bands";
import { BluesteinDft, realPairPowerSpectra } from "./fft";

export const SEGMENT_S = 2;
export const SEGMENTS_PER_MINUTE = 30;

/** Minutes x 25 bands of linear, uncalibrated band power (full scale = 1). NaN = not measured. */
export type BandMatrix = readonly Float64Array[];

/** Mono audio read on demand, so a long file never needs a second full-size copy in memory. */
export interface SampleSource {
  readonly length: number;
  readonly sampleRateHz: number;
  /** Fills `out` with samples [start, start + out.length) of the first channel, scaled to [-1, 1). */
  read(start: number, out: Float64Array): void;
}

export type ProgressCallback = (doneSegments: number, totalSegments: number) => void;

export function arraySource(samples: ArrayLike<number>, sampleRateHz: number): SampleSource {
  return {
    length: samples.length,
    sampleRateHz,
    read(start, out) {
      for (let i = 0; i < out.length; i++) out[i] = samples[start + i] as number;
    },
  };
}

/** Whole minutes the conversion produces for `sampleCount` samples at `sampleRateHz`. */
export function wholeMinutes(sampleCount: number, sampleRateHz: number): number {
  return Math.floor(sampleCount / (SEGMENTS_PER_MINUTE * SEGMENT_S * sampleRateHz));
}

interface BinRange {
  readonly first: number;
  readonly last: number;
}

/** Inclusive periodogram bin range per band, or null when the band is above Nyquist or holds no bin. */
export function bandBinRanges(sampleRateHz: number): readonly (BinRange | null)[] {
  const segmentLength = SEGMENT_S * sampleRateHz;
  const binWidth = sampleRateHz / segmentLength;
  const nyquist = sampleRateHz / 2;
  const lastBin = Math.floor(segmentLength / 2);
  return BAND_CENTRES_HZ.map((centre) => {
    const { lo, hi } = bandEdgesHz(centre);
    if (hi > nyquist) return null;
    let first = -1;
    let last = -1;
    for (let k = 0; k <= lastBin; k++) {
      const f = k * binWidth;
      if (f >= lo && f < hi) {
        if (first < 0) first = k;
        last = k;
      }
    }
    return first < 0 ? null : { first, last };
  });
}

/** Periodic Hann window, as scipy.signal.get_window("hann", n). */
export function periodicHann(n: number): Float64Array {
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
  return w;
}

function detrendAndWindow(segment: Float64Array, hann: Float64Array): void {
  let sum = 0;
  for (let i = 0; i < segment.length; i++) sum += segment[i] as number;
  const mean = sum / segment.length;
  for (let i = 0; i < segment.length; i++) segment[i] = ((segment[i] as number) - mean) * (hann[i] as number);
}

function assertSampleRate(sampleRateHz: number): void {
  if (!Number.isInteger(sampleRateHz) || sampleRateHz <= 0) {
    throw new RangeError(`sample rate must be a positive whole number of hertz, got ${sampleRateHz}`);
  }
}

/** Mean band power per whole minute, or null if the input is shorter than one minute. */
export function minuteBandPower(source: SampleSource, onProgress?: ProgressCallback): BandMatrix | null {
  const fs = source.sampleRateHz;
  assertSampleRate(fs);
  const minutes = wholeMinutes(source.length, fs);
  if (minutes === 0) return null;

  const segmentLength = SEGMENT_S * fs;
  const bins = Math.floor(segmentLength / 2) + 1;
  const nyquistBin = segmentLength / 2; // segmentLength = 2 fs is always even
  const binWidth = fs / segmentLength;
  const hann = periodicHann(segmentLength);
  let windowPower = 0;
  for (const w of hann) windowPower += w * w;
  const densityScale = 1 / (fs * windowPower);
  const ranges = bandBinRanges(fs);

  const dft = new BluesteinDft(segmentLength);
  const a = new Float64Array(segmentLength);
  const b = new Float64Array(segmentLength);
  const powerA = new Float64Array(bins);
  const powerB = new Float64Array(bins);

  const totals = Array.from({ length: minutes }, () => new Float64Array(N_BANDS));
  const totalSegments = minutes * SEGMENTS_PER_MINUTE;

  const addSegment = (segmentIndex: number, power: Float64Array): void => {
    const row = totals[Math.floor(segmentIndex / SEGMENTS_PER_MINUTE)] as Float64Array;
    ranges.forEach((range, band) => {
      if (range === null) return;
      let sum = 0;
      for (let k = range.first; k <= range.last; k++) {
        const oneSided = k === 0 || k === nyquistBin ? 1 : 2;
        sum += oneSided * (power[k] as number);
      }
      row[band] = (row[band] as number) + sum * densityScale * binWidth;
    });
  };

  // SEGMENTS_PER_MINUTE is even, so segments always pair up: one complex DFT serves two real segments.
  for (let s = 0; s < totalSegments; s += 2) {
    source.read(s * segmentLength, a);
    detrendAndWindow(a, hann);
    source.read((s + 1) * segmentLength, b);
    detrendAndWindow(b, hann);
    realPairPowerSpectra(dft, a, b, powerA, powerB);
    addSegment(s, powerA);
    addSegment(s + 1, powerB);
    onProgress?.(s + 2, totalSegments);
  }

  return totals.map((row) =>
    row.map((total, band) => (ranges[band] === null ? Number.NaN : total / SEGMENTS_PER_MINUTE)),
  );
}
