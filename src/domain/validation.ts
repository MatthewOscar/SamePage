import { studentFacingContentHash } from "./hash";
import type {
  Accommodation,
  AccommodationId,
  AdaptedWorksheet,
  PatchOperation,
  PatchPlan,
  ProviderStudentProfile,
  QuestionBlock,
  ValidationIssue,
  Worksheet,
  WorksheetBlock,
} from "./types";

function issue(
  code: string,
  message: string,
  options: {
    severity?: "error" | "warning";
    accommodationId?: AccommodationId | null;
    blockId?: string | null;
  } = {},
): ValidationIssue {
  return {
    code,
    severity: options.severity ?? "error",
    message,
    accommodationId: options.accommodationId ?? null,
    blockId: options.blockId ?? null,
  };
}

export function enabledAccommodations(
  profile: ProviderStudentProfile,
): Accommodation[] {
  return profile.accommodations.filter((accommodation) => accommodation.enabled);
}

export function getAccommodation(
  profile: ProviderStudentProfile,
  id: AccommodationId,
): Accommodation | undefined {
  return profile.accommodations.find(
    (accommodation) => accommodation.id === id,
  );
}

function questionBlocks(worksheet: Worksheet): QuestionBlock[] {
  return worksheet.blocks.filter(
    (block): block is QuestionBlock => block.type === "question",
  );
}

function blockText(block: WorksheetBlock): string {
  switch (block.type) {
    case "heading":
    case "passage":
      return block.text;
    case "directions":
      return [block.text, ...block.steps].join(" ");
    case "question":
      return block.prompt;
    case "word_bank":
      return block.words.join(" ");
  }
}

function worksheetReadingText(worksheet: Worksheet): string {
  return worksheet.blocks
    .filter((block) => block.type !== "heading" && block.type !== "word_bank")
    .map(blockText)
    .join(" ");
}

function countSyllables(word: string): number {
  const cleaned = word.toLowerCase().replace(/[^a-z]/g, "");
  if (cleaned.length <= 3) return cleaned ? 1 : 0;

  const withoutSilentE = cleaned
    .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "")
    .replace(/^y/, "");
  return Math.max(1, withoutSilentE.match(/[aeiouy]{1,2}/g)?.length ?? 1);
}

/** Deterministic Flesch–Kincaid grade estimate used as a guardrail. */
export function estimateReadingGrade(text: string): number {
  const words = text.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) ?? [];
  if (words.length === 0) return 0;
  const sentences = Math.max(1, text.match(/[.!?]+(?:\s|$)/g)?.length ?? 1);
  const syllables = words.reduce((sum, word) => sum + countSyllables(word), 0);
  return Math.max(
    0,
    0.39 * (words.length / sentences) +
      11.8 * (syllables / words.length) -
      15.59,
  );
}

export function validateWorksheetStructure(
  worksheet: Worksheet,
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const ids = worksheet.blocks.map((block) => block.id);
  const idSet = new Set(ids);
  if (ids.length !== idSet.size) {
    issues.push(
      issue("duplicate_block_id", "Every worksheet block must have a unique ID."),
    );
  }

  const questions = questionBlocks(worksheet);
  if (questions.length === 0) {
    issues.push(issue("no_questions", "A worksheet must contain at least one question."));
  }
  questions.forEach((question, index) => {
    if (question.number !== index + 1) {
      issues.push(
        issue(
          "question_number_sequence",
          "Question numbers must be contiguous and start at 1.",
          { blockId: question.id },
        ),
      );
    }
  });

  for (const block of worksheet.blocks) {
    if (block.type !== "word_bank") continue;
    for (const questionId of block.questionIds) {
      const target = worksheet.blocks.find(({ id }) => id === questionId);
      if (target?.type !== "question") {
        issues.push(
          issue(
            "invalid_word_bank_reference",
            `Word bank references missing question ${questionId}.`,
            { accommodationId: "key_vocab_support", blockId: block.id },
          ),
        );
      }
    }
  }

  return issues;
}

function operationTargetId(operation: PatchOperation): string | null {
  return operation.op === "insert_word_bank"
    ? operation.afterBlockId
    : operation.blockId;
}

