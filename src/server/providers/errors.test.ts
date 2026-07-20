import { describe, expect, it } from "vitest";

import { normalizeProviderError } from "./errors";

describe("normalizeProviderError", () => {
  it("classifies a nested Groq schema rejection without exposing its body", () => {
    const error = normalizeProviderError({
      status: 400,
      error: {
        error: {
          type: "invalid_request_error",
          schema_code: "discriminator_multiple_candidates",
          message: "invalid JSON schema for response_format with internal details",
        },
      },
    });

    expect(error.code).toBe("invalid_response");
    expect(error.message).toBe("The live AI provider rejected the configured output schema.");
    expect(error.message).not.toContain("internal details");
  });

  it("distinguishes credentials, model access, refusal, and rate limits", () => {
    expect(normalizeProviderError({ status: 401 }).code).toBe("not_configured");
    expect(normalizeProviderError({ status: 404 }).message).toMatch(/model is unavailable/i);
    expect(normalizeProviderError({ status: 400, error: { message: "Safety refusal" } }).code).toBe("refusal");
    const rateLimit = normalizeProviderError({
      status: 429,
      headers: { "retry-after": "2" },
    });
    expect(rateLimit.code).toBe("rate_limited");
    expect(rateLimit.retryAfterMs).toBe(2_000);
  });

  it("classifies SDK connection failures as unavailable", () => {
    class APIConnectionError extends Error {}
    const error = new APIConnectionError("Connection error.");

    expect(normalizeProviderError(error)).toMatchObject({
      code: "unavailable",
      message: "The AI provider could not be reached.",
    });
  });
});
