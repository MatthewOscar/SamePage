import { describe, expect, it } from "vitest";
import { BatchTransformWireSchema, IngestWireSchema } from "@/domain/schemas";
import { strictJsonSchema } from "@/server/json-schema";

function differingConstProperties(value: unknown): string[][] {
  if (Array.isArray(value)) return value.flatMap(differingConstProperties);
  if (!value || typeof value !== "object") return [];
  const object = value as Record<string, unknown>;
  const current = Array.isArray(object.anyOf)
    ? [Object.keys(((object.anyOf[0] as Record<string, unknown>)?.properties ?? {}) as Record<string, unknown>).filter((key) => {
        const values = object.anyOf as Array<{ properties?: Record<string, { const?: unknown }> }>;
        const constants = values.map((branch) => branch.properties?.[key]?.const);
        return constants.every((constant) => constant !== undefined) && new Set(constants).size > 1;
      })]
    : [];
  return [...current, ...Object.values(object).flatMap(differingConstProperties)];
}

describe("strictJsonSchema", () => {
  it.each([IngestWireSchema, BatchTransformWireSchema])(
    "uses the shared Structured Outputs subset",
    (schema) => {
      const serialized = JSON.stringify(strictJsonSchema(schema));
      expect(serialized).not.toContain('"oneOf"');
      expect(serialized).toContain('"anyOf"');
      expect(serialized).toContain('"additionalProperties":false');
    },
  );

  it("leaves at most one differing const discriminator in every anyOf", () => {
    const schema = strictJsonSchema(BatchTransformWireSchema);
    expect(differingConstProperties(schema).every((properties) => properties.length <= 1)).toBe(true);
    expect(JSON.stringify(schema)).toContain('"accommodationId":{"type":"string"}');
  });
});