export function validatePatchPlan(
  source: Worksheet,
  plan: PatchPlan,
  profile?: ProviderStudentProfile,
): ValidationIssue[] {
  const issues = validateWorksheetStructure(source);
  const blocksById = new Map(source.blocks.map((block) => [block.id, block]));
  const questions = questionBlocks(source);
  const seenMutations = new Set<string>();

  if (profile && plan.studentId !== profile.id) {
    issues.push(
      issue(
        "student_mismatch",
        "Patch plan studentId does not match the selected student profile.",
      ),
    );
  }

  for (const operation of plan.operations) {
    if (
      operation.rationale !== null &&
      operation.rationale.trim().split(/\s+/).filter(Boolean).length > 20
    ) {
      issues.push(
        issue("rationale_too_long", "Patch rationales must contain 20 words or fewer.", {
          accommodationId: operation.accommodationId,
          blockId: operationTargetId(operation),
        }),
      );
    }
    if (profile) {
      const accommodation = getAccommodation(profile, operation.accommodationId);
      if (!accommodation?.enabled) {
        issues.push(
          issue(
            "disabled_accommodation_operation",
            `Patch ${operation.op} is not allowed for a disabled accommodation.`,
            { accommodationId: operation.accommodationId },
          ),
        );
      }
    }

    const targetId = operationTargetId(operation);
    if (targetId !== null && !blocksById.has(targetId)) {
      issues.push(
        issue("unknown_patch_target", `Patch target ${targetId} does not exist.`, {
          accommodationId: operation.accommodationId,
          blockId: targetId,
        }),
      );
      continue;
    }

    if (operation.op !== "insert_word_bank") {
      const key = `${operation.op}:${operation.blockId}`;
      if (seenMutations.has(key)) {
        issues.push(
          issue("duplicate_patch", `Patch ${key} appears more than once.`, {
            accommodationId: operation.accommodationId,
            blockId: operation.blockId,
          }),
        );
      }
      seenMutations.add(key);
    }

    const target = targetId === null ? undefined : blocksById.get(targetId);
    switch (operation.op) {
      case "replace_text":
        if (!target || target.type === "word_bank") {
          issues.push(
            issue(
              "replace_text_target_type",
              "replace_text can target a heading, passage, directions, or question block.",
              {
                accommodationId: operation.accommodationId,
                blockId: operation.blockId,
              },
            ),
          );
        }
        if (!operation.text.trim()) {
          issues.push(
            issue("empty_replacement", "Replacement text cannot be empty.", {
              accommodationId: operation.accommodationId,
              blockId: operation.blockId,
            }),
          );
        }
        if (target && target.type !== "word_bank") {
          const currentText = target.type === "question" ? target.prompt : target.text;
          if (currentText === operation.text.trim()) {
            issues.push(
              issue("no_effect_patch", "A replacement must change the target text.", {
                accommodationId: operation.accommodationId,
                blockId: operation.blockId,
              }),
            );
          }
        }
        break;
      case "set_steps":
        if (target?.type !== "directions") {
          issues.push(
            issue(
              "set_steps_target_type",
              "set_steps can target only a directions block.",
              {
                accommodationId: operation.accommodationId,
                blockId: operation.blockId,
              },
            ),
          );
        }
        if (operation.steps.length < 2 || operation.steps.some((step) => !step.trim())) {
          issues.push(
            issue(
              "invalid_direction_steps",
              "Chunked directions require at least two non-empty steps.",
              {
                accommodationId: operation.accommodationId,
                blockId: operation.blockId,
              },
            ),
          );
        }
        if (
          target?.type === "directions" &&
          JSON.stringify(target.steps) === JSON.stringify(operation.steps.map((step) => step.trim()))
        ) {
          issues.push(
            issue("no_effect_patch", "Chunked steps must change the directions block.", {
              accommodationId: operation.accommodationId,
              blockId: operation.blockId,
            }),
          );
        }
        break;
      case "remove_question":
        if (target?.type !== "question") {
          issues.push(
            issue(
              "remove_question_target_type",
              "remove_question can target only a question block.",
              {
                accommodationId: operation.accommodationId,
                blockId: operation.blockId,
              },
            ),
          );
        }
        break;
      case "set_starter":
        if (target?.type !== "question" || target.responseType !== "short_text") {
          issues.push(
            issue(
              "set_starter_target_type",
              "set_starter can target only a short-text question block.",
              {
                accommodationId: operation.accommodationId,
                blockId: operation.blockId,
              },
            ),
          );
        }
        if (!operation.starter.trim()) {
          issues.push(
            issue("empty_starter", "Sentence starters cannot be empty.", {
              accommodationId: operation.accommodationId,
              blockId: operation.blockId,
            }),
          );
        }
        if (target?.type === "question" && target.starter === operation.starter.trim()) {
          issues.push(
            issue("no_effect_patch", "A sentence starter must change the question.", {
              accommodationId: operation.accommodationId,
              blockId: operation.blockId,
            }),
          );
        }
        break;
      case "insert_word_bank": {
        const uniqueWords = new Set(
          operation.words.map((word) => word.trim().toLowerCase()),
        );
        if (
          operation.words.length === 0 ||
          uniqueWords.size !== operation.words.length ||
          uniqueWords.has("")
        ) {
          issues.push(
            issue(
              "invalid_word_bank_words",
              "Word-bank terms must be non-empty and unique.",
              { accommodationId: operation.accommodationId },
            ),
          );
        }
        if (operation.questionIds.length === 0) {
          issues.push(
            issue(
              "empty_word_bank_scope",
              "A word bank must be assigned to at least one question.",
              { accommodationId: operation.accommodationId },
            ),
          );
        }
        for (const questionId of operation.questionIds) {
          if (blocksById.get(questionId)?.type !== "question") {
            issues.push(
              issue(
                "invalid_word_bank_question",
                `Word bank question ${questionId} does not exist.`,
                {
                  accommodationId: operation.accommodationId,
                  blockId: questionId,
                },
              ),
            );
          }
        }
        break;
      }
    }
  }

  const removals = new Set(
    plan.operations
      .filter((operation) => operation.op === "remove_question")
      .map((operation) => operation.blockId),
  );
  for (const operation of plan.operations) {
    if (operation.op === "remove_question") continue;
    if (operation.op === "insert_word_bank") {
      if (
        (operation.afterBlockId !== null && removals.has(operation.afterBlockId)) ||
        operation.questionIds.some((questionId) => removals.has(questionId))
      ) {
        issues.push(
          issue(
            "patch_references_removed_question",
            "A word-bank patch cannot anchor to or reference a removed question.",
            { accommodationId: "key_vocab_support" },
          ),
        );
      }
      continue;
    }
    if (removals.has(operation.blockId)) {
      issues.push(
        issue(
          "patch_targets_removed_question",
          `Patch ${operation.op} targets a question removed by the same plan.`,
          {
            accommodationId: operation.accommodationId,
            blockId: operation.blockId,
          },
        ),
      );
    }
  }
  const remainingQuestionCount = questions.filter(
    (question) => !removals.has(question.id),
  ).length;
  if (remainingQuestionCount < 1) {
    issues.push(
      issue("cannot_remove_all_questions", "A patch plan cannot remove every question.", {
        accommodationId: "reduced_items",
      }),
    );
  }

  if (removals.size > 0) {
    const sourceSkills = new Set(questions.flatMap((question) => question.skillTags));
    const retainedSkills = new Set(
      questions
        .filter((question) => !removals.has(question.id))
        .flatMap((question) => question.skillTags),
    );
    const missingSkills = [...sourceSkills].filter((skill) => !retainedSkills.has(skill));
    if (missingSkills.length > 0) {
      issues.push(
        issue(
          "reduced_items_skill_gap",
          `Reduced items must retain every assessed skill. Missing: ${missingSkills.join(", ")}.`,
          { accommodationId: "reduced_items" },
        ),
      );
    }
  }

  if (profile) {
    const reduced = getAccommodation(profile, "reduced_items");
    if (reduced?.id === "reduced_items" && reduced.enabled) {
      const target = reduced.params.targetItemCount;
      if (target !== null && remainingQuestionCount !== Math.min(target, questions.length)) {
        issues.push(
          issue(
            "reduced_items_target_mismatch",
            `Patch plan leaves ${remainingQuestionCount} questions; expected ${Math.min(
              target,
              questions.length,
            )}.`,
            { accommodationId: "reduced_items" },
          ),
        );
      }
    }
  }

  return issues;
}

