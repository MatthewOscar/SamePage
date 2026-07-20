import Groq from "groq-sdk";
import { normalizeProviderError, ProviderError } from "./errors";
import type { StructuredProvider, StructuredRequest, StructuredResponse } from "./types";

export class GroqProvider implements StructuredProvider {
  readonly source = "live_groq" as const;
  readonly model: string;
  private readonly client: Groq;

  constructor(apiKey = process.env.GROQ_API_KEY, model = process.env.GROQ_MODEL) {
    if (!apiKey) throw new ProviderError("not_configured", "GROQ_API_KEY is not configured.");
    this.model = model || "openai/gpt-oss-120b";
    this.client = new Groq({ apiKey, timeout: 20_000, maxRetries: 0 });
  }

  async complete<T>(request: StructuredRequest): Promise<StructuredResponse<T>> {
    try {
      const completion = await this.client.chat.completions.create({
        model: this.model,
        messages: [
          { role: "system", content: request.system },
          { role: "user", content: request.prompt },
        ],
        reasoning_effort: "low",
        temperature: 0.1,
        max_completion_tokens: request.maxOutputTokens ?? 4_000,
        response_format: {
          type: "json_schema",
          json_schema: {
            name: request.name,
            description: request.description,
            schema: request.schema,
            strict: true,
          },
        },
      });

      const choice = completion.choices[0];
      if (choice?.finish_reason === "length") {
        throw new ProviderError(
          "incomplete",
          "The live AI provider reached its structured-output limit.",
        );
      }
      if (choice && choice.finish_reason !== "stop") {
        throw new ProviderError(
          "incomplete",
          "The live AI provider did not finish its structured output.",
        );
      }

      const content = choice?.message?.content;
      if (!content) throw new ProviderError("incomplete", "Groq returned no structured output.");

      return {
        data: JSON.parse(content) as T,
        source: this.source,
        model: this.model,
        requestId: completion.id ?? null,
        generatedAt: new Date().toISOString(),
      };
    } catch (error) {
      throw normalizeProviderError(error);
    }
  }
}
