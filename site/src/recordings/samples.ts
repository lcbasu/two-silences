/**
 * Loads the bundled sample passages (public/samples) and validates every field against
 * public/samples/sample.schema.json. A file that breaks the public-data rule is refused, never shown.
 */

import { BAND_CENTRES_HZ, N_BANDS } from "../core/bands";
import { SEGMENT_S, SEGMENTS_PER_MINUTE } from "../core/minuteBandPower";
import { fetchJson, type FetchJsonOptions } from "./fetchJson";
import type { Provenance, Recording } from "./recording";

export const SAMPLE_SCHEMA_VERSION = 1;
export const SAMPLES_BASE_PATH = "/samples/";
export const SAMPLE_INDEX_FILE = "index.json";
export const MAX_SAMPLE_MINUTES = 60;
const MAX_SAMPLES = 20;
const BAND_CENTRE_TOLERANCE = 0.01;
const SECONDS_PER_MINUTE = SEGMENTS_PER_MINUTE * SEGMENT_S;
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
const FILE_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}\.json$/;
const VTUAD_CLIP_PATTERN = /^[0-9a-f]{16}$/;
const MAX_TEXT_LENGTH = 300;

export class SampleError extends Error {
  readonly source: string;

  constructor(source: string, message: string) {
    super(`${source}: ${message}`);
    this.name = "SampleError";
    this.source = source;
  }
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const SAMPLE_KEYS: ReadonlySet<string> = new Set([
  "$schema",
  "schemaVersion",
  "id",
  "classLabel",
  "title",
  "provenance",
  "sampleRateHz",
  "durationS",
  "shipNearby",
  "backgroundLowBandP95DbFs",
  "bandCentresHz",
  "minutes",
]);
const INDEX_KEYS: ReadonlySet<string> = new Set(["$schema", "schemaVersion", "samples"]);
const PROVENANCE_KEYS: Readonly<Record<string, ReadonlySet<string>>> = {
  synthetic: new Set(["kind", "note"]),
  vtuad: new Set(["kind", "clipId", "recordedAt", "hydrophone", "ais"]),
};

/** Unknown keys are refused, as in the JSON schema: a typo must fail loudly, not vanish. */
function assertKeys(obj: Json, allowed: ReadonlySet<string>, source: string): void {
  const unknown = Object.keys(obj).filter((key) => !allowed.has(key));
  if (unknown.length > 0) throw new SampleError(source, `unknown field(s): ${unknown.join(", ")}.`);
}

function text(obj: Json, key: string, source: string): string {
  const value = obj[key];
  if (typeof value !== "string" || value.trim() === "" || value.length > MAX_TEXT_LENGTH) {
    throw new SampleError(source, `"${key}" must be a non-empty string of at most ${MAX_TEXT_LENGTH} characters.`);
  }
  return value;
}

function positiveNumber(obj: Json, key: string, source: string): number {
  const value = obj[key];
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new SampleError(source, `"${key}" must be a positive number.`);
  }
  return value;
}

function parseProvenance(value: unknown, source: string): Provenance {
  if (!isObject(value)) throw new SampleError(source, `"provenance" must be an object.`);
  const kind = value["kind"];
  if (kind === "synthetic" || kind === "vtuad") assertKeys(value, PROVENANCE_KEYS[kind] as ReadonlySet<string>, source);
  switch (kind) {
    case "synthetic":
      return { kind: "synthetic", note: text(value, "note", source) };
    case "vtuad": {
      const clipId = text(value, "clipId", source);
      if (!VTUAD_CLIP_PATTERN.test(clipId)) throw new SampleError(source, `"clipId" must be a 16-digit hex VTUAD id.`);
      const recordedAt = text(value, "recordedAt", source);
      if (Number.isNaN(Date.parse(recordedAt))) throw new SampleError(source, `"recordedAt" must be an ISO 8601 time.`);
      return {
        kind: "vtuad",
        clipId,
        recordedAt,
        hydrophone: text(value, "hydrophone", source),
        ais: text(value, "ais", source),
      };
    }
    default:
      throw new SampleError(
        source,
        "provenance.kind must be \"vtuad\" or \"synthetic\": this site publishes public VTUAD data and labelled " +
          "synthetic samples only.",
      );
  }
}

function parseBandCentres(value: unknown, source: string): void {
  const ok =
    Array.isArray(value) &&
    value.length === N_BANDS &&
    value.every((centre, i) => {
      const expected = BAND_CENTRES_HZ[i] as number;
      return typeof centre === "number" && Math.abs(centre - expected) <= BAND_CENTRE_TOLERANCE * expected;
    });
  if (!ok) throw new SampleError(source, `"bandCentresHz" must list the 25 challenge bands, 31.6 Hz to 7943.3 Hz.`);
}

