import { afterEach, describe, expect, it, vi } from "vitest";

import { getRuntimeInfo } from "./index";

describe.sequential("getRuntimeInfo abuse-control readiness", () => {
  afterEach(() => vi.unstubAllEnvs());

  function configureGroq(environment: "development" | "production") {
    vi.stubEnv("NODE_ENV", environment);
    vi.stubEnv("AI_PROVIDER", "groq");
    vi.stubEnv("GROQ_API_KEY", "test-only-key");
    vi.stubEnv("LIVE_AI_ENABLED", "true");
    vi.stubEnv("CUSTOM_WORKFLOWS_ENABLED", "true");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.stubEnv("RATE_LIMIT_HMAC_SECRET", "");
  }

  it("allows key-only live generation during local development", () => {
    configureGroq("development");
    expect(getRuntimeInfo()).toMatchObject({
      configured: true,
      customWorkflowsEnabled: true,
      configurationError: null,
    });
  });

  it("requires Redis and an HMAC secret in production", () => {
    configureGroq("production");
    expect(getRuntimeInfo()).toMatchObject({
      configured: false,
      customWorkflowsEnabled: false,
      configurationError: expect.stringMatching(/Upstash Redis/i),
    });
  });

  it("enables the production runtime when all abuse controls are configured", () => {
    configureGroq("production");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://example.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
    vi.stubEnv("RATE_LIMIT_HMAC_SECRET", "test-signing-secret");
    expect(getRuntimeInfo()).toMatchObject({
      configured: true,
      customWorkflowsEnabled: true,
      configurationError: null,
    });
  });
});
