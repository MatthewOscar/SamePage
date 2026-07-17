import {
  BatchTransformWireSchema,
  type BatchTransformWireResult,
} from "@/domain/schemas";
import type { ProviderStudentProfile, ValidationIssue, Worksheet } from "@/domain/types";
import { strictJsonSchema } from "@/server/json-schema";
import { buildTransformPrompt, TRANSFORM_SYSTEM_PROMPT } from "@/server/prompts";
import {
  createStructuredProvider,
  type StructuredProvider,
  type StructuredResponse,
} from "@/server/providers";

export interface BatchPlanResponse {
  wire: BatchTransformWireResult;
  response: StructuredResponse<BatchTransformWireResult>;
}

export async function requestBatchPlans(input: {
  worksheet: Worksheet;
  students: ProviderStudentProfile[];
  validatorFeedback?: Record<string, ValidationIssue[]>;
  provider?: StructuredProvider;
}): Promise<BatchPlanResponse> {
  const provider = input.provider ?? createStructuredProvider();
  if (!provider) throw new Error("A live AI provider is not configured.");

  const response = await provider.complete<BatchTransformWireResult>({
    name: "samepage_batch_adaptation_plan",
    description: "Bounded patch plans for anonymous student accommodation profiles.",
    system: TRANSFORM_SYSTEM_PROMPT,
    prompt: buildTransformPrompt({
      worksheet: input.worksheet,
      students: input.students,
      validatorFeedback: input.validatorFeedback,
    }),
    schema: strictJsonSchema(BatchTransformWireSchema),
    maxOutputTokens: 5_500,
  });

  return {
    wire: BatchTransformWireSchema.parse(response.data),
    response,
  };
}
