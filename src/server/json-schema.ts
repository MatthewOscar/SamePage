import { z, type ZodType } from "zod";
import type { JsonSchema } from "@/server/providers";

function normalizeStructuredOutputsSubset(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeStructuredOutputsSubset);
  if (!value || typeof value !== "object") return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key === "oneOf" ? "anyOf" : key,
      normalizeStructuredOutputsSubset(child),
    ]),
  );
}

export function strictJsonSchema(schema: ZodType): JsonSchema {
  const result = z.toJSONSchema(schema, {
    target: "draft-7",
    reused: "inline",
    unrepresentable: "any",
  }) as JsonSchema;
  delete result.$schema;
  // OpenAI and Groq Structured Outputs support nested `anyOf` unions but not
  // JSON Schema's equivalent `oneOf` keyword. Zod emits `oneOf` for its
  // discriminated unions, so normalize only that representation detail.
  return normalizeStructuredOutputsSubset(result) as JsonSchema;
}
