/** Builds WAV files in memory for parser and conversion tests. */

export interface WavSpec {
  readonly sampleRateHz: number;
  readonly channels: number;
  readonly bitsPerSample: number;
  /** 1 = PCM, 3 = IEEE float, anything else to test refusals. */
  readonly formatCode: number;
  readonly extensible?: boolean;
  /** Extra chunks placed before "fmt " and "data" (id, body). */
  readonly leadingChunks?: readonly (readonly [string, Uint8Array])[];
  /** Overrides the data chunk's declared size (e.g. 0xFFFFFFFF for streamed files). */
  readonly declaredDataSize?: number;
  readonly omitData?: boolean;
  readonly omitFormat?: boolean;
}

const EXTENSIBLE_CODE = 0xfffe;

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

function encodeSample(view: DataView, offset: number, value: number, spec: WavSpec): void {
  if (spec.formatCode === 3) {
    if (spec.bitsPerSample === 32) view.setFloat32(offset, value, true);
    else view.setFloat64(offset, value, true);
    return;
  }
  switch (spec.bitsPerSample) {
    case 8:
      view.setUint8(offset, Math.round(value * 128) + 128);
      return;
    case 16:
      view.setInt16(offset, Math.round(value * 2 ** 15), true);
      return;
    case 24: {
      const v = Math.round(value * 2 ** 23) & 0xffffff;
      view.setUint8(offset, v & 0xff);
      view.setUint8(offset + 1, (v >> 8) & 0xff);
      view.setUint8(offset + 2, (v >> 16) & 0xff);
      return;
    }
    default:
      view.setInt32(offset, Math.round(value * 2 ** 31), true);
  }
}

/** `frames[i][c]` is the sample of channel c at frame i, in [-1, 1). */
export function buildWav(spec: WavSpec, frames: readonly (readonly number[])[]): ArrayBuffer {
  const bytesPerSample = spec.bitsPerSample / 8;
  const blockAlign = spec.channels * bytesPerSample;
  const fmtSize = spec.extensible === true ? 40 : 16;
  const dataSize = frames.length * blockAlign;
  const leading = spec.leadingChunks ?? [];
  const leadingBytes = leading.reduce((sum, [, body]) => sum + 8 + body.length + (body.length & 1), 0);
  const total =
    12 + leadingBytes + (spec.omitFormat === true ? 0 : 8 + fmtSize) + (spec.omitData === true ? 0 : 8 + dataSize);
  const buffer = new ArrayBuffer(total);
  const view = new DataView(buffer);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, total - 8, true);
  writeAscii(view, 8, "WAVE");
  let o = 12;
  for (const [id, body] of leading) {
    writeAscii(view, o, id);
    view.setUint32(o + 4, body.length, true);
    new Uint8Array(buffer, o + 8, body.length).set(body);
    o += 8 + body.length + (body.length & 1);
  }
  if (spec.omitFormat !== true) {
    writeAscii(view, o, "fmt ");
    view.setUint32(o + 4, fmtSize, true);
    view.setUint16(o + 8, spec.extensible === true ? EXTENSIBLE_CODE : spec.formatCode, true);
    view.setUint16(o + 10, spec.channels, true);
    view.setUint32(o + 12, spec.sampleRateHz, true);
    view.setUint32(o + 16, spec.sampleRateHz * blockAlign, true);
    view.setUint16(o + 20, blockAlign, true);
    view.setUint16(o + 22, spec.bitsPerSample, true);
    if (spec.extensible === true) {
      view.setUint16(o + 24, 22, true);
      view.setUint16(o + 26, spec.bitsPerSample, true);
      view.setUint32(o + 28, 0, true);
      view.setUint16(o + 32, spec.formatCode, true); // first two bytes of the sub-format GUID
    }
    o += 8 + fmtSize;
  }
  if (spec.omitData !== true) {
    writeAscii(view, o, "data");
    view.setUint32(o + 4, spec.declaredDataSize ?? dataSize, true);
    o += 8;
    for (const frame of frames) {
      for (let c = 0; c < spec.channels; c++) {
        encodeSample(view, o, frame[c] ?? 0, spec);
        o += bytesPerSample;
      }
    }
  }
  return buffer;
}

export function monoFrames(samples: ArrayLike<number>): number[][] {
  return Array.from({ length: samples.length }, (_, i) => [samples[i] as number]);
}
