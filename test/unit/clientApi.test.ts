import { describe, expect, it } from "vitest";
import { ApiClientError, isTransientError } from "@/lib/client/api";

describe("isTransientError", () => {
  it("retries offline, timeouts, rate limits and server failures", () => {
    for (const status of [0, 408, 429, 500, 503, 504]) {
      expect(isTransientError(new ApiClientError(status, "x"))).toBe(true);
    }
    expect(isTransientError(new TypeError("Failed to fetch"))).toBe(true);
  });

  it("gives up on answers that will not change by retrying", () => {
    for (const status of [400, 401, 403, 404]) {
      expect(isTransientError(new ApiClientError(status, "x"))).toBe(false);
    }
  });
});
