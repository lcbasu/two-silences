/**
 * Discrete Fourier transforms of any length, for the 2 s periodogram segments (N = 2 * fs, rarely a power of two).
 *
 * A radix-2 FFT does the work; Bluestein's chirp-z identity maps a length-N DFT onto a power-of-two
 * circular convolution. Two real segments share one complex transform (x = a + i b), halving the cost.
 */

/** In-place iterative radix-2 FFT of size `re.length` (a power of two). */
export class Radix2Fft {
  readonly size: number;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly reversed: Uint32Array;

  constructor(size: number) {
    if (!Number.isInteger(size) || size < 1 || (size & (size - 1)) !== 0) {
      throw new RangeError(`Radix2Fft size must be a power of two, got ${size}`);
    }
    this.size = size;
    const half = size >>> 1;
    this.cos = new Float64Array(half);
    this.sin = new Float64Array(half);
    for (let k = 0; k < half; k++) {
      const angle = (-2 * Math.PI * k) / size;
      this.cos[k] = Math.cos(angle);
      this.sin[k] = Math.sin(angle);
    }
    this.reversed = new Uint32Array(size);
    const bits = Math.log2(size);
    for (let i = 0; i < size; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >>> b) & 1) << (bits - 1 - b);
      this.reversed[i] = r >>> 0;
    }
  }

  /** Forward transform, X[k] = sum x[n] e^{-2 pi i k n / N}. */
  forward(re: Float64Array, im: Float64Array): void {
    const n = this.size;
    if (re.length !== n || im.length !== n) throw new RangeError(`FFT buffers must have length ${n}`);
    for (let i = 0; i < n; i++) {
      const j = this.reversed[i] as number;
      if (j > i) {
        const tr = re[i] as number;
        re[i] = re[j] as number;
        re[j] = tr;
        const ti = im[i] as number;
        im[i] = im[j] as number;
        im[j] = ti;
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const halfLen = len >>> 1;
      const step = n / len;
      for (let start = 0; start < n; start += len) {
        for (let k = 0; k < halfLen; k++) {
          const wr = this.cos[k * step] as number;
          const wi = this.sin[k * step] as number;
          const a = start + k;
          const b = a + halfLen;
          const br = re[b] as number;
          const bi = im[b] as number;
          const tr = br * wr - bi * wi;
          const ti = br * wi + bi * wr;
          const ar = re[a] as number;
          const ai = im[a] as number;
          re[b] = ar - tr;
          im[b] = ai - ti;
          re[a] = ar + tr;
          im[a] = ai + ti;
        }
      }
    }
  }

  /** Inverse transform with 1/N scaling, via conj(FFT(conj(x))) / N. */
  inverse(re: Float64Array, im: Float64Array): void {
    const n = this.size;
    for (let i = 0; i < n; i++) im[i] = -(im[i] as number);
    this.forward(re, im);
    for (let i = 0; i < n; i++) {
      re[i] = (re[i] as number) / n;
      im[i] = -(im[i] as number) / n;
    }
  }
}

export function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

/** Length-N DFT for any N >= 1 by Bluestein's algorithm. Buffers are reused across calls. */
export class BluesteinDft {
  readonly size: number;
  private readonly fft: Radix2Fft;
  private readonly chirpRe: Float64Array;
  private readonly chirpIm: Float64Array;
  private readonly kernelRe: Float64Array;
  private readonly kernelIm: Float64Array;
  private readonly workRe: Float64Array;
  private readonly workIm: Float64Array;

  constructor(size: number) {
    if (!Number.isInteger(size) || size < 1) throw new RangeError(`DFT size must be a positive integer, got ${size}`);
    this.size = size;
    const m = nextPowerOfTwo(2 * size - 1);
    this.fft = new Radix2Fft(m);
    this.chirpRe = new Float64Array(size);
    this.chirpIm = new Float64Array(size);
    const twoN = 2 * size;
    for (let n = 0; n < size; n++) {
      // n^2 mod 2N keeps the angle small and exact for every segment length used here.
      const angle = (Math.PI * ((n * n) % twoN)) / size;
      this.chirpRe[n] = Math.cos(angle);
      this.chirpIm[n] = -Math.sin(angle);
    }
    this.kernelRe = new Float64Array(m);
    this.kernelIm = new Float64Array(m);
    this.kernelRe[0] = 1;
    for (let n = 1; n < size; n++) {
      const cr = this.chirpRe[n] as number;
      const ci = -(this.chirpIm[n] as number);
      this.kernelRe[n] = cr;
      this.kernelIm[n] = ci;
      this.kernelRe[m - n] = cr;
      this.kernelIm[m - n] = ci;
    }
    this.fft.forward(this.kernelRe, this.kernelIm);
    this.workRe = new Float64Array(m);
    this.workIm = new Float64Array(m);
  }

  /** Transforms `re + i im` (length N) in place. */
  transform(re: Float64Array, im: Float64Array): void {
    const n = this.size;
    if (re.length !== n || im.length !== n) throw new RangeError(`DFT buffers must have length ${n}`);
    const wr = this.workRe;
    const wi = this.workIm;
    wr.fill(0);
    wi.fill(0);
    for (let k = 0; k < n; k++) {
      const xr = re[k] as number;
      const xi = im[k] as number;
      const cr = this.chirpRe[k] as number;
      const ci = this.chirpIm[k] as number;
      wr[k] = xr * cr - xi * ci;
      wi[k] = xr * ci + xi * cr;
    }
    this.fft.forward(wr, wi);
    for (let k = 0; k < wr.length; k++) {
      const ar = wr[k] as number;
      const ai = wi[k] as number;
      const br = this.kernelRe[k] as number;
      const bi = this.kernelIm[k] as number;
      wr[k] = ar * br - ai * bi;
      wi[k] = ar * bi + ai * br;
    }
    this.fft.inverse(wr, wi);
    for (let k = 0; k < n; k++) {
      const yr = wr[k] as number;
      const yi = wi[k] as number;
      const cr = this.chirpRe[k] as number;
      const ci = this.chirpIm[k] as number;
      re[k] = yr * cr - yi * ci;
      im[k] = yr * ci + yi * cr;
    }
  }
}

/**
 * Squared magnitudes |A[k]|^2 and |B[k]|^2, k = 0..N/2, of two real length-N signals `a` and `b`
 * from one complex DFT. `a` and `b` are overwritten.
 */
export function realPairPowerSpectra(
  dft: BluesteinDft,
  a: Float64Array,
  b: Float64Array,
  powerA: Float64Array,
  powerB: Float64Array,
): void {
  const n = dft.size;
  const bins = Math.floor(n / 2) + 1;
  if (powerA.length !== bins || powerB.length !== bins) {
    throw new RangeError(`power buffers must have length ${bins}`);
  }
  dft.transform(a, b);
  for (let k = 0; k < bins; k++) {
    const mirror = (n - k) % n;
    const zr = a[k] as number;
    const zi = b[k] as number;
    const mr = a[mirror] as number;
    const mi = b[mirror] as number;
    // A = (Z[k] + conj Z[N-k]) / 2,  B = (Z[k] - conj Z[N-k]) / 2i
    powerA[k] = ((zr + mr) ** 2 + (zi - mi) ** 2) / 4;
    powerB[k] = ((zi + mi) ** 2 + (zr - mr) ** 2) / 4;
  }
}
