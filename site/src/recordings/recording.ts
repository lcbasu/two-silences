/** One converted passage, whether a bundled sample or a file read in this tab. */

import type { BandMatrix } from "../core/minuteBandPower";

/** Where a recording's numbers come from. Only these kinds may ever reach the page (public data rule). */
export type Provenance =
  | { readonly kind: "synthetic"; readonly note: string }
  | {
      readonly kind: "vtuad";
      readonly clipId: string;
      readonly recordedAt: string;
      readonly hydrophone: string;
      readonly ais: string;
    }
  | { readonly kind: "upload"; readonly fileName: string };

export interface Recording {
  readonly id: string;
  readonly title: string;
  readonly classLabel: string;
  readonly provenance: Provenance;
  readonly sampleRateHz: number;
  readonly durationS: number;
  /** Whether a ship was within range (AIS for VTUAD, by construction for synthetic); null when unknown. */
  readonly shipNearby: boolean | null;
  readonly minutes: BandMatrix;
  /** 95th percentile of the 20–200 Hz level of this hydrophone's no-ship clips, dB FS; null when unknown. */
  readonly backgroundLowBandP95DbFs: number | null;
}
