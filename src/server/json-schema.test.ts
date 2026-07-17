import { describe, expect, it } from "vitest";
import { BatchTransformWireSchema, IngestWireSchema } from "@/domain/schemas";
import { strictJsonSchema } from "@/server/json-schema";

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
});
