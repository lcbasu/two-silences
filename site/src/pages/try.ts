/** Try a recording: bundled sample passages and in-browser conversion of a visitor's own WAV. */

import "../styles.css";
import { loadSamples } from "../recordings/samples";
import { checkUploadFile, UPLOAD_ID, type ConversionStart, type UploadError } from "../recordings/upload";
import type { Recording } from "../recordings/recording";
import type { WorkerRequest, WorkerResponse } from "../recordings/workerProtocol";
import {
  conversionDetail,
  loadingView,
  type LoadingState,
  recordingView,
  sampleErrorView,
  sampleListItems,
  uploadErrorView,
  uploadIntroView,
  WAV_INPUT_ID,
} from "../render/tryViews";
import { requireElement } from "./dom";

const PERCENT = 100;

const list = requireElement("#sample-list", HTMLUListElement);
const main = requireElement("#main", HTMLElement);

let samples: readonly Recording[] = [];
let sampleError: string | null = null;
let uploaded: Recording | null = null;
let uploadError: UploadError | null = null;
let progress: LoadingState | null = null;
let worker: Worker | null = null;

function routeId(): string {
  return decodeURIComponent(window.location.hash.slice(1));
}

function renderList(activeId: string): void {
  list.innerHTML = sampleListItems(samples, activeId);
}

function showUpload(): void {
  document.title = "Upload a WAV · Two Silences";
  if (progress !== null) {
    main.innerHTML = loadingView(progress);
    return;
  }
  const parts: string[] = [];
  if (uploaded !== null) parts.push(recordingView(uploaded));
  parts.push(uploadIntroView());
  if (uploadError !== null) parts.push(uploadErrorView(uploadError));
  main.innerHTML = parts.join("");
}

function render(): void {
  const id = routeId();
  renderList(id);
  if (id === UPLOAD_ID) {
    showUpload();
    return;
  }
  if (sampleError !== null) {
    main.innerHTML = sampleError;
    return;
  }
  const sample = samples.find((s) => s.id === id) ?? samples[0];
  if (sample === undefined) return;
  if (sample.id !== id) {
    window.history.replaceState(null, "", `#${encodeURIComponent(sample.id)}`);
    renderList(sample.id);
  }
  main.innerHTML = recordingView(sample);
  document.title = `${sample.classLabel} · Try a recording · Two Silences`;
}

/** Upload state changed: redraw only if the visitor is still on the upload view. */
function refreshUpload(): void {
  if (routeId() === UPLOAD_ID) showUpload();
}

function setProgress(fileName: string, detail: string, percent: number | null): void {
  progress = { heading: `Your file · ${fileName}`, detail, percent };
  refreshUpload();
}

function finish(current: Worker): void {
  current.terminate();
  if (worker === current) worker = null;
  progress = null;
  refreshUpload();
}

function convert(file: File): void {
  uploadError = checkUploadFile(file);
  if (uploadError !== null) {
    refreshUpload();
    return;
  }
  worker?.terminate();
  const current = new Worker(new URL("../recordings/convert.worker.ts", import.meta.url), { type: "module" });
  worker = current;
  let start: ConversionStart | null = null;
  setProgress(file.name, "Reading the file in this tab…", null);
  current.onmessage = (event: MessageEvent<WorkerResponse>) => {
    if (worker !== current) return; // superseded by a newer file
    const message = event.data;
    switch (message.kind) {
      case "start":
        start = message;
        setProgress(file.name, conversionDetail(message.sampleRateHz, message.durationS, 0), 0);
        return;
      case "progress":
        if (start !== null) {
          const percent = (message.done / message.total) * PERCENT;
          setProgress(file.name, conversionDetail(start.sampleRateHz, start.durationS, percent), percent);
        }
        return;
      case "done":
        uploaded = message.recording;
        break;
      case "error":
        uploadError = message.error;
        break;
    }
    finish(current);
  };
  current.onerror = () => {
    if (worker !== current) return;
    uploadError = {
      code: "read-failed",
      fileName: file.name,
      detail: "stopped converting: the browser ran out of memory or blocked the worker. Try a shorter file.",
    };
    finish(current);
  };
  const request: WorkerRequest = { file };
  current.postMessage(request);
}

main.addEventListener("change", (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || input.id !== WAV_INPUT_ID) return;
  const file = input.files?.[0];
  input.value = "";
  if (file !== undefined) convert(file);
});

main.addEventListener("dragover", (event) => {
  if ((event.target as Element).closest(".drop") === null) return;
  event.preventDefault();
});
main.addEventListener("drop", (event) => {
  if ((event.target as Element).closest(".drop") === null) return;
  event.preventDefault();
  const file = event.dataTransfer?.files[0];
  if (file !== undefined) convert(file);
});

window.addEventListener("hashchange", render);

main.innerHTML = loadingView({
  heading: "Sample passages",
  detail: "Loading precomputed band levels…",
  percent: null,
});
loadSamples()
  .then((loaded) => {
    samples = loaded;
  })
  .catch((error: unknown) => {
    sampleError = sampleErrorView(error instanceof Error ? error.message : String(error));
  })
  .finally(render);
