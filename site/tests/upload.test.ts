import { describe, expect, it } from "vitest";
import { N_BANDS } from "../src/core/bands";
import { checkUploadFile, convertWavBuffer, MAX_UPLOAD_BYTES } from "../src/recordings/upload";
import { normal } from "./helpers/random";
import { buildWav, monoFrames } from "./helpers/wavBuilder";

const RATE = 8000;

describe("checkUploadFile", () => {
  it("accepts a WAV within the size limit", () => {
    expect(checkUploadFile({ name: "clip.wav", size: 1000 })).toBeNull();
    expect(checkUploadFile({ name: "CLIP.WAVE", size: MAX_UPLOAD_BYTES })).toBeNull();
  });

  it("refuses other formats before reading them", () => {
    const error = checkUploadFile({ name: "passage.mp3", size: 1000 });
    expect(error?.code).toBe("wrong-format");
    expect(error?.fileName).toBe("passage.mp3");
    expect(error?.detail).toMatch(/convert the recording to WAV/);
  });

  it("refuses files over the limit and says by how much", () => {
    const error = checkUploadFile({ name: "long.wav", size: MAX_UPLOAD_BYTES + 1 });
    expect(error?.code).toBe("too-large");
    expect(error?.detail).toMatch(/is 64\.0 MB; the limit is 64 MB/);
  });

  it("refuses empty files", () => {
    expect(checkUploadFile({ name: "empty.wav", size: 0 })?.code).toBe("empty");
  });
});

describe("convertWavBuffer", () => {
  const spec = { sampleRateHz: RATE, channels: 1, bitsPerSample: 16, formatCode: 1 } as const;

  it("converts a WAV of two minutes into two rows of 25 bands, read in this tab", () => {
    const starts: number[] = [];
    let lastProgress = 0;
    const result = convertWavBuffer(
      buildWav(spec, monoFrames(normal(1, RATE * 125, 0.1))),
      "mine.wav",
      (start) => starts.push(start.sampleRateHz),
      (done, total) => {
        lastProgress = done / total;
      },
    );
    if (!result.ok) throw new Error(result.error.detail);
    expect(starts).toEqual([RATE]);
    expect(lastProgress).toBe(1);
    const r = result.recording;
    expect(r.provenance).toEqual({ kind: "upload", fileName: "mine.wav" });
    expect(r.minutes).toHaveLength(2);
    expect(r.minutes[0]).toHaveLength(N_BANDS);
    expect(r.durationS).toBe(125);
    expect(r.shipNearby).toBeNull();
    expect(r.backgroundLowBandP95DbFs).toBeNull();
  });

  it("refuses a recording shorter than one minute", () => {
    const result = convertWavBuffer(buildWav(spec, monoFrames(normal(2, RATE * 30))), "short.wav", () => {}, () => {});
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("too-short");
    expect(result.error.detail).toMatch(/lasts 30\.0 s.*at least 60 s/);
  });

  it("passes the WAV reader's refusal through with its own message", () => {
    const result = convertWavBuffer(new TextEncoder().encode("not a wav file").buffer as ArrayBuffer, "fake.wav", () => {}, () => {});
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("not-wav");
    expect(result.error.fileName).toBe("fake.wav");
  });
});
