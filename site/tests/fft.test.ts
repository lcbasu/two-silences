import { describe, expect, it } from "vitest";
import { BluesteinDft, nextPowerOfTwo, Radix2Fft, realPairPowerSpectra } from "../src/core/fft";
import { normal } from "./helpers/random";

function naiveDft(re: Float64Array, im: Float64Array): { re: Float64Array; im: Float64Array } {
  const n = re.length;
  const outRe = new Float64Array(n);
  const outIm = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    for (let t = 0; t < n; t++) {
      const angle = (-2 * Math.PI * k * t) / n;
      outRe[k] = (outRe[k] as number) + (re[t] as number) * Math.cos(angle) - (im[t] as number) * Math.sin(angle);
      outIm[k] = (outIm[k] as number) + (re[t] as number) * Math.sin(angle) + (im[t] as number) * Math.cos(angle);
    }
  }
  return { re: outRe, im: outIm };
}

function expectClose(actual: Float64Array, expected: Float64Array, tolerance = 1e-9): void {
  expect(actual.length).toBe(expected.length);
  // <= so that tolerance 0 means "bit-identical" rather than "impossible"
  actual.forEach((v, i) => expect(Math.abs(v - (expected[i] as number))).toBeLessThanOrEqual(tolerance));
}

describe("Radix2Fft", () => {
  it("matches a naive DFT and inverts back to the input", () => {
    const re = normal(1, 64);
    const im = normal(2, 64);
    const expected = naiveDft(re, im);
    const fft = new Radix2Fft(64);
    const r = re.slice();
    const i = im.slice();
    fft.forward(r, i);
    expectClose(r, expected.re);
    expectClose(i, expected.im);
    fft.inverse(r, i);
    expectClose(r, re);
    expectClose(i, im);
  });

  it("refuses sizes that are not powers of two", () => {
    expect(() => new Radix2Fft(48)).toThrow(RangeError);
    expect(() => new Radix2Fft(0)).toThrow(RangeError);
  });
});

describe("BluesteinDft", () => {
  it.each([1, 2, 3, 7, 30, 100, 127])("matches a naive DFT for length %i", (n) => {
    const re = normal(10 + n, n);
    const im = normal(20 + n, n);
    const expected = naiveDft(re, im);
    const r = re.slice();
    const i = im.slice();
    new BluesteinDft(n).transform(r, i);
    expectClose(r, expected.re, 1e-8);
    expectClose(i, expected.im, 1e-8);
  });

  it("gives the same answer when reused", () => {
    const dft = new BluesteinDft(30);
    const x = normal(3, 30);
    const first = x.slice();
    const firstIm = new Float64Array(30);
    dft.transform(first, firstIm);
    const second = x.slice();
    const secondIm = new Float64Array(30);
    dft.transform(second, secondIm);
    expectClose(second, first, 0);
  });

  it("refuses buffers of the wrong length", () => {
    expect(() => new BluesteinDft(10).transform(new Float64Array(9), new Float64Array(9))).toThrow(RangeError);
  });
});

describe("realPairPowerSpectra", () => {
  it("separates two real signals sharing one complex transform", () => {
    const n = 50;
    const a = normal(4, n);
    const b = normal(5, n);
    const specA = naiveDft(a, new Float64Array(n));
    const specB = naiveDft(b, new Float64Array(n));
    const powerA = new Float64Array(n / 2 + 1);
    const powerB = new Float64Array(n / 2 + 1);
    realPairPowerSpectra(new BluesteinDft(n), a.slice(), b.slice(), powerA, powerB);
    for (let k = 0; k <= n / 2; k++) {
      const pa = (specA.re[k] as number) ** 2 + (specA.im[k] as number) ** 2;
      const pb = (specB.re[k] as number) ** 2 + (specB.im[k] as number) ** 2;
      expect(Math.abs((powerA[k] as number) - pa)).toBeLessThan(1e-8 * Math.max(1, pa));
      expect(Math.abs((powerB[k] as number) - pb)).toBeLessThan(1e-8 * Math.max(1, pb));
    }
  });
});

describe("nextPowerOfTwo", () => {
  it("rounds up to a power of two", () => {
    expect([1, 2, 3, 64, 65, 127999].map(nextPowerOfTwo)).toEqual([1, 2, 4, 64, 128, 131072]);
  });
});
