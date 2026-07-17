export type JsonSchema = Record<string, unknown>;

export type ProviderSource = "live_groq" | "live_openai" | "live_codex";

export interface StructuredRequest {
  name: string;
  description: string;
  system: string;
  prompt: string;
  schema: JsonSchema;
  maxOutputTokens?: number;
}

export interface StructuredResponse<T = unknown> {
  data: T;
  source: ProviderSource;
  model: string;
  requestId: string | null;
  generatedAt: string;
}

export interface StructuredProvider {
  readonly source: ProviderSource;
  readonly model: string;
  complete<T = unknown>(request: StructuredRequest): Promise<StructuredResponse<T>>;
}

export interface RuntimeInfo {
  provider: "groq" | "openai" | "codex";
  model: string;
  mode: "live" | "local";
  configured: boolean;
  recordedFixtureAvailable: boolean;
  customWorkflowsEnabled: boolean;
  configurationError: string | null;
}
