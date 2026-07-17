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
import { ProviderError } from "@/server/providers";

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

function coverageTokens(value: string) {
  return value.toLowerCase().match(/[a-z0-9]+(?:'[a-z0-9]+)?/g) ?? [];
}

function wireCoverageText(wire: IngestWireResult) {
  const pieces = [wire.title, `Grade ${wire.gradeLevel}`, `Subject ${wire.subject}`];
  let questionsStarted = false;
  for (const block of wire.blocks) {
    switch (block.type) {
      case "heading":
        if (block.text !== wire.title) pieces.push(block.text);
        break;
      case "passage":
        pieces.push("Passage", block.title ?? "", block.text);
        break;
      case "directions":
        pieces.push("Directions", block.text, block.steps.join(" "));
        break;
      case "question":
        if (!questionsStarted) {
          pieces.push("Questions");
          questionsStarted = true;
        }
        pieces.push(
          `${block.number ?? ""}`,
          block.prompt,
          (block.choices ?? []).map((choice, index) => `${String.fromCharCode(65 + index)} ${choice}`).join(" "),
          block.starter ?? "",
        );
        break;
      case "word_bank":
        pieces.push("Word Bank", block.title, block.words.join(" "));
        break;
    }
  }
  return pieces.join(" ");
}

function hasOrderedSourceCoverage(sourceText: string, wire: IngestWireResult) {
  const source = coverageTokens(sourceText);
  const candidate = coverageTokens(wireCoverageText(wire));
  let cursor = 0;
  for (const token of source) {
    while (cursor < candidate.length && candidate[cursor] !== token) cursor += 1;
    if (cursor >= candidate.length) return false;
    cursor += 1;
  }
  return true;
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
      if (!hasOrderedSourceCoverage(input.sourceText, wire)) {
        throw new ProviderError("invalid_response", "The provider omitted or reordered source worksheet text.");
      }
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
