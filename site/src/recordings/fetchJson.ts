/** Same-origin JSON fetch with a per-attempt timeout and exponential backoff on transient failures. */

export interface FetchJsonOptions {
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
  readonly retries?: number;
  readonly backoffMs?: number;
  readonly sleep?: (ms: number) => Promise<void>;
}

export const DEFAULT_TIMEOUT_MS = 8000;
export const DEFAULT_RETRIES = 2;
export const DEFAULT_BACKOFF_MS = 400;
const FIRST_SERVER_ERROR_STATUS = 500;

export class FetchJsonError extends Error {
  readonly url: string;
  readonly status: number | null;

  constructor(url: string, status: number | null, message: string) {
    super(message);
    this.name = "FetchJsonError";
    this.url = url;
    this.status = status;
  }
}

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

function isRetryable(error: unknown): boolean {
  if (error instanceof FetchJsonError) return error.status === null || error.status >= FIRST_SERVER_ERROR_STATUS;
  return true;
}

async function attempt(url: string, fetchImpl: typeof fetch, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let response: Response;
    try {
      response = await fetchImpl(url, { signal: controller.signal, headers: { Accept: "application/json" } });
    } catch {
      const reason = controller.signal.aborted ? `timed out after ${timeoutMs} ms` : "could not be reached";
      throw new FetchJsonError(url, null, `${url} ${reason}.`);
    }
    if (!response.ok) throw new FetchJsonError(url, response.status, `${url} answered HTTP ${response.status}.`);
    try {
      return (await response.json()) as unknown;
    } catch {
      throw new FetchJsonError(url, response.status, `${url} is not valid JSON.`);
    }
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJson(url: string, options: FetchJsonOptions = {}): Promise<unknown> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const retries = options.retries ?? DEFAULT_RETRIES;
  const backoffMs = options.backoffMs ?? DEFAULT_BACKOFF_MS;
  const sleep = options.sleep ?? defaultSleep;
  for (let tries = 0; ; tries++) {
    try {
      return await attempt(url, fetchImpl, timeoutMs);
    } catch (error) {
      if (tries >= retries || !isRetryable(error)) throw error;
      await sleep(backoffMs * 2 ** tries);
    }
  }
}
