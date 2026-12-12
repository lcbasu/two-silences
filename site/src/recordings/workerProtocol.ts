/** Messages between the Try page and the conversion worker. */

import type { Recording } from "./recording";
import type { ConversionStart, UploadError } from "./upload";

export interface WorkerRequest {
  readonly file: File;
}

export type WorkerResponse =
  | ({ readonly kind: "start" } & ConversionStart)
  | { readonly kind: "progress"; readonly done: number; readonly total: number }
  | { readonly kind: "done"; readonly recording: Recording }
  | { readonly kind: "error"; readonly error: UploadError };
