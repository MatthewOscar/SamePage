import {
  IngestWireSchema,
  type IngestWireResult,
} from "@/domain/schemas";
import { parseWorksheetText, worksheetFromIngestWire } from "@/domain/parser";
import type { ProviderProvenance, Worksheet } from "@/domain/types";
import type { IngestRequest } from "@/server/api-schemas";
import { strictJsonSchema } from "@/server/json-schema";
import { buildIngestPrompt, INGEST_SYSTEM_PROMPT } from "@/server/prompts";
import { createStructuredProvider, type StructuredResponse } from "@/server/providers";

export interface IngestServiceResult {
  worksheet: Worksheet;
  provenance: ProviderProvenance;
  fallbackReason: string | null;
}

function providerName(source: StructuredResponse["source"]): ProviderProvenance["provider"] {
  if (source === "live_groq") return "groq";
  if (source === "live_openai") return "openai";
  return "codex";
}

function deterministicProvenance(startedAt: number): ProviderProvenance {
  return {
    provider: "deterministic",
    model: "SamePage parser v1",
    requestId: null,
    generatedAt: new Date().toISOString(),
    latencyMs: Date.now() - startedAt,
  };
}

export async function ingestWorksheet(
  input: IngestRequest,
  options: { allowDeterministic: boolean },
): Promise<IngestServiceResult> {
  const startedAt = Date.now();
  const provider = createStructuredProvider();

  if (provider) {
    try {
      const response = await provider.complete<IngestWireResult>({
        name: "samepage_worksheet_ingest",
        description: "An ordered, lossless worksheet block representation.",
        system: INGEST_SYSTEM_PROMPT,
        prompt: buildIngestPrompt(input),
        schema: strictJsonSchema(IngestWireSchema),
        maxOutputTokens: 3_000,
      });
      const wire = IngestWireSchema.parse(response.data);
      const worksheet = await worksheetFromIngestWire(wire, {
        title: input.title,
        gradeLevel: input.gradeLevel,
        subject: input.subject,
        sourceText: input.sourceText,
      });
      return {
        worksheet,
        provenance: {
          provider: providerName(response.source),
          model: response.model,
          requestId: response.requestId,
          generatedAt: response.generatedAt,
          latencyMs: Date.now() - startedAt,
        },
        fallbackReason: null,
      };
    } catch (error) {
      if (!options.allowDeterministic) throw error;
      const worksheet = await parseWorksheetText(input.sourceText, input);
      return {
        worksheet,
        provenance: deterministicProvenance(startedAt),
        fallbackReason: error instanceof Error ? error.message : "Live parsing was unavailable.",
      };
    }
  }

  if (!options.allowDeterministic) {
    throw new Error("A live AI provider is not configured for custom worksheets.");
  }

  return {
    worksheet: await parseWorksheetText(input.sourceText, input),
    provenance: deterministicProvenance(startedAt),
    fallbackReason: null,
  };
}
