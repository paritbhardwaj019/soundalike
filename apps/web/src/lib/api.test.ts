import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, describeError, request, shouldRetry } from "./api";

const passthrough = { parse: (value: unknown) => value };
const respond = (body: string, status: number) =>
  vi.stubGlobal("fetch", async () => new Response(body, { status }));
const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "ok",
    (error: unknown) => (error instanceof ApiError ? error.code : "other"),
  );

afterEach(() => vi.unstubAllGlobals());

describe("api error mapping", () => {
  it("uses the code from the error envelope", async () => {
    respond('{"error":{"code":"embedder_unavailable","message":"later"}}', 503);
    expect(await codeOf(request("/x", passthrough))).toBe("embedder_unavailable");
  });

  it("maps bodies that are not the envelope by status", async () => {
    respond("Internal Server Error", 500);
    expect(await codeOf(request("/x", passthrough))).toBe("offline");
    respond("", 429);
    expect(await codeOf(request("/x", passthrough))).toBe("rate_limited");
    respond("", 418);
    expect(await codeOf(request("/x", passthrough))).toBe("bad_response");
  });

  it("reports a failed connection and a response that does not parse", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch");
    });
    expect(await codeOf(request("/x", passthrough))).toBe("offline");
    respond("{}", 200);
    const strict = {
      parse: () => {
        throw new Error("shape");
      },
    };
    expect(await codeOf(request("/x", strict))).toBe("bad_response");
  });

  it("lets cancellation through untouched", async () => {
    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal("fetch", async () => {
      throw new DOMException("aborted", "AbortError");
    });
    expect(await codeOf(request("/x", passthrough, { signal: controller.signal }))).toBe("other");
  });

  it("retries once, and only transient failures", () => {
    expect(shouldRetry(0, new ApiError("offline", ""))).toBe(true);
    expect(shouldRetry(1, new ApiError("offline", ""))).toBe(false);
    expect(shouldRetry(0, new ApiError("rate_limited", ""))).toBe(false);
    expect(describeError(new Error("?")).title).toBeTruthy();
  });
});
