/**
 * Facts the public pages state. Public VTUAD numbers only; South African results never appear on this site.
 * Each value names its source. A value that is not ready yet is null and the page says so, never a placeholder.
 */

export const REPO_URL = "https://github.com/lcbasu/two-silences";
/** VTUAD on Zenodo, as cited in the repository README. */
export const VTUAD_URL = "https://zenodo.org/records/23037895";
export const VTUAD_VERSION = "v1.3.2";

/** prereg/PREREGISTRATION.md, commit 449558b (12 Dec 2026). */
export const PREREGISTRATION = {
  commit: "449558b",
  date: "12 Dec 2026",
  url: `${REPO_URL}/blob/449558b/prereg/PREREGISTRATION.md`,
} as const;

export const WRITEUP_DUE = "13 Dec 2026";

/**
 * Loudness is the wrong measure: two VTUAD clips, 200 Hz – 1 kHz band level (dB FS, uncalibrated).
 * Source: VTUAD clip statistics used for the mocks (mocks.html, screen 2).
 */
export const LOUDNESS_FACT = {
  noShip: { clipId: "7e79836d45191f0c", levelDbFs: -57.0 }, // band_db_200_1k, VTUAD clip_acoustic_stats.csv
  cargo: { clipId: "417721023d40f969", levelDbFs: -75.6 }, // band_db_200_1k, VTUAD clip_acoustic_stats.csv
} as const;

export function loudnessDifferenceDb(fact: typeof LOUDNESS_FACT = LOUDNESS_FACT): number {
  return Math.round((fact.noShip.levelDbFs - fact.cargo.levelDbFs) * 10) / 10;
}

export interface Interval {
  readonly value: number;
  readonly lo: number;
  readonly hi: number;
}

export interface ClassActivity {
  readonly label: string;
  readonly n: number;
  readonly median: number;
  readonly q1: number;
  readonly q3: number;
  readonly noShip: boolean;
}

export interface ValidationSummary {
  /** Vessel vs no-vessel ROC AUC on the frozen VTUAD test split, with its 95 % CI. */
  readonly rocAuc: Interval | null;
  readonly heldOutRecordings: number;
  /** Relative vessel activity per class on the test split; null until the scored run is published. */
  readonly perClass: readonly ClassActivity[] | null;
}

/** Filled from out/cv.json after the scored run; the recording count is the VTUAD v1.3 test split. */
export const VALIDATION: ValidationSummary = {
  rocAuc: null,
  heldOutRecordings: 76,
  perClass: null,
};
