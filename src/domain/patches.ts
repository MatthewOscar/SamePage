import {
  DEFAULT_WORKSHEET_LAYOUT,
  type AdaptedWorksheet,
  type ChangeRecord,
  type JsonValue,
  type PatchOperation,
  type PatchPlan,
  type ProviderProvenance,
  type ProviderStudentProfile,
  type ValidationIssue,
  type Worksheet,
  type WorksheetBlock,
  type WorksheetLayout,
} from "./types";
import {
  getAccommodation,
  hasValidationErrors,
  validateAdaptation,
  validatePatchPlan,
} from "./validation";

export interface PatchApplicationResult {
  worksheet: Worksheet;
  changes: ChangeRecord[];
}

export interface AdaptationOptions {
  provenance?: ProviderProvenance;
  generatedAt?: string;
  retryCount?: number;
  layout?: WorksheetLayout;
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function auditValue(value: unknown): JsonValue {
  return cloneJson(value) as JsonValue;
}

export function cloneWorksheet(source: Worksheet): Worksheet {
  return cloneJson(source);
}

function nextChangeId(worksheet: Worksheet, sequence: number): string {
  return `${worksheet.id}-change-${String(sequence).padStart(3, "0")}`;
}

function insertedWordBankId(
  worksheet: Worksheet,
  operationIndex: number,
): string {
  const existingIds = new Set(worksheet.blocks.map(({ id }) => id));
  const base = `${worksheet.id}-word-bank-${String(operationIndex + 1).padStart(
    3,
    "0",
  )}`;
  let candidate = base;
  let suffix = 2;
  while (existingIds.has(candidate)) {
    candidate = `${base}-${suffix++}`;
  }
  return candidate;
}

function textForBlock(block: WorksheetBlock): string {
  switch (block.type) {
    case "heading":
    case "passage":
    case "directions":
      return block.text;
    case "question":
      return block.prompt;
    case "word_bank":
      throw new Error("Word-bank text cannot be replaced");
  }
}

function withReplacementText(
  block: WorksheetBlock,
  text: string,
): WorksheetBlock {
  switch (block.type) {
    case "heading":
    case "passage":
    case "directions":
      return { ...block, text };
    case "question":
      return { ...block, prompt: text };
    case "word_bank":
      throw new Error("Word-bank text cannot be replaced");
  }
}

export class PatchPlanError extends Error {
  readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[]) {
    super(issues.map(({ message }) => message).join(" "));
    this.name = "PatchPlanError";
    this.issues = issues;
  }
}

/** Applies only the five closed patch operations and never mutates the source. */
export function applyPatchPlan(
  source: Worksheet,
  plan: PatchPlan,
  profile?: ProviderStudentProfile,
): PatchApplicationResult {
  const safetyIssues = validatePatchPlan(source, plan, profile);
  if (hasValidationErrors(safetyIssues)) {
    throw new PatchPlanError(safetyIssues);
  }

  const worksheet = cloneWorksheet(source);
  const changes: ChangeRecord[] = [];
  const record = (
    operation: PatchOperation,
    blockId: string | null,
    before: unknown,
    after: unknown,
  ) => {
    changes.push({
      id: nextChangeId(source, changes.length + 1),
      kind: operation.op,
      accommodationId: operation.accommodationId,
      blockId,
      before: auditValue(before),
      after: auditValue(after),
      rationale: operation.rationale,
    });
  };

  plan.operations.forEach((operation, operationIndex) => {
    switch (operation.op) {
      case "replace_text": {
        const index = worksheet.blocks.findIndex(
          ({ id }) => id === operation.blockId,
        );
        const current = worksheet.blocks[index];
        if (!current) throw new Error(`Missing block ${operation.blockId}`);
        const before = textForBlock(current);
        const replacement = withReplacementText(current, operation.text.trim());
        worksheet.blocks[index] = replacement;
        record(operation, current.id, before, textForBlock(replacement));
        break;
      }
      case "set_steps": {
        const index = worksheet.blocks.findIndex(
          ({ id }) => id === operation.blockId,
        );
        const current = worksheet.blocks[index];
        if (!current || current.type !== "directions") {
          throw new Error(`Missing directions block ${operation.blockId}`);
        }
        const steps = operation.steps.map((step) => step.trim());
        worksheet.blocks[index] = { ...current, steps };
        record(operation, current.id, current.steps, steps);
        break;
      }
      case "remove_question": {
        const index = worksheet.blocks.findIndex(
          ({ id }) => id === operation.blockId,
        );
        const current = worksheet.blocks[index];
        if (!current || current.type !== "question") {
          throw new Error(`Missing question block ${operation.blockId}`);
        }
        worksheet.blocks.splice(index, 1);
        record(operation, current.id, current, null);
        break;
      }
      case "set_starter": {
        const index = worksheet.blocks.findIndex(
          ({ id }) => id === operation.blockId,
        );
        const current = worksheet.blocks[index];
        if (!current || current.type !== "question") {
          throw new Error(`Missing question block ${operation.blockId}`);
        }
        const starter = operation.starter.trim();
        worksheet.blocks[index] = { ...current, starter };
        record(operation, current.id, current.starter, starter);
        break;
      }
      case "insert_word_bank": {
        const id = insertedWordBankId(worksheet, operationIndex);
        const wordBank: WorksheetBlock = {
          id,
          type: "word_bank",
          title: operation.title.trim(),
          words: operation.words.map((word) => word.trim()),
          questionIds: [...operation.questionIds],
          skillTags: ["vocabulary"],
        };
        let insertionIndex: number;
        if (operation.afterBlockId !== null) {
          insertionIndex =
            worksheet.blocks.findIndex(
              ({ id: blockId }) => blockId === operation.afterBlockId,
            ) + 1;
        } else {
          const firstScopedQuestion = worksheet.blocks.findIndex(
            ({ id: blockId }) => operation.questionIds.includes(blockId),
          );
          insertionIndex =
            firstScopedQuestion >= 0 ? firstScopedQuestion : worksheet.blocks.length;
        }
        worksheet.blocks.splice(insertionIndex, 0, wordBank);
        record(operation, id, null, wordBank);
        break;
      }
    }
  });

  const remainingQuestionIds = new Set(
    worksheet.blocks
      .filter((block) => block.type === "question")
      .map(({ id }) => id),
  );
  worksheet.blocks = worksheet.blocks.map((block) =>
    block.type === "word_bank"
      ? {
          ...block,
          questionIds: block.questionIds.filter((id) =>
            remainingQuestionIds.has(id),
          ),
        }
      : block,
  );

  let nextNumber = 1;
  worksheet.blocks = worksheet.blocks.map((block) => {
    if (block.type !== "question") return block;
    const number = nextNumber++;
    if (block.number === number) return block;
    const renumbered = { ...block, number };
    changes.push({
      id: nextChangeId(source, changes.length + 1),
      kind: "renumber",
      accommodationId: "reduced_items",
      blockId: block.id,
      before: block.number,
      after: number,
      rationale: "Question numbers are maintained by SamePage after removal.",
    });
    return renumbered;
  });

  if (plan.operations.length > 0) {
    worksheet.revision = source.revision + 1;
  }
  return { worksheet, changes };
}