export function validateSimplifiedLanguage(
  source: Worksheet,
  adapted: AdaptedWorksheet,
  profile: ProviderStudentProfile,
): ValidationIssue[] {
  const accommodation = getAccommodation(profile, "simplified_language");
  if (accommodation?.id !== "simplified_language" || !accommodation.enabled) return [];

  const issues: ValidationIssue[] = [];
  const replacements = adapted.changes.filter(
    (change) => change.accommodationId === "simplified_language",
  );
  if (!replacements.some((change) => change.kind === "replace_text")) {
    issues.push(
      issue(
        "missing_simplified_language_change",
        "Simplified-language accommodation requires at least one text replacement.",
        { accommodationId: "simplified_language" },
      ),
    );
  }

  const sourceGrade = estimateReadingGrade(worksheetReadingText(source));
  const adaptedGrade = estimateReadingGrade(
    worksheetReadingText(adapted.worksheet),
  );
  if (adaptedGrade > sourceGrade + 0.25) {
    issues.push(
      issue(
        "reading_level_increased",
        "Simplified text must not increase the deterministic reading-grade estimate.",
        { accommodationId: "simplified_language" },
      ),
    );
  }

  const targetGrade = accommodation.params.targetGrade;
  if (targetGrade !== null && adaptedGrade > targetGrade + 1) {
    issues.push(
      issue(
        "reading_level_above_target",
        `Estimated reading grade ${adaptedGrade.toFixed(1)} is above the target guardrail.`,
        { severity: "warning", accommodationId: "simplified_language" },
      ),
    );
  }
  return issues;
}

