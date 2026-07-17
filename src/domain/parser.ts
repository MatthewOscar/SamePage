import { generateSourceHash, normalizeSourceText } from "./hash";
import type { IngestWireResult } from "./schemas";
import type { Worksheet, WorksheetBlock } from "./types";

export interface ParseWorksheetOptions {
  title?: string;
  gradeLevel?: number;
  subject?: string;
  revision?: number;
}

export interface IngestMetadataOverride {
  title?: string;
  gradeLevel?: number;
  subject?: string;
  revision?: number;
  sourceText?: string;
  sourceHash?: string;
}

const SECTION_LABELS = new Set([
  "passage",
  "reading",
  "directions",
  "instructions",
  "questions",
]);

function cleanLine(line: string): string {
  return line.replace(/\s+/g, " ").trim();
}

function stripLabel(line: string, labels: string[]): string | null {
  const expression = new RegExp(`^(?:${labels.join("|")}):?\\s*(.*)$`, "i");
  const match = cleanLine(line).match(expression);
  return match ? match[1].trim() : null;
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

export function inferSkillTags(text: string): string[] {
  const normalized = text.toLowerCase();
  const tags: string[] = [];

  if (/food chain|food web|link in the chain/.test(normalized)) {
    tags.push("food-chains");
  }
  if (/sun|energy|flow/.test(normalized)) {
    tags.push("energy-flow");
  }
  if (/producer|plant|make (?:its|their) own food/.test(normalized)) {
    tags.push("producers");
  }
  if (/consumer|herbivore|carnivore|omnivore|predator|prey/.test(normalized)) {
    tags.push("consumers");
  }
  if (/decomposer|fung|bacter|break down/.test(normalized)) {
    tags.push("decomposers");
  }
  if (/ecosystem|population|disappear|removed|change/.test(normalized)) {
    tags.push("ecosystem-effects");
  }
  if (/evidence|explain|why|how/.test(normalized)) {
    tags.push("explanation");
  }

  return unique(tags.length > 0 ? tags : ["reading-comprehension"]);
}

function splitMultipleChoice(prompt: string): {
  prompt: string;
  responseType: "short_text" | "multiple_choice";
  choices: string[] | null;
} {
  const marker = /(?:^|\s)([A-D])[.)]\s+/g;
  const matches = [...prompt.matchAll(marker)];
  if (matches.length < 2) {
    return { prompt, responseType: "short_text", choices: null };
  }

  const questionText = prompt.slice(0, matches[0].index).trim();
  const choices = matches.map((match, index) => {
    const start = (match.index ?? 0) + match[0].length;
    const end = matches[index + 1]?.index ?? prompt.length;
    return prompt.slice(start, end).trim();
  });

  return {
    prompt: questionText || prompt,
    responseType: "multiple_choice",
    choices,
  };
}

export async function worksheetFromIngestWire(
  wire: IngestWireResult,
  metadataOverride: IngestMetadataOverride = {},
): Promise<Worksheet> {
  const title = metadataOverride.title ?? wire.title;
  const gradeLevel = metadataOverride.gradeLevel ?? wire.gradeLevel;
  const subject = metadataOverride.subject ?? wire.subject;
  const revision = metadataOverride.revision ?? 1;
  const sourceHash =
    metadataOverride.sourceHash ??
    (await generateSourceHash(
      metadataOverride.sourceText
        ? {
            sourceText: normalizeSourceText(metadataOverride.sourceText),
            title,
            gradeLevel,
            subject,
          }
        : { title, gradeLevel, subject, blocks: wire.blocks },
    ));
  const worksheetId = `worksheet-${sourceHash.slice(0, 12)}`;
  const questionIdsByNumber = new Map<number, string>();
  let nextQuestionNumber = 1;

  const prelim = wire.blocks.map((block, index) => {
    const id = `${worksheetId}-b${String(index + 1).padStart(3, "0")}`;
    if (block.type !== "question") {
      return { id, block };
    }

    const number = nextQuestionNumber++;
    if (block.number !== null && !questionIdsByNumber.has(block.number)) {
      questionIdsByNumber.set(block.number, id);
    }
    questionIdsByNumber.set(number, id);
    return { id, block };
  });

  let materializedQuestionNumber = 1;
  const blocks: WorksheetBlock[] = prelim.map((entry) => {
    const { id, block } = entry;
    switch (block.type) {
      case "heading":
        return { ...block, id };
      case "passage":
        return { ...block, id };
      case "directions":
        return { ...block, id };
      case "question":
        return {
          ...block,
          id,
          number: materializedQuestionNumber++,
        };
      case "word_bank":
        return {
          id,
          type: "word_bank",
          title: block.title,
          words: [...block.words],
          questionIds: unique(
            block.questionNumbers.flatMap((number) => {
              const questionId = questionIdsByNumber.get(number);
              return questionId ? [questionId] : [];
            }),
          ),
          skillTags: [...block.skillTags],
        };
    }
  });

  return {
    id: worksheetId,
    title,
    gradeLevel,
    subject,
    revision,
    sourceHash,
    blocks,
  };
}

/**
 * A conservative fallback for pasted text. It recognizes common worksheet
 * labels and numbered questions without guessing or generating new content.
 */
