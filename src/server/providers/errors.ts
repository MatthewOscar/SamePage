export type ProviderErrorCode =
  | "not_configured"
  | "rate_limited"
  | "refusal"
  | "incomplete"
  | "invalid_response"
  | "timeout"
  | "unavailable";

export class ProviderError extends Error {
  constructor(
    public readonly code: ProviderErrorCode,
    message: string,
    public readonly retryAfterMs: number | null = null,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export function normalizeProviderError(error: unknown): ProviderError {
  if (error instanceof ProviderError) return error;

  const candidate = error as {
    status?: number;
    message?: string;
    headers?: { get?: (key: string) => string | null };
  };
  const message = candidate?.message ?? "The AI provider is temporarily unavailable.";

  if (candidate?.status === 429) {
    const retryHeader = candidate.headers?.get?.("retry-after");
    const seconds = retryHeader ? Number(retryHeader) : Number.NaN;
    return new ProviderError(
      "rate_limited",
      "The AI provider is busy. Try again shortly.",
      Number.isFinite(seconds) ? seconds * 1_000 : null,
    );
  }

  if (candidate?.status === 401 || candidate?.status === 403) {
    return new ProviderError(
      "not_configured",
      "The live AI provider rejected its server credential.",
    );
  }

  if (candidate?.status && candidate.status >= 500) {
    return new ProviderError("unavailable", "The AI provider is temporarily unavailable.");
  }

  if (/timeout|timed out|abort/i.test(message)) {
    return new ProviderError("timeout", "The AI provider did not respond in time.");
  }

  return new ProviderError(
    "invalid_response",
    "The AI provider returned an invalid structured response.",
  );
}
