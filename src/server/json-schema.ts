import { z, type ZodType } from "zod";
import type { JsonSchema } from "@/server/providers";

export function strictJsonSchema(schema: ZodType): JsonSchema {
  const result = z.toJSONSchema(schema, {
    target: "draft-7",
    reused: "inline",
    unrepresentable: "any",
  }) as JsonSchema;
  delete result.$schema;
  return result;
}
