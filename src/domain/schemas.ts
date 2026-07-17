import { z } from "zod";

import { ACCOMMODATION_IDS, type JsonValue } from "./types";

const IdSchema = z.string().min(1).max(160).refine((value) => value.trim() === value, "IDs cannot have surrounding whitespace");
const NonEmptyTextSchema = z.string().min(1).refine((value) => value.trim().length > 0, "Text cannot be blank");
const NullableTextSchema = NonEmptyTextSchema.nullable();
const RationaleSchema = NonEmptyTextSchema.max(240);
const GradeLevelSchema = z.number().int().min(1).max(12);
const SkillTagsSchema = z.array(z.string().min(1).max(80).refine((value) => value.trim() === value, "Skill tags cannot have surrounding whitespace")).max(12);

export const AccommodationIdSchema = z.enum(ACCOMMODATION_IDS);

const SimplifiedLanguageSchema = z
  .object({
    id: z.literal("simplified_language"),
    enabled: z.boolean(),
    params: z
      .object({ targetGrade: GradeLevelSchema.nullable() })
      .strict(),
  })
  .strict();

const ChunkedDirectionsSchema = z
  .object({
    id: z.literal("chunked_directions"),
    enabled: z.boolean(),
    params: z
      .object({ maxWordsPerStep: z.number().int().min(3).max(40).nullable() })
      .strict(),
  })
  .strict();

const ReducedItemsSchema = z
  .object({
    id: z.literal("reduced_items"),
    enabled: z.boolean(),
    params: z
      .object({ targetItemCount: z.number().int().min(1).max(100).nullable() })
      .strict(),
  })
  .strict();

const SentenceStartersSchema = z
  .object({
    id: z.literal("sentence_starters"),
    enabled: z.boolean(),
    params: z.object({ style: z.enum(["brief", "guided"]).nullable() }).strict(),
  })
  .strict();

const KeyVocabSupportSchema = z
  .object({
    id: z.literal("key_vocab_support"),
    enabled: z.boolean(),
    params: z
      .object({ maxTerms: z.number().int().min(3).max(6).nullable() })
      .strict(),
  })
  .strict();

const EnlargedFormatSchema = z
  .object({
    id: z.literal("enlarged_format"),
    enabled: z.boolean(),
    params: z
      .object({
        fontSizePt: z.number().min(12).max(32).nullable(),
        lineHeight: z.number().min(1).max(3).nullable(),
      })
      .strict(),
  })
  .strict();

export const AccommodationSchema = z.discriminatedUnion("id", [
  SimplifiedLanguageSchema,
  ChunkedDirectionsSchema,
  ReducedItemsSchema,
  SentenceStartersSchema,
  KeyVocabSupportSchema,
  EnlargedFormatSchema,
]);

function requireAllAccommodationIds(
  values: Array<{ id: string }>,
  context: z.RefinementCtx,
) {
  const ids = values.map(({ id }) => id);
  const uniqueIds = new Set(ids);
  if (
    ids.length !== ACCOMMODATION_IDS.length ||
    uniqueIds.size !== ACCOMMODATION_IDS.length ||
    ACCOMMODATION_IDS.some((id) => !uniqueIds.has(id))
  ) {
    context.addIssue({
      code: "custom",
      message: "accommodations must contain each supported accommodation exactly once",
    });
  }
}

export const AccommodationListSchema = z
  .array(AccommodationSchema)
  .length(ACCOMMODATION_IDS.length)
  .superRefine(requireAllAccommodationIds);

const EnabledAccommodationListSchema = z
  .array(AccommodationSchema)
  .max(ACCOMMODATION_IDS.length)
  .superRefine((values, context) => {
    const ids = values.map(({ id }) => id);
    if (new Set(ids).size !== ids.length) {
      context.addIssue({ code: "custom", message: "provider accommodations must have unique IDs" });
    }
    if (values.some(({ enabled }) => !enabled)) {
      context.addIssue({ code: "custom", message: "provider accommodations must include enabled supports only" });
    }
  });

export const StudentProfileSchema = z
  .object({
    id: IdSchema,
    displayName: NonEmptyTextSchema.max(120),
    gradeLevel: GradeLevelSchema,
    accommodations: AccommodationListSchema,
    notes: NullableTextSchema,
  })
  .strict();

export const ProviderStudentProfileSchema = z
  .object({
    id: IdSchema,
    gradeLevel: GradeLevelSchema,
    accommodations: EnabledAccommodationListSchema,
  })
  .strict();

export const HeadingBlockSchema = z
  .object({
    id: IdSchema,
    type: z.literal("heading"),
    skillTags: SkillTagsSchema,
    level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    text: NonEmptyTextSchema,
  })
  .strict();

export const PassageBlockSchema = z
  .object({
    id: IdSchema,
    type: z.literal("passage"),
    skillTags: SkillTagsSchema,
    title: NullableTextSchema,
    text: NonEmptyTextSchema,
  })
  .strict();

