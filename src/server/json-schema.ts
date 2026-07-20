import { z, type ZodType } from "zod";
import type { JsonSchema } from "@/server/providers";

type JsonObject = Record<string, unknown>;

function isJsonObject(value: unknown): value is JsonObject {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeAnyOfDiscriminators(branches: unknown[]) {
  const objectBranches = branches.filter(isJsonObject);
  if (objectBranches.length !== branches.length || objectBranches.length < 2) return branches;

  const propertyMaps = objectBranches.map((branch) =>
    isJsonObject(branch.properties) ? branch.properties : {},
  );
  const firstProperties = propertyMaps[0] ?? {};
  const candidates = Object.keys(firstProperties).filter((propertyName) => {
    const values = propertyMaps.map((properties) => {
      const property = properties[propertyName];
      return isJsonObject(property) ? property.const : undefined;
    });
    return values.every((value) => value !== undefined) && new Set(values).size > 1;
  });
  if (candidates.length <= 1) return branches;

  const primary = ["op", "responseType", "type"].find((name) => candidates.includes(name)) ?? candidates[0];
  const secondary = candidates.filter((name) => name !== primary);
  return objectBranches.map((branch, branchIndex) => {
    const properties = propertyMaps[branchIndex] ?? {};
    const nextProperties = { ...properties };
    for (const propertyName of secondary) {
      const value = (properties[propertyName] as JsonObject).const;
      nextProperties[propertyName] = {
        type: typeof value,
      };
    }
    return { ...branch, properties: nextProperties };
  });
}

function normalizeStructuredOutputsSubset(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeStructuredOutputsSubset);
  if (!value || typeof value !== "object") return value;

  const normalized = Object.fromEntries(
    Object.entries(value).map(([key, child]) => [
      key === "oneOf" ? "anyOf" : key,
      normalizeStructuredOutputsSubset(child),
    ]),
  );
  if (Array.isArray(normalized.anyOf)) {
    normalized.anyOf = normalizeAnyOfDiscriminators(normalized.anyOf);
  }
  return normalized;
}

export function strictJsonSchema(schema: ZodType): JsonSchema {
  const result = z.toJSONSchema(schema, {
    target: "draft-7",
    reused: "inline",
    unrepresentable: "any",
  }) as JsonSchema;
  delete result.$schema;
  // OpenAI and Groq Structured Outputs support nested `anyOf` unions but not
  // JSON Schema's equivalent `oneOf` keyword. Groq also requires an `anyOf`
  // to have a single unambiguous discriminator. Secondary literal fields are
  // represented by their primitive type in the provider-facing schema; the
  // runtime Zod schema still enforces their exact values and cross-field
  // combinations immediately after receipt.
  return normalizeStructuredOutputsSubset(result) as JsonSchema;
}
