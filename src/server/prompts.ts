import { estimateReadingGrade } from "@/domain/validation";
import type { ProviderStudentProfile, QuestionBlock, Worksheet, WorksheetBlock } from "@/domain/types";
import { chooseQuestionsForSkillCoverage } from "@/server/deterministic";

function readingText(block: WorksheetBlock) {
  if (block.type === "question") return block.prompt;
  if (block.type === "directions") return [block.text, ...block.steps].join(" ");
  if (block.type === "passage") return block.text;
  return "";
}

export const INGEST_SYSTEM_PROMPT = `You are a careful worksheet structure parser.
Preserve every student-facing word and its order. Do not simplify, solve, or add content.
Return only the supplied strict JSON shape. Do not create IDs.
Use heading, passage, directions, and question blocks. Assign a short curriculum skill tag to each question.`;

export function buildIngestPrompt(input: {
  title: string;
  gradeLevel: number;
  subject: string;
  sourceText: string;
}) {
  return `Teacher metadata is authoritative:
Title: ${input.title}
Grade: ${input.gradeLevel}
Subject: ${input.subject}

Parse this worksheet without rewriting it:
---
${input.sourceText}
---`;
}

export const TRANSFORM_SYSTEM_PROMPT = `You plan bounded worksheet accommodations for a teacher to review.
Return only patch operations from the strict schema. Never return a complete worksheet, IDs that were not supplied, metrics, diagnoses, student names, or layout changes.
Return exactly one plan for every supplied studentId, in the supplied order, and no plans for any other ID.
Use only accommodations active for each profile. Keep rationales under 20 words.
Every operation needs a concrete teacher-facing rationale. Sentence starters must be grammatical prefixes with no blank placeholders.
For key vocabulary, return each words entry exactly as "term — definition" with spaces around the em dash; keep every definition at 12 words or fewer.
For reduced items, leave exactly targetItemCount questions and retain at least one remaining question for every distinct source skillTags value.
For chunked directions, return at least two steps and keep each step within maxWordsPerStep and 15 words. Add a starter to every remaining short-text question when sentence starters are active.
For key vocabulary, insert exactly one bank with 3 through maxTerms entries and associate it with existing retained question IDs.
For simplified language, always replace at least the passage. Make it shorter in total words, split long sentences, prefer shorter familiar words, and add no explanations or facts. The deterministic reading grade must decrease.
Preserve the lesson goal and answerability. Do not include enlarged-format operations because layout is applied by code.`;

export function buildTransformPrompt(input: {
  worksheet: Worksheet;
  students: ProviderStudentProfile[];
  validatorFeedback?: unknown;
}) {
  const questions = input.worksheet.blocks.filter(
    (block): block is QuestionBlock => block.type === "question",
  );
  const reducedItemGuardrails = input.students.flatMap((student) => {
    const reduced = student.accommodations.find(
      (accommodation) => accommodation.id === "reduced_items" && accommodation.enabled,
    );
    if (reduced?.id !== "reduced_items") return [];
    const targetItemCount = Math.min(
      reduced.params.targetItemCount ?? Math.max(1, Math.ceil(questions.length / 2)),
      questions.length,
    );
    return [{
      studentId: student.id,
      targetItemCount,
      retainQuestionIds: [...chooseQuestionsForSkillCoverage(questions, targetItemCount)],
    }];
  });
  const sourceReadingGrade = estimateReadingGrade(
    input.worksheet.blocks.map(readingText).filter(Boolean).join(" "),
  );
  const simplifiedLanguageGuardrails = input.students.flatMap((student) => {
    const simplified = student.accommodations.find(
      (accommodation) => accommodation.id === "simplified_language" && accommodation.enabled,
    );
    if (simplified?.id !== "simplified_language") return [];
    return [{
      studentId: student.id,
      targetGrade: simplified.params.targetGrade,
      sourceReadingGrade: Number(sourceReadingGrade.toFixed(2)),
      maximumReadingGrade: Number((sourceReadingGrade - 0.01).toFixed(2)),
      requiredPassageBlockIds: input.worksheet.blocks
        .filter(({ type }) => type === "passage")
        .map(({ id }) => id),
      recommendedDirectionsBlockIds: input.worksheet.blocks
        .filter(({ type }) => type === "directions")
        .map(({ id }) => id),
    }];
  });

  return `Create a compact adaptation plan for the selected anonymous profiles.

Canonical worksheet:
${JSON.stringify(input.worksheet)}

Provider-safe profiles:
${JSON.stringify(input.students)}

Code-derived reduced-item guardrails (remove only question IDs not listed for that student):
${JSON.stringify(reducedItemGuardrails)}

Code-derived simplified-language guardrails (the replacement corpus must stay below maximumReadingGrade):
${JSON.stringify(simplifiedLanguageGuardrails)}

Validator feedback from a prior attempt (null on the first attempt):
${JSON.stringify(input.validatorFeedback ?? null)}`;
}
