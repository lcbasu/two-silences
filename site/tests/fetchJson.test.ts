import { describe, expect, it } from "vitest";
import { fetchJson, FetchJsonError } from "../src/recordings/fetchJson";

const noSleep = async (): Promise<void> => {};

function sequence(responses: (() => Promise<Response>)[]): { fetchImpl: typeof fetch; calls: () => number } {
  let calls = 0;
  const fetchImpl = (async () => {
    const next = responses[Math.min(calls, responses.length - 1)] as () => Promise<Response>;
    calls++;
    return next();
  }) as typeof fetch;
  return { fetchImpl, calls: () => calls };
}

const ok = (body: unknown) => async () => new Response(JSON.stringify(body), { status: 200 });
const status = (code: number) => async () => new Response("", { status: code });
const offline = () => async () => {
  throw new TypeError("Failed to fetch");
};

describe("fetchJson", () => {
  it("returns parsed JSON", async () => {
    const { fetchImpl } = sequence([ok({ a: 1 })]);
    await expect(fetchJson("/x.json", { fetchImpl })).resolves.toEqual({ a: 1 });
  });

  it("retries network failures and server errors with exponential backoff", async () => {
    const waits: number[] = [];
    const { fetchImpl, calls } = sequence([offline(), status(503), ok([1])]);
    const result = await fetchJson("/x.json", {
      fetchImpl,
      retries: 2,
      backoffMs: 100,
      sleep: async (ms) => {
        waits.push(ms);
      },
    });
    expect(result).toEqual([1]);
    expect(calls()).toBe(3);
    expect(waits).toEqual([100, 200]);
  });

  it("gives up after the last retry with a clear message", async () => {
    const { fetchImpl, calls } = sequence([status(500)]);
    await expect(fetchJson("/x.json", { fetchImpl, retries: 2, sleep: noSleep })).rejects.toThrow(
      "/x.json answered HTTP 500.",
    );
    expect(calls()).toBe(3);
  });

  it("does not retry a client error", async () => {
    const { fetchImpl, calls } = sequence([status(404)]);
    const error = await fetchJson("/x.json", { fetchImpl, sleep: noSleep }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FetchJsonError);
    expect((error as FetchJsonError).status).toBe(404);
    expect(calls()).toBe(1);
  });

  it("does not retry a body that is not JSON", async () => {
    const { fetchImpl, calls } = sequence([async () => new Response("<html>", { status: 200 })]);
    await expect(fetchJson("/x.json", { fetchImpl, sleep: noSleep })).rejects.toThrow("is not valid JSON");
    expect(calls()).toBe(1);
  });

  it("aborts an attempt that takes longer than the timeout", async () => {
    const hanging = ((_: RequestInfo | URL, init?: RequestInit) =>
      new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      })) as typeof fetch;
    await expect(fetchJson("/x.json", { fetchImpl: hanging, timeoutMs: 5, retries: 0 })).rejects.toThrow(
      "/x.json timed out after 5 ms.",
    );
  });
});
