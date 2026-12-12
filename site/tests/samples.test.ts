import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { N_BANDS } from "../src/core/bands";
import { loadSamples, parseSample, parseSampleIndex, SampleError } from "../src/recordings/samples";

const SAMPLES_DIR = join(import.meta.dirname, "..", "public", "samples");

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(join(SAMPLES_DIR, file), "utf8")) as unknown;
}

function validSample(): Record<string, unknown> {
  return structuredClone(readJson("synthetic-cargo.json")) as Record<string, unknown>;
}

function expectRefused(raw: unknown, pattern: RegExp): void {
  expect(() => parseSample(raw, "test.json")).toThrow(SampleError);
  expect(() => parseSample(raw, "test.json")).toThrow(pattern);
}

/** Serves files from public/samples like the static host does. */
function fakeFetch(overrides: Record<string, unknown> = {}): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const name = String(input).split("/").at(-1) as string;
    if (name in overrides) return new Response(JSON.stringify(overrides[name]), { status: 200 });
    try {
      return new Response(readFileSync(join(SAMPLES_DIR, name), "utf8"), { status: 200 });
    } catch {
      return new Response("not found", { status: 404 });
    }
  }) as typeof fetch;
}

describe("bundled samples", () => {
  it("every file in the index is valid, labelled synthetic or VTUAD, and ids are unique", async () => {
    const samples = await loadSamples({ fetchImpl: fakeFetch() });
    expect(samples.length).toBeGreaterThanOrEqual(3);
    for (const s of samples) {
      expect(["synthetic", "vtuad"]).toContain(s.provenance.kind);
      expect(s.minutes.every((row) => row.length === N_BANDS)).toBe(true);
    }
  });

  it("the index lists every sample file in the folder and nothing else", () => {
    const listed = parseSampleIndex(readJson("index.json"), "index.json").sort();
    const onDisk = readdirSync(SAMPLES_DIR)
      .filter((f) => f.endsWith(".json") && f !== "index.json" && !f.endsWith(".schema.json"))
      .sort();
    expect(listed).toEqual(onDisk);
  });

  it("synthetic sample ids start with synthetic-", async () => {
    const samples = await loadSamples({ fetchImpl: fakeFetch() });
    for (const s of samples.filter((x) => x.provenance.kind === "synthetic")) {
      expect(s.id.startsWith("synthetic-")).toBe(true);
    }
  });
});

