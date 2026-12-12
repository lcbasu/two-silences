/**
 * Minimal RIFF/WAVE reader. It keeps the file's own sample rate (Web Audio's decodeAudioData would resample it
 * and shift every band) and reads the first channel on demand, as passages.py does with soundfile.
 * Integer samples are scaled to [-1, 1) exactly as libsndfile does for float64 reads.
 */

import type { SampleSource } from "./minuteBandPower";

export type WavErrorCode = "not-wav" | "unsupported-encoding" | "no-audio";

export class WavError extends Error {
  readonly code: WavErrorCode;

  constructor(code: WavErrorCode, message: string) {
    super(message);
    this.name = "WavError";
    this.code = code;
  }
}

export type WavEncoding = "pcm" | "float";

export interface WavAudio extends SampleSource {
  readonly channels: number;
  readonly bitsPerSample: number;
  readonly encoding: WavEncoding;
  readonly durationS: number;
}

const RIFF_HEADER_BYTES = 12;
const CHUNK_HEADER_BYTES = 8;
const FMT_MIN_BYTES = 16;
const EXTENSIBLE_MIN_BYTES = 40;
const EXTENSIBLE_SUBFORMAT_OFFSET = 24;

const FORMAT_PCM = 0x0001;
const FORMAT_FLOAT = 0x0003;
const FORMAT_EXTENSIBLE = 0xfffe;

const PCM_BITS = new Set([8, 16, 24, 32]);
const FLOAT_BITS = new Set([32, 64]);
const UNSIGNED_8_BIT_MIDPOINT = 128;

interface Format {
  readonly code: number;
  readonly channels: number;
  readonly sampleRateHz: number;
  readonly blockAlign: number;
  readonly bitsPerSample: number;
}

function fourCC(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );
}

function readFormat(view: DataView, offset: number, size: number): Format {
  if (size < FMT_MIN_BYTES) throw new WavError("not-wav", "The WAV format header is damaged.");
  let code = view.getUint16(offset, true);
  if (code === FORMAT_EXTENSIBLE) {
    if (size < EXTENSIBLE_MIN_BYTES) throw new WavError("not-wav", "The WAV format header is damaged.");
    code = view.getUint16(offset + EXTENSIBLE_SUBFORMAT_OFFSET, true);
  }
  return {
    code,
    channels: view.getUint16(offset + 2, true),
    sampleRateHz: view.getUint32(offset + 4, true),
    blockAlign: view.getUint16(offset + 12, true),
    bitsPerSample: view.getUint16(offset + 14, true),
  };
}

function encodingOf(format: Format): WavEncoding {
  if (format.code === FORMAT_PCM && PCM_BITS.has(format.bitsPerSample)) return "pcm";
  if (format.code === FORMAT_FLOAT && FLOAT_BITS.has(format.bitsPerSample)) return "float";
  throw new WavError(
    "unsupported-encoding",
    `This WAV uses an encoding the page cannot read (format ${format.code}, ${format.bitsPerSample}-bit). ` +
      "Save it as 16- or 24-bit PCM or 32-bit float WAV and try again.",
  );
}

type SampleDecoder = (view: DataView, offset: number) => number;

function decoderFor(encoding: WavEncoding, bits: number): SampleDecoder {
  if (encoding === "float") {
    return bits === 32 ? (v, o) => v.getFloat32(o, true) : (v, o) => v.getFloat64(o, true);
  }
  switch (bits) {
    case 8:
      return (v, o) => (v.getUint8(o) - UNSIGNED_8_BIT_MIDPOINT) / UNSIGNED_8_BIT_MIDPOINT;
    case 16:
      return (v, o) => v.getInt16(o, true) / 2 ** 15;
    case 24:
      return (v, o) => {
        const unsigned = v.getUint8(o) | (v.getUint8(o + 1) << 8) | (v.getUint8(o + 2) << 16);
        return ((unsigned << 8) >> 8) / 2 ** 23;
      };
    default:
      return (v, o) => v.getInt32(o, true) / 2 ** 31;
  }
}

/** Parses a WAV file held in memory. Throws WavError with a user-facing message when it cannot be read. */
export function parseWav(buffer: ArrayBuffer): WavAudio {
  const view = new DataView(buffer);
  if (buffer.byteLength < RIFF_HEADER_BYTES || fourCC(view, 0) !== "RIFF" || fourCC(view, 8) !== "WAVE") {
    throw new WavError("not-wav", "This is not a WAV file: it has no RIFF/WAVE header.");
  }

  let format: Format | null = null;
  let dataOffset = -1;
  let dataBytes = 0;
  let offset = RIFF_HEADER_BYTES;
  while (offset + CHUNK_HEADER_BYTES <= buffer.byteLength) {
    const id = fourCC(view, offset);
    const size = view.getUint32(offset + 4, true);
    const body = offset + CHUNK_HEADER_BYTES;
    if (id === "fmt ") {
      format = readFormat(view, body, Math.min(size, buffer.byteLength - body));
    } else if (id === "data") {
      dataOffset = body;
      // Streaming writers leave the size open (0xFFFFFFFF); read what is actually there.
      dataBytes = Math.min(size, buffer.byteLength - body);
      break;
    }
    offset = body + size + (size & 1);
  }

  if (format === null) throw new WavError("not-wav", "The WAV file has no format header.");
  const encoding = encodingOf(format);
  const bytesPerSample = format.bitsPerSample / 8;
  if (format.channels < 1 || format.blockAlign !== format.channels * bytesPerSample || format.sampleRateHz < 1) {
    throw new WavError("not-wav", "The WAV format header is inconsistent (channels, block size or sample rate).");
  }
  if (dataOffset < 0) throw new WavError("no-audio", "The WAV file has no audio data.");

  const length = Math.floor(dataBytes / format.blockAlign);
  if (length === 0) throw new WavError("no-audio", "The WAV file has no audio data.");

  const decode = decoderFor(encoding, format.bitsPerSample);
  const { blockAlign, sampleRateHz, channels, bitsPerSample } = format;
  return {
    length,
    sampleRateHz,
    channels,
    bitsPerSample,
    encoding,
    durationS: length / sampleRateHz,
    read(start, out) {
      if (start < 0 || start + out.length > length) throw new RangeError("read past the end of the audio");
      let byte = dataOffset + start * blockAlign;
      for (let i = 0; i < out.length; i++, byte += blockAlign) out[i] = decode(view, byte);
    },
  };
}
