import { describe, expect, it } from "vitest";
import { BAND_GROUPS, LOW_GROUP, N_BANDS } from "../src/core/bands";
import {
  bandLabelHz,
  floorCheck,
  groupLevels,
  groupPowerPerMinute,
  loudestBand,
  median,
  MIN_POWER,
  toDbFs,
  unmeasuredBands,
} from "../src/recordings/levels";

function row(fill: number, overrides: Record<number, number> = {}): Float64Array {
  const r = new Float64Array(N_BANDS).fill(fill);
  for (const [b, v] of Object.entries(overrides)) r[Number(b)] = v;
  return r;
}

describe("toDbFs and median", () => {
  it("converts power to dB FS, flooring digital silence", () => {
    expect(toDbFs(1)).toBe(0);
    expect(toDbFs(1e-6)).toBeCloseTo(-60, 10);
    expect(toDbFs(0)).toBe(toDbFs(MIN_POWER));
    expect(Number.isNaN(toDbFs(Number.NaN))).toBe(true);
  });

  it("takes the median of finite values only", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([Number.NaN, 5])).toBe(5);
    expect(Number.isNaN(median([Number.NaN]))).toBe(true);
  });
});

describe("band groups", () => {
  it("cover all 25 bands once, low to high", () => {
    const covered = BAND_GROUPS.flatMap((g) => Array.from({ length: g.last - g.first + 1 }, (_, i) => g.first + i));
    expect(covered).toEqual(Array.from({ length: N_BANDS }, (_, i) => i));
  });

  it("sum measured bands per minute and skip empty ones", () => {
    const matrix = [row(1e-6), row(1e-6, { 24: Number.NaN })];
    const high = BAND_GROUPS[2] as (typeof BAND_GROUPS)[number];
    expect(groupPowerPerMinute(matrix, LOW_GROUP)).toEqual([9e-6, 9e-6].map((v) => expect.closeTo(v, 15)));
    expect(groupPowerPerMinute(matrix, high)[1]).toBeCloseTo(8e-6, 15);
    const empty = [row(Number.NaN)];
    expect(Number.isNaN(groupPowerPerMinute(empty, LOW_GROUP)[0] as number)).toBe(true);
  });

  it("report the median minute in dB FS", () => {
    const levels = groupLevels([row(1e-7), row(1e-6), row(1e-5)]);
    expect(levels.map((l) => l.group.key)).toEqual(["low", "mid", "high"]);
    expect(levels[0]?.medianDb).toBeCloseTo(10 * Math.log10(9e-6), 10);
    expect(levels[0]?.perMinuteDb).toHaveLength(3);
  });
});

describe("loudestBand and labels", () => {
  it("finds the band with the highest median power", () => {
    expect(loudestBand([row(1e-6, { 5: 1e-3 }), row(1e-6, { 5: 1e-3 })])).toBe(5);
    expect(loudestBand([row(Number.NaN)])).toBeNull();
  });

  it("labels bands in Hz or kHz", () => {
    expect(bandLabelHz(0)).toBe("31.6 Hz");
    expect(bandLabelHz(15)).toBe("1.0 kHz");
    expect(bandLabelHz(24)).toBe("7.9 kHz");
    expect(() => bandLabelHz(25)).toThrow(RangeError);
  });

  it("lists bands no minute measured", () => {
    expect(unmeasuredBands([row(1, { 24: Number.NaN }), row(1, { 24: Number.NaN, 3: Number.NaN })])).toEqual([24]);
  });
});

describe("floorCheck", () => {
  const quiet = [row(1e-8), row(1e-8)];
  const loud = [row(1e-8), row(1e-8, { 4: 1e-4 })];

  it("is unknown without a background reference", () => {
    expect(floorCheck(quiet, null)).toEqual({ status: "unknown" });
  });

  it("flags a passage whose loudest low-band minute sits inside the background spread", () => {
    const check = floorCheck(quiet, -60);
    expect(check.status).toBe("below");
  });

  it("clears a passage that rises above it", () => {
    const check = floorCheck(loud, -60);
    expect(check.status).toBe("above");
    if (check.status === "above") expect(check.peakDb).toBeCloseTo(-40, 1);
  });

  it("is unknown when the low bands are not measured", () => {
    expect(floorCheck([row(Number.NaN)], -60)).toEqual({ status: "unknown" });
  });
});
