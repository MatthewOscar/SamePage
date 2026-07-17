import OpenAI from "openai";
import { normalizeProviderError, ProviderError } from "./errors";
import type { StructuredProvider, StructuredRequest, StructuredResponse } from "./types";

export class OpenAIProvider implements StructuredProvider {
  readonly source = "live_openai" as const;
  readonly model: string;
  private readonly client: OpenAI;

  constructor(apiKey = process.env.OPENAI_API_KEY, model = process.env.OPENAI_MODEL) {
    if (!apiKey) throw new ProviderError("not_configured", "OPENAI_API_KEY is not configured.");
    this.model = model || "gpt-5.6";
    this.client = new OpenAI({ apiKey, timeout: 20_000, maxRetries: 0 });
  }

  async complete<T>(request: StructuredRequest): Promise<StructuredResponse<T>> {
    try {
      const response = await this.client.responses.create({
        model: this.model,
        store: false,
        max_output_tokens: request.maxOutputTokens ?? 4_000,
        input: [
          { role: "system", content: request.system },
          { role: "user", content: request.prompt },
        ],
        text: {
          format: {
            type: "json_schema",
            name: request.name,
            description: request.description,
            schema: request.schema,
            strict: true,
          },
        },
      });

      if (response.status === "incomplete") {
        throw new ProviderError("incomplete", "OpenAI returned an incomplete structured response.");
      }
      if (!response.output_text) {
        throw new ProviderError("refusal", "OpenAI did not return worksheet output.");
      }

      return {
        data: JSON.parse(response.output_text) as T,
        source: this.source,
        model: this.model,
        requestId: response.id ?? null,
        generatedAt: new Date().toISOString(),
      };
    } catch (error) {
      throw normalizeProviderError(error);
    }
  }
}
