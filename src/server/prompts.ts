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
Use only accommodations active for each profile. Keep rationales under 20 words.
Every operation needs a concrete teacher-facing rationale. Sentence starters must be grammatical prefixes with no blank placeholders.
For key vocabulary, return each words entry exactly as "term — definition" with spaces around the em dash; keep every definition at 12 words or fewer.
Preserve the lesson goal and answerability. Do not include enlarged-format operations because layout is applied by code.`;

export function buildTransformPrompt(input: {
  worksheet: unknown;
  students: unknown;
  validatorFeedback?: unknown;
}) {
  return `Create a compact adaptation plan for the selected anonymous profiles.

Canonical worksheet:
${JSON.stringify(input.worksheet)}

Provider-safe profiles:
${JSON.stringify(input.students)}

Validator feedback from a prior attempt (null on the first attempt):
${JSON.stringify(input.validatorFeedback ?? null)}`;
}