export function validateChunkedDirections(
  _source: Worksheet,
  adapted: AdaptedWorksheet,
  profile: ProviderStudentProfile,
): ValidationIssue[] {
  const accommodation = getAccommodation(profile, "chunked_directions");
  if (accommodation?.id !== "chunked_directions" || !accommodation.enabled) return [];
  const directions = adapted.worksheet.blocks.filter(
    (block) => block.type === "directions",
  );
  if (directions.length === 0) {
    return [
      issue("missing_directions", "No directions block is available to chunk.", {
        severity: "warning",
        accommodationId: "chunked_directions",
      }),
    ];
  }

  const maxWords = Math.min(accommodation.params.maxWordsPerStep ?? 12, 15);
  const issues: ValidationIssue[] = [];
  for (const block of directions) {
    if (block.steps.length < 2) {
      issues.push(
        issue(
          "directions_not_chunked",
          "Each directions block must contain at least two steps.",
          { accommodationId: "chunked_directions", blockId: block.id },
        ),
      );
    }
    if (block.steps.some((step) => step.trim().split(/\s+/).length > maxWords)) {
      issues.push(
        issue(
          "direction_step_too_long",
          `Direction steps must contain no more than ${maxWords} words.`,
          { accommodationId: "chunked_directions", blockId: block.id },
        ),
      );
    }
  }
  return issues;
}

export function validateReducedItems(
  source: Worksheet,
  adapted: AdaptedWorksheet,
  profile: ProviderStudentProfile,
): ValidationIssue[] {
  const accommodation = getAccommodation(profile, "reduced_items");
  if (accommodation?.id !== "reduced_items" || !accommodation.enabled) return [];
  const sourceCount = questionBlocks(source).length;
  const adaptedCount = questionBlocks(adapted.worksheet).length;
  const target = Math.min(
    accommodation.params.targetItemCount ?? Math.max(1, Math.ceil(sourceCount / 2)),
    sourceCount,
  );
  if (adaptedCount !== target) {
    return [
      issue(
        "reduced_item_count_mismatch",
        `Reduced worksheet has ${adaptedCount} questions; expected ${target}.`,
        { accommodationId: "reduced_items" },
      ),
    ];
  }
  if (adaptedCount !== sourceCount) {
    const numberWords = [
      "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
      "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty",
    ];
    const sourceCountLabels = [String(sourceCount), numberWords[sourceCount]].filter(Boolean);
    const directions = adapted.worksheet.blocks
      .filter((block) => block.type === "directions")
      .map((block) => `${block.text} ${block.steps.join(" ")}`)
      .join(" ")
      .toLowerCase();
    const staleCount = sourceCountLabels.some((label) => {
      const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      return new RegExp(`\\b(?:all\\s+)?${escaped}\\s+(?:questions?|items?)\\b`, "i").test(directions) ||
        new RegExp(`\\b(?:questions?|items?)\\s+(?:1\\s*(?:-|to|through)\\s*)?${escaped}\\b`, "i").test(directions);
    });
    if (staleCount) {
      return [
        issue(
          "stale_reduced_directions",
          "Directions still reference the source question count after items were reduced.",
          { accommodationId: "reduced_items" },
        ),
      ];
    }
  }
  return [];
}

