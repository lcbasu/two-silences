import { describe, expect, it } from "vitest";
import { BAND_CENTRES_HZ, N_BANDS, bandEdgesHz } from "../src/core/bands";
import {
  arraySource,
  bandBinRanges,
  minuteBandPower,
  periodicHann,
  wholeMinutes,
  type BandMatrix,
} from "../src/core/minuteBandPower";
import { normal } from "./helpers/random";

const FS = 16000;

function convert(samples: Float64Array, fs = FS): BandMatrix {
  const out = minuteBandPower(arraySource(samples, fs));
  if (out === null) throw new Error("expected at least one minute");
  return out;
}

describe("minuteBandPower", () => {
  it("conserves white-noise power in every measured band (as tests/test_core.py)", () => {
    const sigma = 0.5;
    const row = convert(normal(5, FS * 60, sigma))[0] as Float64Array;
    let checked = 0;
    BAND_CENTRES_HZ.forEach((centre, b) => {
      const { lo, hi } = bandEdgesHz(centre);
      if (hi > FS / 2) return;
      const expected = (sigma ** 2 * (hi - lo)) / (FS / 2);
      expect(Math.abs((row[b] as number) - expected) / expected).toBeLessThan(0.15);
      checked++;
    });
    expect(checked).toBe(24);
  });

  it("puts a pure tone's power, A^2 / 2, in the band that holds it", () => {
    const amplitude = 0.3;
    const freq = 1000; // band 15, 891–1122 Hz
    const x = Float64Array.from({ length: FS * 60 }, (_, n) => amplitude * Math.sin((2 * Math.PI * freq * n) / FS));
    const row = convert(x)[0] as Float64Array;
    expect(row[15]).toBeCloseTo(amplitude ** 2 / 2, 6);
    expect(row[10] as number).toBeLessThan(1e-12);
  });

  it("returns null for input shorter than one minute", () => {
    expect(minuteBandPower(arraySource(normal(4, FS * 59), FS))).toBeNull();
    expect(minuteBandPower(arraySource(new Float64Array(0), FS))).toBeNull();
  });

  it("keeps whole minutes only and drops the remainder", () => {
    const out = convert(normal(4, FS * 130));
    expect(out).toHaveLength(2);
    expect(out.every((row) => row.length === N_BANDS)).toBe(true);
  });

  it("leaves bands above Nyquist empty (NaN) and measures the rest", () => {
    for (const fs of [16000, 8000, 4000]) {
      const out = convert(normal(6, fs * 60), fs);
      BAND_CENTRES_HZ.forEach((centre, b) => {
        const aboveNyquist = bandEdgesHz(centre).hi > fs / 2;
        for (const row of out) expect(Number.isNaN(row[b] as number)).toBe(aboveNyquist);
      });
    }
    const at16k = convert(normal(6, FS * 60))[0] as Float64Array;
    expect(Number.isNaN(at16k[24] as number)).toBe(true);
    expect(Number.isNaN(at16k[23] as number)).toBe(false);
  });

  it("removes a DC offset before measuring (constant detrend)", () => {
    const noise = normal(7, FS * 60, 0.1);
    const shifted = noise.map((v) => v + 0.5);
    const a = convert(noise)[0] as Float64Array;
    const b = convert(shifted)[0] as Float64Array;
    a.forEach((v, i) => {
      if (Number.isNaN(v)) expect(b[i]).toBeNaN(); // bands above Nyquist stay empty in both
      else expect(b[i]).toBeCloseTo(v, 12);
    });
  });

  it("averages minutes separately: a louder second minute reads louder", () => {
    const x = normal(8, FS * 120, 0.1);
    for (let i = FS * 60; i < x.length; i++) x[i] = (x[i] as number) * 10;
    const [first, second] = convert(x) as [Float64Array, Float64Array];
    const ratio = (second[12] as number) / (first[12] as number);
    expect(ratio).toBeGreaterThan(80);
    expect(ratio).toBeLessThan(125);
  });

  it("reports progress up to every segment", () => {
    const calls: [number, number][] = [];
    minuteBandPower(arraySource(normal(9, FS * 60), FS), (done, total) => calls.push([done, total]));
    expect(calls).toHaveLength(15);
    expect(calls.at(-1)).toEqual([30, 30]);
  });

  it("refuses a sample rate that is not a positive whole number", () => {
    expect(() => minuteBandPower(arraySource(new Float64Array(10), 0))).toThrow(RangeError);
    expect(() => minuteBandPower(arraySource(new Float64Array(10), 44100.5))).toThrow(RangeError);
  });
});

describe("helpers", () => {
  it("counts whole minutes", () => {
    expect(wholeMinutes(FS * 60 - 1, FS)).toBe(0);
    expect(wholeMinutes(FS * 60, FS)).toBe(1);
    expect(wholeMinutes(FS * 179, FS)).toBe(2);
  });

  it("builds a periodic Hann window like scipy's get_window('hann', n)", () => {
    const w = periodicHann(4);
    [0, 0.5, 1, 0.5].forEach((v, i) => expect(w[i]).toBeCloseTo(v, 15));
  });

  it("maps each band to bins with lo <= f < hi at 0.5 Hz resolution", () => {
    const ranges = bandBinRanges(32000);
    // band 0 spans 28.18–35.48 Hz: bins 57 (28.5 Hz) to 70 (35.0 Hz)
    expect(ranges[0]).toEqual({ first: 57, last: 70 });
    expect(ranges.every((r) => r !== null)).toBe(true);
    expect(bandBinRanges(16000)[24]).toBeNull();
  });
});