export const applyPatches = applyPatchPlan;

function defaultProvenance(generatedAt: string): ProviderProvenance {
  return {
    provider: "deterministic",
    model: null,
    requestId: null,
    generatedAt,
    latencyMs: null,
  };
}

function selectedLayout(
  profile: ProviderStudentProfile,
  override?: WorksheetLayout,
): WorksheetLayout {
  if (override) return cloneJson(override);
  const enlarged = getAccommodation(profile, "enlarged_format");
  if (enlarged?.id !== "enlarged_format" || !enlarged.enabled) {
    return cloneJson(DEFAULT_WORKSHEET_LAYOUT);
  }
  return {
    ...DEFAULT_WORKSHEET_LAYOUT,
    fontSizePt: Math.max(enlarged.params.fontSizePt ?? 16, 16),
    lineHeight: enlarged.params.lineHeight ?? 1.5,
    answerSpaceLines: Math.max(DEFAULT_WORKSHEET_LAYOUT.answerSpaceLines, 4),
  };
}

function targetGrade(profile: ProviderStudentProfile, source: Worksheet): number {
  const simplified = getAccommodation(profile, "simplified_language");
  return simplified?.id === "simplified_language" &&
    simplified.enabled &&
    simplified.params.targetGrade !== null
    ? simplified.params.targetGrade
    : source.gradeLevel;
}

export async function applyAdaptationPlan(
  source: Worksheet,
  profile: ProviderStudentProfile,
  plan: PatchPlan,
  options: AdaptationOptions = {},
): Promise<AdaptedWorksheet> {
  const application = applyPatchPlan(source, plan, profile);
  const generatedAt = options.generatedAt ?? new Date().toISOString();
  const layout = selectedLayout(profile, options.layout);
  const changes = [...application.changes];
  const enlarged = getAccommodation(profile, "enlarged_format");

  if (enlarged?.id === "enlarged_format" && enlarged.enabled) {
    changes.push({
      id: nextChangeId(source, changes.length + 1),
      kind: "restyle",
      accommodationId: "enlarged_format",
      blockId: null,
      before: auditValue(DEFAULT_WORKSHEET_LAYOUT),
      after: auditValue(layout),
      rationale: "Worksheet layout enlarged without rewriting lesson content.",
    });
    if (plan.operations.length === 0) {
      application.worksheet.revision = source.revision + 1;
    }
  }

  const adapted: AdaptedWorksheet = {
    id: `${source.id}-for-${profile.id}`,
    studentId: profile.id,
    sourceHash: source.sourceHash,
    worksheet: application.worksheet,
    changes,
    issues: [],
    sourceGrade: source.gradeLevel,
    targetGrade: targetGrade(profile, source),
    retryCount: options.retryCount ?? 0,
    status: "validating",
    approval: { status: "pending", decidedAt: null, decidedBy: null },
    provenance: options.provenance ?? defaultProvenance(generatedAt),
    layout,
  };

  const safetyWarnings = validatePatchPlan(source, plan, profile).filter(
    ({ severity }) => severity === "warning",
  );
  adapted.issues = [
    ...safetyWarnings,
    ...(await validateAdaptation(source, adapted, profile)),
  ];
  adapted.status = hasValidationErrors(adapted.issues) ? "needs_review" : "ready";
  return adapted;
}

export async function createEnlargedAdaptation(
  source: Worksheet,
  profile: ProviderStudentProfile,
  options: AdaptationOptions = {},
): Promise<AdaptedWorksheet> {
  const enlarged = getAccommodation(profile, "enlarged_format");
  if (enlarged?.id !== "enlarged_format" || !enlarged.enabled) {
    throw new Error("createEnlargedAdaptation requires enlarged_format to be enabled");
  }
  return applyAdaptationPlan(
    source,
    profile,
    { studentId: profile.id, operations: [], summary: "Layout-only adaptation" },
    options,
  );
}