export function validateSentenceStarters(
  _source: Worksheet,
  adapted: AdaptedWorksheet,
  profile: ProviderStudentProfile,
): ValidationIssue[] {
  const accommodation = getAccommodation(profile, "sentence_starters");
  if (accommodation?.id !== "sentence_starters" || !accommodation.enabled) return [];
  return questionBlocks(adapted.worksheet).flatMap((question) => {
    if (question.responseType !== "short_text" || question.starter?.trim()) return [];
    return [
      issue(
        "missing_sentence_starter",
        "Each short-text question requires a sentence starter.",
        { accommodationId: "sentence_starters", blockId: question.id },
      ),
    ];
  });
}

export function validateKeyVocabSupport(
  _source: Worksheet,
  adapted: AdaptedWorksheet,
  profile: ProviderStudentProfile,
): ValidationIssue[] {
  const accommodation = getAccommodation(profile, "key_vocab_support");
  if (accommodation?.id !== "key_vocab_support" || !accommodation.enabled) return [];
  const wordBanks = adapted.worksheet.blocks.filter(
    (block) => block.type === "word_bank",
  );
  if (wordBanks.length === 0) {
    return [
      issue("missing_word_bank", "Key vocabulary support requires a word bank.", {
        accommodationId: "key_vocab_support",
      }),
    ];
  }
  if (wordBanks.length > 1) {
    return [
      issue("word_bank_count", "Key vocabulary support requires exactly one word bank.", {
        accommodationId: "key_vocab_support",
      }),
    ];
  }
  const maxTerms = Math.min(accommodation.params.maxTerms ?? 6, 6);
  return wordBanks.flatMap((block) => {
    const normalized = block.words.map((word) => word.trim().toLowerCase());
    const issues: ValidationIssue[] = [];
    if (
      normalized.length < 3 ||
      normalized.length > maxTerms ||
      new Set(normalized).size !== normalized.length ||
      normalized.includes("")
    ) {
      issues.push(
        issue(
          "invalid_word_bank",
          `Word banks require 3–${maxTerms} unique, non-empty terms.`,
          { accommodationId: "key_vocab_support", blockId: block.id },
        ),
      );
    }
    if (block.questionIds.length === 0) {
      issues.push(
        issue(
          "unscoped_word_bank",
          "Each word bank must be associated with at least one question.",
          { accommodationId: "key_vocab_support", blockId: block.id },
        ),
      );
    }
    for (const word of block.words) {
      const definition = word.split(/\s+(?:—|-)\s+/).slice(1).join(" ").trim();
      if (!definition || definition.split(/\s+/).filter(Boolean).length > 12) {
        issues.push(
          issue(
            "invalid_word_bank_definition",
            "Each key word requires a definition of 12 words or fewer.",
            { accommodationId: "key_vocab_support", blockId: block.id },
          ),
        );
      }
    }
    return issues;
  });
}