export async function parseWorksheetText(
  sourceText: string,
  options: ParseWorksheetOptions = {},
): Promise<Worksheet> {
  const normalized = normalizeSourceText(sourceText);
  if (!normalized) {
    throw new Error("Worksheet text cannot be empty");
  }

  const lines = normalized.split("\n");
  const nonEmptyLines = lines.map(cleanLine).filter(Boolean);
  const titleLine = nonEmptyLines.find((line) => {
    const lower = line.replace(/:$/, "").toLowerCase();
    return (
      !/^grade(?: level)?\s*:/i.test(line) &&
      !/^subject\s*:/i.test(line) &&
      !SECTION_LABELS.has(lower) &&
      !/^\d+[.)]\s+/.test(line)
    );
  });

  const labeledTitle = nonEmptyLines
    .map((line) => stripLabel(line, ["title"]))
    .find((value) => value !== null && value.length > 0);
  const title = options.title ?? labeledTitle ?? titleLine ?? "Untitled Worksheet";
  const gradeMatch = normalized.match(/^grade(?: level)?\s*:\s*(\d{1,2})\s*$/im);
  const gradeLevel = options.gradeLevel ?? Number(gradeMatch?.[1] ?? 4);
  const subjectMatch = normalized.match(/^subject\s*:\s*(.+)$/im);
  const subject = options.subject ?? cleanLine(subjectMatch?.[1] ?? "General");

  const passageLines: string[] = [];
  const directionLines: string[] = [];
  const directionSteps: string[] = [];
  const questionDrafts: Array<{ rawNumber: number; prompt: string }> = [];
  let wordBank: { title: string; words: string[] } | null = null;
  let section: "passage" | "directions" | "questions" | null = null;
  let sawExplicitPassage = false;

  for (const rawLine of lines) {
    const line = cleanLine(rawLine);
    if (!line) continue;

    if (
      line === title ||
      /^title\s*:/i.test(line) ||
      /^grade(?: level)?\s*:/i.test(line) ||
      /^subject\s*:/i.test(line)
    ) {
      continue;
    }

    const passageLabel = stripLabel(line, ["passage", "reading"]);
    if (passageLabel !== null) {
      section = "passage";
      sawExplicitPassage = true;
      if (passageLabel) passageLines.push(passageLabel);
      continue;
    }

    const directionsLabel = stripLabel(line, ["directions", "instructions"]);
    if (directionsLabel !== null) {
      section = "directions";
      if (directionsLabel) directionLines.push(directionsLabel);
      continue;
    }

    if (/^questions?:?$/i.test(line)) {
      section = "questions";
      continue;
    }

    const wordBankMatch = line.match(/^word bank(?:\s*\(([^)]+)\))?\s*:\s*(.+)$/i);
    if (wordBankMatch) {
      wordBank = {
        title: wordBankMatch[1]?.trim() || "Word Bank",
        words: unique(
          wordBankMatch[2]
            .split(/[,;|]/)
            .map(cleanLine)
            .filter(Boolean),
        ),
      };
      continue;
    }

    const questionMatch = line.match(/^(\d{1,3})[.)]\s+(.+)$/);
    if (questionMatch && section !== "directions") {
      section = "questions";
      questionDrafts.push({
        rawNumber: Number(questionMatch[1]),
        prompt: questionMatch[2].trim(),
      });
      continue;
    }

    if (section === "questions" && questionDrafts.length > 0) {
      const latest = questionDrafts[questionDrafts.length - 1];
      latest.prompt = `${latest.prompt} ${line}`.trim();
      continue;
    }

    if (section === "directions") {
      const step = line.match(/^(?:[-•*]|step\s+\d+[.:]?)\s*(.+)$/i);
      if (step) directionSteps.push(step[1].trim());
      else directionLines.push(line);
      continue;
    }

    if (section === "passage" || (!section && !sawExplicitPassage)) {
      passageLines.push(line);
    }
  }

  const blocks: IngestWireResult["blocks"] = [
    {
      type: "heading",
      level: 1,
      text: title,
      skillTags: inferSkillTags(title),
    },
  ];

  if (passageLines.length > 0) {
    const text = passageLines.join("\n\n");
    blocks.push({
      type: "passage",
      title: null,
      text,
      skillTags: inferSkillTags(text),
    });
  }

  if (directionLines.length > 0 || directionSteps.length > 0) {
    const text = directionLines.join(" ") || "Complete each step.";
    blocks.push({
      type: "directions",
      text,
      steps: directionSteps,
      skillTags: ["task-directions"],
    });
  }

  if (wordBank) {
    blocks.push({
      type: "word_bank",
      title: wordBank.title,
      words: wordBank.words,
      questionNumbers: questionDrafts.map((question) => question.rawNumber),
      skillTags: ["vocabulary"],
    });
  }

  for (const draft of questionDrafts) {
    const parsed = splitMultipleChoice(draft.prompt);
    if (parsed.responseType === "multiple_choice") {
      blocks.push({
        type: "question",
        number: draft.rawNumber,
        prompt: parsed.prompt,
        responseType: "multiple_choice",
        choices: parsed.choices ?? [],
        starter: null,
        skillTags: inferSkillTags(parsed.prompt),
      });
    } else {
      blocks.push({
        type: "question",
        number: draft.rawNumber,
        prompt: parsed.prompt,
        responseType: "short_text",
        choices: null,
        starter: null,
        skillTags: inferSkillTags(parsed.prompt),
      });
    }
  }

  const wire: IngestWireResult = { title, gradeLevel, subject, blocks };
  return worksheetFromIngestWire(wire, {
    sourceText: normalized,
    revision: options.revision ?? 1,
  });
}

export const parseWorksheet = parseWorksheetText;
