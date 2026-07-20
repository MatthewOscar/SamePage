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

function retryDelay(headers: unknown, message: string) {
  const candidate = headers as {
    get?: (key: string) => string | null;
    [key: string]: unknown;
  } | undefined;
  const milliseconds = candidate?.get?.("retry-after-ms") ?? candidate?.["retry-after-ms"];
  const parsedMilliseconds = typeof milliseconds === "string" ? Number(milliseconds) : Number.NaN;
  if (Number.isFinite(parsedMilliseconds)) return parsedMilliseconds;

  const retryAfter = candidate?.get?.("retry-after") ?? candidate?.["retry-after"];
  const seconds = typeof retryAfter === "string" ? Number(retryAfter) : Number.NaN;
  if (Number.isFinite(seconds)) return seconds * 1_000;

  const messageSeconds = message.match(/try again in\s+(\d+(?:\.\d+)?)s/i)?.[1];
  return messageSeconds ? Number(messageSeconds) * 1_000 : null;
}

export function normalizeProviderError(error: unknown): ProviderError {
  if (error instanceof ProviderError) return error;

  const candidate = error as {
    name?: string;
    constructor?: { name?: string };
    status?: number;
    message?: string;
    headers?: unknown;
    error?: {
      code?: string;
      type?: string;
      message?: string;
      schema_code?: string;
      error?: {
        code?: string;
        type?: string;
        message?: string;
        schema_code?: string;
      };
    };
  };
  const details = candidate.error?.error ?? candidate.error;
  const message = details?.message ?? candidate?.message ?? "The AI provider is temporarily unavailable.";
  const errorName = [candidate.name, candidate.constructor?.name].filter(Boolean).join(" ");

  if (candidate?.status === 429) {
    return new ProviderError(
      "rate_limited",
      "The AI provider is busy. Try again shortly.",
      retryDelay(candidate.headers, message),
    );
  }

  if (candidate?.status === 401 || candidate?.status === 403) {
    return new ProviderError(
      "not_configured",
      "The live AI provider rejected its server credential.",
    );
  }

  if (candidate?.status === 404) {
    return new ProviderError(
      "not_configured",
      "The configured live AI model is unavailable for this provider account.",
    );
  }

  if (candidate?.status === 400 || candidate?.status === 422) {
    if (details?.schema_code || /invalid json schema|response_format/i.test(message)) {
      return new ProviderError(
        "invalid_response",
        "The live AI provider rejected the configured output schema.",
      );
    }
    if (/refus|safety|policy/i.test(message)) {
      return new ProviderError("refusal", "The live AI provider declined this request.");
    }
    return new ProviderError(
      "invalid_response",
      "The live AI provider could not produce a valid adaptation.",
    );
  }

  if (candidate?.status && candidate.status >= 500) {
    return new ProviderError("unavailable", "The AI provider is temporarily unavailable.");
  }

  if (/timeout/i.test(errorName) || /timeout|timed out|abort/i.test(message)) {
    return new ProviderError("timeout", "The AI provider did not respond in time.");
  }

  if (/connection|network/i.test(errorName) || /connection|network|fetch failed/i.test(message)) {
    return new ProviderError("unavailable", "The AI provider could not be reached.");
  }

  return new ProviderError(
    "invalid_response",
    "The AI provider returned an invalid structured response.",
  );
}