export async function validateEnlargedFormat(
  source: Worksheet,
  adapted: AdaptedWorksheet,
  profile: ProviderStudentProfile,
): Promise<ValidationIssue[]> {
  const accommodation = getAccommodation(profile, "enlarged_format");
  if (accommodation?.id !== "enlarged_format" || !accommodation.enabled) return [];
  const issues: ValidationIssue[] = [];
  const onlyEnlarged = enabledAccommodations(profile).every(
    (enabled) => enabled.id === "enlarged_format",
  );

  if (onlyEnlarged) {
    const [sourceContentHash, adaptedContentHash] = await Promise.all([
      studentFacingContentHash(source),
      studentFacingContentHash(adapted),
    ]);
    if (sourceContentHash !== adaptedContentHash) {
      issues.push(
        issue(
          "enlarged_content_changed",
          "Enlarged-only output must preserve all student-facing content.",
          { accommodationId: "enlarged_format" },
        ),
      );
    }
  }

  const sharesBlockReference = adapted.worksheet.blocks.some(
    (block, index) => block === source.blocks[index],
  );
  if (adapted.worksheet === source || adapted.worksheet.blocks === source.blocks || sharesBlockReference) {
    issues.push(
      issue(
        "enlarged_not_deep_cloned",
        "Enlarged output must deep-clone the source worksheet.",
        { accommodationId: "enlarged_format" },
      ),
    );
  }

  const minFontSize = Math.max(accommodation.params.fontSizePt ?? 16, 16);
  const minLineHeight = accommodation.params.lineHeight ?? 1.5;
  if (
    adapted.layout.fontSizePt < minFontSize ||
    adapted.layout.lineHeight < minLineHeight
  ) {
    issues.push(
      issue(
        "enlarged_layout_too_small",
        `Enlarged layout requires at least ${minFontSize}pt text and ${minLineHeight} line height.`,
        { accommodationId: "enlarged_format" },
      ),
    );
  }

  if (
    !adapted.changes.some(
      (change) =>
        change.kind === "restyle" &&
        change.accommodationId === "enlarged_format",
    )
  ) {
    issues.push(
      issue(
        "missing_restyle_audit",
        "Enlarged output must include a restyle audit record.",
        { accommodationId: "enlarged_format" },
      ),
    );
  }
  return issues;
}

const CONTENT_CHANGE_KINDS = new Set([
  "replace_text",
  "set_steps",
  "remove_question",
  "set_starter",
  "insert_word_bank",
]);

export async function validateAdaptation(
  source: Worksheet,
  adapted: AdaptedWorksheet,
  profile: ProviderStudentProfile,
): Promise<ValidationIssue[]> {
  const issues = validateWorksheetStructure(adapted.worksheet);

  if (
    adapted.sourceHash !== source.sourceHash ||
    adapted.worksheet.sourceHash !== source.sourceHash
  ) {
    issues.push(
      issue(
        "source_hash_mismatch",
        "Adapted output must retain the exact source worksheet hash.",
      ),
    );
  }
  if (adapted.studentId !== profile.id) {
    issues.push(
      issue(
        "adapted_student_mismatch",
        "Adapted worksheet studentId does not match the selected profile.",
      ),
    );
  }

  const enabledIds = new Set(enabledAccommodations(profile).map(({ id }) => id));
  for (const change of adapted.changes) {
    if (!enabledIds.has(change.accommodationId)) {
      issues.push(
        issue(
          "change_for_disabled_accommodation",
          `Change ${change.id} is attributed to a disabled accommodation.`,
          { accommodationId: change.accommodationId, blockId: change.blockId },
        ),
      );
    }
    if (
      CONTENT_CHANGE_KINDS.has(change.kind) &&
      JSON.stringify(change.before) === JSON.stringify(change.after)
    ) {
      issues.push(
        issue(
          "no_effect_change",
          `Change ${change.id} records identical before and after values.`,
          { accommodationId: change.accommodationId, blockId: change.blockId },
        ),
      );
    }
  }

  const onlyEnlarged =
    enabledIds.size === 1 && enabledIds.has("enlarged_format");
  if (
    onlyEnlarged &&
    adapted.changes.some((change) => CONTENT_CHANGE_KINDS.has(change.kind))
  ) {
    issues.push(
      issue(
        "enlarged_content_patch",
        "Enlarged-only output cannot include content patch operations.",
        { accommodationId: "enlarged_format" },
      ),
    );
  }

  issues.push(
    ...validateSimplifiedLanguage(source, adapted, profile),
    ...validateChunkedDirections(source, adapted, profile),
    ...validateReducedItems(source, adapted, profile),
    ...validateSentenceStarters(source, adapted, profile),
    ...validateKeyVocabSupport(source, adapted, profile),
    ...(await validateEnlargedFormat(source, adapted, profile)),
  );

  return issues;
}

export function hasValidationErrors(issues: ValidationIssue[]): boolean {
  return issues.some(({ severity }) => severity === "error");
}