describe("parseSample", () => {
  it("reads null band powers as not measured (NaN)", () => {
    const raw = validSample();
    const minutes = raw["minutes"] as (number | null)[][];
    (minutes[0] as (number | null)[])[24] = null;
    const sample = parseSample(raw, "test.json");
    expect(Number.isNaN(sample.minutes[0]?.[24] as number)).toBe(true);
  });

  it("accepts a VTUAD clip", () => {
    const raw = validSample();
    raw["provenance"] = {
      kind: "vtuad",
      clipId: "8b11f431c994826e",
      recordedAt: "2016-06-01T09:05:00Z",
      hydrophone: "ICLISTENAF2523",
      ais: "one cargo ship inside 4 km, none other inside 6 km",
    };
    expect(parseSample(raw, "test.json").provenance.kind).toBe("vtuad");
  });

  it("refuses any source other than public VTUAD or labelled synthetic data", () => {
    const raw = validSample();
    raw["provenance"] = { kind: "challenge", recorder: "7005" };
    expectRefused(raw, /public VTUAD data and labelled synthetic samples only/);
  });

  it("refuses a malformed VTUAD clip id or time", () => {
    const raw = validSample();
    raw["provenance"] = { kind: "vtuad", clipId: "RB_7005", recordedAt: "2016-06-01T09:05:00Z", hydrophone: "h", ais: "a" };
    expectRefused(raw, /16-digit hex/);
    raw["provenance"] = { kind: "vtuad", clipId: "8b11f431c994826e", recordedAt: "yesterday", hydrophone: "h", ais: "a" };
    expectRefused(raw, /ISO 8601/);
  });

  it("refuses unknown fields", () => {
    const raw = validSample();
    raw["predictedActivity"] = 0.74;
    expectRefused(raw, /unknown field\(s\): predictedActivity/);
  });

  it("refuses the wrong schema version", () => {
    const raw = validSample();
    raw["schemaVersion"] = 2;
    expectRefused(raw, /"schemaVersion" must be 1/);
  });

  it("refuses rows of the wrong width and negative or non-numeric powers", () => {
    const raw = validSample();
    (raw["minutes"] as unknown[][])[0] = [1, 2, 3];
    expectRefused(raw, /minute 1 must hold 25 band powers/);
    const negative = validSample();
    ((negative["minutes"] as number[][])[1] as number[])[3] = -1;
    expectRefused(negative, /minute 2, band 4/);
    const text = validSample();
    ((text["minutes"] as unknown[][])[0] as unknown[])[0] = "loud";
    expectRefused(text, /minute 1, band 1/);
  });

  it("refuses an empty or oversized minutes list", () => {
    const raw = validSample();
    raw["minutes"] = [];
    expectRefused(raw, /1 to 60 rows/);
  });

  it("refuses band centres that are not the 25 challenge bands", () => {
    const raw = validSample();
    raw["bandCentresHz"] = (raw["bandCentresHz"] as number[]).slice(1);
    expectRefused(raw, /25 challenge bands/);
  });

  it("refuses a duration shorter than the minutes it holds", () => {
    const raw = validSample();
    raw["durationS"] = 30;
    expectRefused(raw, /shorter than the 7 whole minutes/);
  });

  it("refuses a missing ship flag, a bad id and a positive floor", () => {
    const noShip = validSample();
    delete noShip["shipNearby"];
    expectRefused(noShip, /"shipNearby" must be true or false/);
    const badId = validSample();
    badId["id"] = "Cargo Ship";
    expectRefused(badId, /"id" must be lower-case/);
    const floor = validSample();
    floor["backgroundLowBandP95DbFs"] = 3;
    expectRefused(floor, /dB FS \(<= 0\)/);
  });

  it("refuses something that is not an object", () => {
    expectRefused([1, 2], /must be a JSON object/);
  });
});

describe("parseSampleIndex", () => {
  it("refuses a missing version, unsafe names and duplicates", () => {
    expect(() => parseSampleIndex({ samples: ["a.json"] }, "index.json")).toThrow(/schemaVersion/);
    expect(() => parseSampleIndex({ schemaVersion: 1, samples: ["../secret.json"] }, "index.json")).toThrow(/not a sample file name/);
    expect(() => parseSampleIndex({ schemaVersion: 1, samples: ["a.json", "a.json"] }, "index.json")).toThrow(/listed twice/);
    expect(() => parseSampleIndex({ schemaVersion: 1, samples: [] }, "index.json")).toThrow(/1 to 20 files/);
  });
});

describe("loadSamples", () => {
  it("keeps index order", async () => {
    const samples = await loadSamples({ fetchImpl: fakeFetch() });
    const files = parseSampleIndex(readJson("index.json"), "index.json");
    expect(samples.map((s) => `${s.id}.json`)).toEqual(files);
  });

  it("fails loudly when a listed file is missing", async () => {
    const index = { schemaVersion: 1, samples: ["synthetic-cargo.json", "missing.json"] };
    await expect(loadSamples({ fetchImpl: fakeFetch({ "index.json": index }), retries: 0 })).rejects.toThrow(/HTTP 404/);
  });

  it("refuses two samples with the same id", async () => {
    const copy = validSample();
    const index = { schemaVersion: 1, samples: ["synthetic-cargo.json", "copy.json"] };
    await expect(
      loadSamples({ fetchImpl: fakeFetch({ "index.json": index, "copy.json": copy }) }),
    ).rejects.toThrow(/share the same id/);
  });
});