export const DirectionsBlockSchema = z
  .object({
    id: IdSchema,
    type: z.literal("directions"),
    skillTags: SkillTagsSchema,
    text: NonEmptyTextSchema,
    steps: z.array(NonEmptyTextSchema).max(30),
  })
  .strict();

export const QuestionBlockSchema = z
  .object({
    id: IdSchema,
    type: z.literal("question"),
    skillTags: SkillTagsSchema,
    number: z.number().int().positive(),
    prompt: NonEmptyTextSchema,
    responseType: z.enum(["short_text", "multiple_choice"]),
    choices: z.array(NonEmptyTextSchema).min(2).max(8).nullable(),
    starter: NullableTextSchema,
  })
  .strict()
  .superRefine((question, context) => {
    if (question.responseType === "multiple_choice" && question.choices === null) {
      context.addIssue({
        code: "custom",
        path: ["choices"],
        message: "multiple-choice questions require choices",
      });
    }
    if (question.responseType === "short_text" && question.choices !== null) {
      context.addIssue({
        code: "custom",
        path: ["choices"],
        message: "short-text questions must use null choices",
      });
    }
  });

export const WordBankBlockSchema = z
  .object({
    id: IdSchema,
    type: z.literal("word_bank"),
    skillTags: SkillTagsSchema,
    title: NonEmptyTextSchema,
    words: z.array(NonEmptyTextSchema).min(1).max(30),
    questionIds: z.array(IdSchema).max(100),
  })
  .strict();

export const WorksheetBlockSchema = z.union([
  HeadingBlockSchema,
  PassageBlockSchema,
  DirectionsBlockSchema,
  QuestionBlockSchema,
  WordBankBlockSchema,
]);

export const WorksheetSchema = z
  .object({
    id: IdSchema,
    title: NonEmptyTextSchema.max(240),
    gradeLevel: GradeLevelSchema,
    subject: NonEmptyTextSchema.max(120),
    revision: z.number().int().positive(),
    sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
    blocks: z.array(WorksheetBlockSchema).min(1).max(200),
  })
  .strict();

export const ReplaceTextOperationSchema = z
  .object({
    op: z.literal("replace_text"),
    accommodationId: z.literal("simplified_language"),
    blockId: IdSchema,
    text: NonEmptyTextSchema,
    rationale: RationaleSchema,
  })
  .strict();

export const SetStepsOperationSchema = z
  .object({
    op: z.literal("set_steps"),
    accommodationId: z.literal("chunked_directions"),
    blockId: IdSchema,
    steps: z.array(NonEmptyTextSchema).min(2).max(30),
    rationale: RationaleSchema,
  })
  .strict();

export const RemoveQuestionOperationSchema = z
  .object({
    op: z.literal("remove_question"),
    accommodationId: z.literal("reduced_items"),
    blockId: IdSchema,
    rationale: RationaleSchema,
  })
  .strict();

export const SetStarterOperationSchema = z
  .object({
    op: z.literal("set_starter"),
    accommodationId: z.literal("sentence_starters"),
    blockId: IdSchema,
    starter: NonEmptyTextSchema.max(300),
    rationale: RationaleSchema,
  })
  .strict();

export const InsertWordBankOperationSchema = z
  .object({
    op: z.literal("insert_word_bank"),
    accommodationId: z.literal("key_vocab_support"),
    afterBlockId: IdSchema.nullable(),
    title: NonEmptyTextSchema.max(120),
    words: z.array(NonEmptyTextSchema.max(120)).min(3).max(6),
    questionIds: z.array(IdSchema).min(1).max(100),
    rationale: RationaleSchema,
  })
  .strict();

export const PatchOperationSchema = z.discriminatedUnion("op", [
  ReplaceTextOperationSchema,
  SetStepsOperationSchema,
  RemoveQuestionOperationSchema,
  SetStarterOperationSchema,
  InsertWordBankOperationSchema,
]);

export const PatchPlanSchema = z
  .object({
    studentId: IdSchema,
    operations: z.array(PatchOperationSchema).max(300),
    summary: NullableTextSchema,
  })
  .strict();

export const JsonValueSchema: z.ZodType<JsonValue> = z.lazy(() =>
  z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(JsonValueSchema),
    z.record(z.string(), JsonValueSchema),
  ]),
);

export const ChangeRecordSchema = z
  .object({
    id: IdSchema,
    kind: z.enum([
      "replace_text",
      "set_steps",
      "remove_question",
      "set_starter",
      "insert_word_bank",
      "renumber",
      "restyle",
    ]),
    accommodationId: AccommodationIdSchema,
    blockId: IdSchema.nullable(),
    before: JsonValueSchema,
    after: JsonValueSchema,
    rationale: NullableTextSchema,
  })
  .strict();

