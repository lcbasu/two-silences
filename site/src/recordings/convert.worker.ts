/** Runs the band-power conversion off the main thread so the page stays responsive. */

import { convertWavBuffer } from "./upload";
import type { WorkerRequest, WorkerResponse } from "./workerProtocol";

/** The slice of the dedicated worker scope this file uses (the DOM lib does not type worker globals). */
interface WorkerScope {
  postMessage(message: WorkerResponse): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
}

const PERCENT = 100;
const scope = globalThis as unknown as WorkerScope;
const post = (message: WorkerResponse): void => scope.postMessage(message);

scope.onmessage = async (event: MessageEvent<WorkerRequest>): Promise<void> => {
  const { file } = event.data;
  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    post({
      kind: "error",
      error: {
        code: "read-failed",
        fileName: file.name,
        detail: "could not be read by the browser. Try again, or pick a different copy of the file.",
      },
    });
    return;
  }
  let lastPercent = -1;
  const result = convertWavBuffer(
    buffer,
    file.name,
    (start) => post({ kind: "start", ...start }),
    (done, total) => {
      const percent = Math.floor((done / total) * PERCENT);
      if (percent === lastPercent) return;
      lastPercent = percent;
      post({ kind: "progress", done, total });
    },
  );
  post(result.ok ? { kind: "done", recording: result.recording } : { kind: "error", error: result.error });
};
