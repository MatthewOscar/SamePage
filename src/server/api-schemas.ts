import { z } from "zod";
import { ProviderStudentProfileSchema, WorksheetSchema } from "@/domain/schemas";

export const IngestRequestSchema = z
  .object({
    sourceText: z.string().trim().min(40).max(20_000),
    title: z.string().trim().min(1).max(240),
    gradeLevel: z.number().int().min(1).max(12),
    subject: z.string().trim().min(1).max(120),
    sourceKind: z.enum(["paste", "pdf", "sample"]),
  })
  .strict();

export const GenerateRequestSchema = z
  .object({
    worksheet: WorksheetSchema,
    students: z.array(ProviderStudentProfileSchema).min(1).max(6).superRefine((students, context) => {
      const ids = students.map(({ id }) => id);
      if (new Set(ids).size !== ids.length) {
        context.addIssue({ code: "custom", message: "selected student IDs must be unique" });
      }
    }),
    mode: z.enum(["live", "recorded_fixture"]),
    workflowToken: z.string().max(2_000).nullable(),
  })
  .strict();

export type IngestRequest = z.infer<typeof IngestRequestSchema>;
export type GenerateRequest = z.infer<typeof GenerateRequestSchema>;
