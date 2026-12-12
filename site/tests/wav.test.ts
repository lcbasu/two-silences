import { describe, expect, it } from "vitest";
import { parseWav, WavError } from "../src/core/wav";
import { buildWav, monoFrames } from "./helpers/wavBuilder";

const RATE = 8000;
const VALUES = [0, 0.5, -0.5, 0.25, -1];

function readAll(buffer: ArrayBuffer): { values: number[]; rate: number; channels: number } {
  const wav = parseWav(buffer);
  const out = new Float64Array(wav.length);
  wav.read(0, out);
  return { values: Array.from(out), rate: wav.sampleRateHz, channels: wav.channels };
}

function expectWavError(buffer: ArrayBuffer, code: WavError["code"]): void {
  try {
    parseWav(buffer);
  } catch (error) {
    expect(error).toBeInstanceOf(WavError);
    expect((error as WavError).code).toBe(code);
    return;
  }
  throw new Error(`expected a WavError "${code}"`);
}

const ENCODINGS: [name: string, formatCode: number, bitsPerSample: number][] = [
  ["16-bit PCM", 1, 16],
  ["24-bit PCM", 1, 24],
  ["32-bit PCM", 1, 32],
  ["32-bit float", 3, 32],
  ["64-bit float", 3, 64],
];

describe("parseWav", () => {
  it.each(ENCODINGS)("reads %s at its own sample rate, scaled to [-1, 1)", (_, formatCode, bitsPerSample) => {
    const wav = readAll(buildWav({ sampleRateHz: RATE, channels: 1, bitsPerSample, formatCode }, monoFrames(VALUES)));
    expect(wav.rate).toBe(RATE);
    wav.values.forEach((v, i) => expect(v).toBeCloseTo(VALUES[i] as number, 4));
  });

  it("reads unsigned 8-bit PCM around its 128 midpoint", () => {
    const wav = readAll(
      buildWav({ sampleRateHz: RATE, channels: 1, bitsPerSample: 8, formatCode: 1 }, monoFrames([0, 0.5, -0.5])),
    );
    expect(wav.values).toEqual([0, 0.5, -0.5]);
  });

  it("scales 16-bit samples exactly as libsndfile (x / 32768)", () => {
    const wav = readAll(
      buildWav({ sampleRateHz: RATE, channels: 1, bitsPerSample: 16, formatCode: 1 }, monoFrames([-1, 1 / 32768])),
    );
    expect(wav.values).toEqual([-1, 1 / 32768]);
  });

  it("reads WAVE_FORMAT_EXTENSIBLE files by their sub-format", () => {
    const wav = readAll(
      buildWav({ sampleRateHz: RATE, channels: 1, bitsPerSample: 24, formatCode: 1, extensible: true }, monoFrames(VALUES)),
    );
    wav.values.forEach((v, i) => expect(v).toBeCloseTo(VALUES[i] as number, 6));
  });

  it("uses the first channel of a stereo file", () => {
    const frames = VALUES.map((v) => [v, 0.9]);
    const wav = readAll(buildWav({ sampleRateHz: RATE, channels: 2, bitsPerSample: 16, formatCode: 1 }, frames));
    expect(wav.channels).toBe(2);
    wav.values.forEach((v, i) => expect(v).toBeCloseTo(VALUES[i] as number, 4));
  });

  it("skips unknown chunks, including odd-sized ones with a pad byte", () => {
    const buffer = buildWav(
      {
        sampleRateHz: RATE,
        channels: 1,
        bitsPerSample: 16,
        formatCode: 1,
        leadingChunks: [
          ["LIST", new Uint8Array(5)],
          ["junk", new Uint8Array(4)],
        ],
      },
      monoFrames(VALUES),
    );
    expect(readAll(buffer).values).toHaveLength(VALUES.length);
  });

  it("reads what is there when a streamed file leaves the data size open", () => {
    const buffer = buildWav(
      { sampleRateHz: RATE, channels: 1, bitsPerSample: 16, formatCode: 1, declaredDataSize: 0xffffffff },
      monoFrames(VALUES),
    );
    expect(readAll(buffer).values).toHaveLength(VALUES.length);
  });

  it("reports duration and reads any window of samples", () => {
    const wav = parseWav(
      buildWav({ sampleRateHz: 4, channels: 1, bitsPerSample: 16, formatCode: 1 }, monoFrames([0, 0.25, 0.5, -0.5, 0, 0])),
    );
    expect(wav.durationS).toBe(1.5);
    const out = new Float64Array(2);
    wav.read(2, out);
    expect(Array.from(out)).toEqual([0.5, -0.5]);
    expect(() => wav.read(5, out)).toThrow(RangeError);
  });

  it("refuses files that are not RIFF/WAVE", () => {
    expectWavError(new TextEncoder().encode("ID3\u0003 not a wav at all").buffer as ArrayBuffer, "not-wav");
    expectWavError(new ArrayBuffer(4), "not-wav");
  });

  it("refuses compressed or unknown encodings with a fix the visitor can apply", () => {
    const buffer = buildWav({ sampleRateHz: RATE, channels: 1, bitsPerSample: 4, formatCode: 2 }, []);
    expectWavError(buffer, "unsupported-encoding");
    expect(() => parseWav(buffer)).toThrow(/Save it as 16- or 24-bit PCM/);
    expectWavError(buildWav({ sampleRateHz: RATE, channels: 1, bitsPerSample: 12, formatCode: 1 }, []), "unsupported-encoding");
  });

  it("refuses a file without a format header or without audio", () => {
    expectWavError(
      buildWav({ sampleRateHz: RATE, channels: 1, bitsPerSample: 16, formatCode: 1, omitFormat: true }, monoFrames(VALUES)),
      "not-wav",
    );
    expectWavError(buildWav({ sampleRateHz: RATE, channels: 1, bitsPerSample: 16, formatCode: 1, omitData: true }, []), "no-audio");
    expectWavError(buildWav({ sampleRateHz: RATE, channels: 1, bitsPerSample: 16, formatCode: 1 }, []), "no-audio");
  });

  it("refuses an inconsistent header", () => {
    expectWavError(buildWav({ sampleRateHz: RATE, channels: 0, bitsPerSample: 16, formatCode: 1 }, []), "not-wav");
  });
});
