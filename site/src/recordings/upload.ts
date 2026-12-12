/**
 * A visitor's own WAV, converted in the browser. The file is read in this tab only: nothing is uploaded,
 * so no non-public audio ever reaches the site.
 */

import { minuteBandPower, wholeMinutes, type ProgressCallback } from "../core/minuteBandPower";
import { parseWav, WavError, type WavErrorCode } from "../core/wav";
import type { Recording } from "./recording";

const BYTES_PER_MEGABYTE = 1024 * 1024;
export const MAX_UPLOAD_MEGABYTES = 64;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MEGABYTES * BYTES_PER_MEGABYTE;
const WAV_EXTENSION = /\.wave?$/i;
export const UPLOAD_ID = "upload";

export type UploadErrorCode = "wrong-format" | "too-large" | "empty" | "too-short" | "read-failed" | WavErrorCode;

export interface UploadError {
  readonly code: UploadErrorCode;
  readonly fileName: string;
  readonly detail: string;
}

export interface FileFacts {
  readonly name: string;
  readonly size: number;
}

export function formatMegabytes(bytes: number): string {
  return `${(bytes / BYTES_PER_MEGABYTE).toFixed(1)} MB`;
}

/** Checks name and size before a single byte is read. */
export function checkUploadFile(file: FileFacts): UploadError | null {
  if (!WAV_EXTENSION.test(file.name)) {
    return {
      code: "wrong-format",
      fileName: file.name,
      detail: "is not a WAV file. This page reads uncompressed WAV only: convert the recording to WAV and try again.",
    };
  }
  if (file.size === 0) {
    return { code: "empty", fileName: file.name, detail: "is empty. Pick the WAV file again." };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      code: "too-large",
      fileName: file.name,
      detail:
        `is ${formatMegabytes(file.size)}; the limit is ${MAX_UPLOAD_MEGABYTES} MB. ` +
        "Cut the recording down to the passage you want to see and try again.",
    };
  }
  return null;
}

export type ConversionResult =
  | { readonly ok: true; readonly recording: Recording }
  | { readonly ok: false; readonly error: UploadError };

export interface ConversionStart {
  readonly sampleRateHz: number;
  readonly durationS: number;
}

/** Parses and converts a WAV held in memory. Reports the audio facts once, then segment progress. */
export function convertWavBuffer(
  buffer: ArrayBuffer,
  fileName: string,
  onStart: (start: ConversionStart) => void,
  onProgress: ProgressCallback,
): ConversionResult {
  let audio;
  try {
    audio = parseWav(buffer);
  } catch (error) {
    if (error instanceof WavError) return { ok: false, error: { code: error.code, fileName, detail: error.message } };
    throw error;
  }
  if (wholeMinutes(audio.length, audio.sampleRateHz) === 0) {
    return {
      ok: false,
      error: {
        code: "too-short",
        fileName,
        detail:
          `lasts ${audio.durationS.toFixed(1)} s. The conversion averages whole minutes, ` +
          "so the recording must last at least 60 s.",
      },
    };
  }
  onStart({ sampleRateHz: audio.sampleRateHz, durationS: audio.durationS });
  const minutes = minuteBandPower(audio, onProgress);
  if (minutes === null) throw new Error("a recording of at least one minute produced no minutes");
  return {
    ok: true,
    recording: {
      id: UPLOAD_ID,
      title: fileName,
      classLabel: "Your file",
      provenance: { kind: "upload", fileName },
      sampleRateHz: audio.sampleRateHz,
      durationS: audio.durationS,
      shipNearby: null,
      minutes,
      backgroundLowBandP95DbFs: null,
    },
  };
}