function parseMinutes(value: unknown, source: string): Float64Array[] {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_SAMPLE_MINUTES) {
    throw new SampleError(source, `"minutes" must hold 1 to ${MAX_SAMPLE_MINUTES} rows.`);
  }
  return value.map((row: unknown, m) => {
    if (!Array.isArray(row) || row.length !== N_BANDS) {
      throw new SampleError(source, `minute ${m + 1} must hold ${N_BANDS} band powers.`);
    }
    return Float64Array.from(row, (power: unknown, b) => {
      if (power === null) return Number.NaN;
      if (typeof power !== "number" || !Number.isFinite(power) || power < 0) {
        throw new SampleError(source, `minute ${m + 1}, band ${b + 1} must be a power >= 0 or null.`);
      }
      return power;
    });
  });
}

function parseFloor(value: unknown, source: string): number | null {
  if (value === null) return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value > 0) {
    throw new SampleError(source, `"backgroundLowBandP95DbFs" must be a level in dB FS (<= 0) or null.`);
  }
  return value;
}

/** Validates one parsed sample file. */
export function parseSample(raw: unknown, source: string): Recording {
  if (!isObject(raw)) throw new SampleError(source, "a sample must be a JSON object.");
  assertKeys(raw, SAMPLE_KEYS, source);
  if (raw["schemaVersion"] !== SAMPLE_SCHEMA_VERSION) {
    throw new SampleError(source, `"schemaVersion" must be ${SAMPLE_SCHEMA_VERSION}.`);
  }
  const id = text(raw, "id", source);
  if (!ID_PATTERN.test(id)) throw new SampleError(source, `"id" must be lower-case letters, digits and dashes.`);
  const sampleRateHz = positiveNumber(raw, "sampleRateHz", source);
  if (!Number.isInteger(sampleRateHz)) throw new SampleError(source, `"sampleRateHz" must be a whole number.`);
  const durationS = positiveNumber(raw, "durationS", source);
  const shipNearby = raw["shipNearby"];
  if (typeof shipNearby !== "boolean") throw new SampleError(source, `"shipNearby" must be true or false.`);
  parseBandCentres(raw["bandCentresHz"], source);
  const minutes = parseMinutes(raw["minutes"], source);
  if (durationS < minutes.length * SECONDS_PER_MINUTE) {
    throw new SampleError(source, `"durationS" is shorter than the ${minutes.length} whole minutes it holds.`);
  }
  return {
    id,
    title: text(raw, "title", source),
    classLabel: text(raw, "classLabel", source),
    provenance: parseProvenance(raw["provenance"], source),
    sampleRateHz,
    durationS,
    shipNearby,
    minutes,
    backgroundLowBandP95DbFs: parseFloor(raw["backgroundLowBandP95DbFs"], source),
  };
}

/** Validates the sample index and returns the listed file names. */
export function parseSampleIndex(raw: unknown, source: string): string[] {
  if (!isObject(raw) || raw["schemaVersion"] !== SAMPLE_SCHEMA_VERSION) {
    throw new SampleError(source, `the index must be an object with "schemaVersion": ${SAMPLE_SCHEMA_VERSION}.`);
  }
  assertKeys(raw, INDEX_KEYS, source);
  const files = raw["samples"];
  if (!Array.isArray(files) || files.length === 0 || files.length > MAX_SAMPLES) {
    throw new SampleError(source, `"samples" must list 1 to ${MAX_SAMPLES} files.`);
  }
  for (const file of files) {
    if (typeof file !== "string" || !FILE_PATTERN.test(file)) {
      throw new SampleError(source, `"${String(file)}" is not a sample file name (lower-case, ending in .json).`);
    }
  }
  if (new Set(files).size !== files.length) throw new SampleError(source, "a sample file is listed twice.");
  return files as string[];
}

/** Fetches and validates the index and every sample it lists, in index order. */
export async function loadSamples(
  options: FetchJsonOptions & { readonly basePath?: string } = {},
): Promise<Recording[]> {
  const base = options.basePath ?? SAMPLES_BASE_PATH;
  const indexUrl = `${base}${SAMPLE_INDEX_FILE}`;
  const files = parseSampleIndex(await fetchJson(indexUrl, options), indexUrl);
  const samples = await Promise.all(
    files.map(async (file) => {
      const url = `${base}${file}`;
      return parseSample(await fetchJson(url, options), url);
    }),
  );
  const ids = samples.map((s) => s.id);
  if (new Set(ids).size !== ids.length) throw new SampleError(indexUrl, "two samples share the same id.");
  return samples;
}