export const ValidationIssueSchema = z
  .object({
    code: z.string().trim().min(1).max(120),
    severity: z.enum(["error", "warning"]),
    message: NonEmptyTextSchema,
    accommodationId: AccommodationIdSchema.nullable(),
    blockId: IdSchema.nullable(),
  })
  .strict();

export const ProviderProvenanceSchema = z
  .object({
    provider: z.enum([
      "openai",
      "groq",
      "codex",
      "deterministic",
      "recorded_fixture",
      "mock",
    ]),
    model: NullableTextSchema,
    requestId: NullableTextSchema,
    generatedAt: z.string().datetime(),
    latencyMs: z.number().nonnegative().nullable(),
  })
  .strict();

export const WorksheetLayoutSchema = z
  .object({
    fontSizePt: z.number().min(8).max(32),
    lineHeight: z.number().min(1).max(3),
    pageMarginIn: z.number().min(0.25).max(2),
    answerSpaceLines: z.number().int().min(1).max(12),
  })
  .strict();

export const ApprovalStateSchema = z
  .object({
    status: z.enum(["pending", "approved", "rejected"]),
    decidedAt: z.string().datetime().nullable(),
    decidedBy: NullableTextSchema,
  })
  .strict();

export const GenerationStatusSchema = z.enum([
  "pending",
  "queued",
  "generating",
  "retrying",
  "validating",
  "ready",
  "needs_review",
  "failed",
]);

export const AdaptedWorksheetSchema = z
  .object({
    id: IdSchema,
    studentId: IdSchema,
    sourceHash: z.string().regex(/^[a-f0-9]{64}$/),
    worksheet: WorksheetSchema,
    changes: z.array(ChangeRecordSchema),
    issues: z.array(ValidationIssueSchema),
    sourceGrade: GradeLevelSchema,
    targetGrade: GradeLevelSchema,
    retryCount: z.number().int().nonnegative(),
    status: GenerationStatusSchema,
    approval: ApprovalStateSchema,
    provenance: ProviderProvenanceSchema,
    layout: WorksheetLayoutSchema,
  })
  .strict();

/* Provider wire formats intentionally omit all code-owned block identifiers. */
const IngestHeadingWireSchema = z
  .object({
    type: z.literal("heading"),
    level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    text: NonEmptyTextSchema,
    skillTags: SkillTagsSchema,
  })
  .strict();

const IngestPassageWireSchema = z
  .object({
    type: z.literal("passage"),
    title: NullableTextSchema,
    text: NonEmptyTextSchema,
    skillTags: SkillTagsSchema,
  })
  .strict();

const IngestDirectionsWireSchema = z
  .object({
    type: z.literal("directions"),
    text: NonEmptyTextSchema,
    steps: z.array(NonEmptyTextSchema).max(30),
    skillTags: SkillTagsSchema,
  })
  .strict();

const IngestShortTextQuestionWireSchema = z
  .object({
    type: z.literal("question"),
    number: z.number().int().positive().nullable(),
    prompt: NonEmptyTextSchema,
    responseType: z.literal("short_text"),
    choices: z.null(),
    starter: NullableTextSchema,
    skillTags: SkillTagsSchema,
  })
  .strict();

const IngestMultipleChoiceQuestionWireSchema = z
  .object({
    type: z.literal("question"),
    number: z.number().int().positive().nullable(),
    prompt: NonEmptyTextSchema,
    responseType: z.literal("multiple_choice"),
    choices: z.array(NonEmptyTextSchema).min(2).max(8),
    starter: z.null(),
    skillTags: SkillTagsSchema,
  })
  .strict();

const IngestQuestionWireSchema = z.discriminatedUnion("responseType", [
  IngestShortTextQuestionWireSchema,
  IngestMultipleChoiceQuestionWireSchema,
]);

const IngestWordBankWireSchema = z
  .object({
    type: z.literal("word_bank"),
    title: NonEmptyTextSchema,
    words: z.array(NonEmptyTextSchema).min(1).max(30),
    questionNumbers: z.array(z.number().int().positive()).max(100),
    skillTags: SkillTagsSchema,
  })
  .strict();

export const IngestWireBlockSchema = z.union([
  IngestHeadingWireSchema,
  IngestPassageWireSchema,
  IngestDirectionsWireSchema,
  IngestQuestionWireSchema,
  IngestWordBankWireSchema,
]);

export const IngestWireSchema = z
  .object({
    title: NonEmptyTextSchema.max(240),
    gradeLevel: GradeLevelSchema,
    subject: NonEmptyTextSchema.max(120),
    blocks: z.array(IngestWireBlockSchema).min(1).max(200),
  })
  .strict();

export const BatchTransformWireSchema = z
  .object({
    plans: z.array(PatchPlanSchema).min(1).max(40),
  })
  .strict();

export type IngestWireResult = z.infer<typeof IngestWireSchema>;
export type BatchTransformWireResult = z.infer<
  typeof BatchTransformWireSchema
>;
