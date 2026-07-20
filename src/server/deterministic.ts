import type {
  DirectionsBlock,
  PatchOperation,
  PatchPlan,
  ProviderStudentProfile,
  QuestionBlock,
  Worksheet,
} from "@/domain/types";

function enabled(student: ProviderStudentProfile, id: string) {
  return student.accommodations.find((item) => item.id === id && item.enabled);
}

const PLAIN_LANGUAGE: Array<[RegExp, string]> = [
  [/utilize/gi, "use"],
  [/demonstrate/gi, "show"],
  [/approximately/gi, "about"],
  [/additional/gi, "more"],
  [/determine/gi, "find"],
  [/organism/gi, "living thing"],
  [/population/gi, "group"],
  [/primary consumer/gi, "first consumer"],
  [/secondary consumer/gi, "second consumer"],
];

export function simplifyText(text: string): string {
  let result = text;
  for (const [pattern, replacement] of PLAIN_LANGUAGE) result = result.replace(pattern, replacement);
  return result
    .split(/(?<=[.!?])\s+/)
    .flatMap((sentence) => {
      const words = sentence.trim().split(/\s+/);
      if (words.length <= 16) return [sentence.trim()];
      const pivot = words.findIndex((word, index) => index >= 7 && /^(and|but|because|where|which)$/i.test(word));
      if (pivot < 1) return [sentence.trim()];
      const first = `${words.slice(0, pivot).join(" ").replace(/[,;:]$/, "")}.`;
      const secondText = words.slice(pivot + 1).join(" ");
      const second = secondText ? `${secondText[0].toUpperCase()}${secondText.slice(1)}` : "";
      return second ? [first, second] : [first];
    })
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function chunks(text: string, maximum: number): string[] {
  const sentences = text.split(/(?<=[.!?])\s+/).map((item) => item.trim()).filter(Boolean);
  const output: string[] = [];
  for (const sentence of sentences) {
    const words = sentence.split(/\s+/);
    for (let index = 0; index < words.length; index += maximum) {
      output.push(words.slice(index, index + maximum).join(" "));
    }
  }
  if (output.length === 1) {
    const words = output[0].split(/\s+/);
    const midpoint = Math.ceil(words.length / 2);
    return [words.slice(0, midpoint).join(" "), words.slice(midpoint).join(" ")].filter(Boolean);
  }
  return output;
}

export function chooseQuestionsForSkillCoverage(questions: QuestionBlock[], target: number) {
  if (target >= questions.length) return new Set(questions.map((question) => question.id));
  const uncovered = new Set(questions.flatMap((question) => question.skillTags));
  const selected = new Set<string>();

  while (selected.size < target && uncovered.size > 0) {
    const candidate = questions
      .filter((question) => !selected.has(question.id))
      .map((question) => ({
        question,
        score: question.skillTags.filter((tag) => uncovered.has(tag)).length,
      }))
      .sort((a, b) => b.score - a.score || a.question.number - b.question.number)[0];
    if (!candidate || candidate.score === 0) break;
    selected.add(candidate.question.id);
    candidate.question.skillTags.forEach((tag) => uncovered.delete(tag));
  }

  for (const question of questions) {
    if (selected.size >= target) break;
    selected.add(question.id);
  }
  return selected;
}

function starterFor(question: QuestionBlock) {
  const prompt = question.prompt.toLowerCase();
  if (prompt.startsWith("why")) return "This happens because";
  if (prompt.startsWith("how")) return "This helps by";
  if (prompt.startsWith("predict")) return "I predict that";
  if (prompt.includes("difference")) return "One difference is";
  if (prompt.startsWith("name")) return "Two examples are";
  return "My answer is";
}

function vocabularyFor(worksheet: Worksheet, maximum: number) {
  const corpus = worksheet.blocks
    .map((block) =>
      block.type === "question" ? block.prompt : "text" in block ? block.text : "",
    )
    .join(" ")
    .toLowerCase();
  const candidates: Array<[string, string]> = [
    ["producer", "a living thing that makes its own food"],
    ["consumer", "a living thing that gets energy by eating"],
    ["decomposer", "a living thing that breaks down dead matter"],
    ["energy", "what living things need to grow and move"],
    ["ecosystem", "living and nonliving things that work together"],
    ["population", "one kind of living thing in an area"],
    ["herbivore", "an animal that eats plants"],
    ["food chain", "a path showing how energy moves"],
  ];
  const terms = candidates
    .filter(([term]) => corpus.includes(term))
    .slice(0, Math.min(6, Math.max(3, maximum)))
    .map(([term, definition]) => `${term} — ${definition}`);
  return terms.length >= 3 ? terms : candidates.slice(0, 3).map(([term, definition]) => `${term} — ${definition}`);
}

export function buildDeterministicPatchPlan(
  worksheet: Worksheet,
  student: ProviderStudentProfile,
): PatchPlan {
  const operations: PatchOperation[] = [];
  const questions = worksheet.blocks.filter((block): block is QuestionBlock => block.type === "question");
  const reducedAccommodation = enabled(student, "reduced_items");
  const keptQuestionIds =
    reducedAccommodation?.id === "reduced_items"
      ? chooseQuestionsForSkillCoverage(
          questions,
          reducedAccommodation.params.targetItemCount ??
            Math.max(1, Math.ceil(questions.length * 0.6)),
        )
      : new Set(questions.map((question) => question.id));

  if (enabled(student, "simplified_language")) {
    for (const block of worksheet.blocks) {
      if (block.type === "passage" || block.type === "directions") {
        const simplified = simplifyText(block.text);
        if (simplified === block.text) continue;
        operations.push({
          op: "replace_text",
          accommodationId: "simplified_language",
          blockId: block.id,
          text: simplified,
          rationale: "Uses shorter sentences and familiar words.",
        });
      } else if (block.type === "question" && keptQuestionIds.has(block.id)) {
        const simplified = simplifyText(block.prompt);
        if (simplified === block.prompt) continue;
        operations.push({
          op: "replace_text",
          accommodationId: "simplified_language",
          blockId: block.id,
          text: simplified,
          rationale: "Makes the question easier to read.",
        });
      }
    }
  }

  const chunkAccommodation = enabled(student, "chunked_directions");
  if (chunkAccommodation?.id === "chunked_directions") {
    const maximum = chunkAccommodation.params.maxWordsPerStep ?? 15;
    for (const block of worksheet.blocks.filter(
      (item): item is DirectionsBlock => item.type === "directions",
    )) {
      operations.push({
        op: "set_steps",
        accommodationId: "chunked_directions",
        blockId: block.id,
        steps: chunks(block.text, Math.min(15, maximum)),
        rationale: "Presents one short action at a time.",
      });
    }
  }

  if (reducedAccommodation?.id === "reduced_items") {
    for (const question of questions) {
      if (!keptQuestionIds.has(question.id)) {
        operations.push({
          op: "remove_question",
          accommodationId: "reduced_items",
          blockId: question.id,
          rationale: "Keeps a representative set of lesson skills.",
        });
      }
    }
  }

  if (enabled(student, "sentence_starters")) {
    for (const question of questions.filter(
      (item) => item.responseType === "short_text" && keptQuestionIds.has(item.id),
    )) {
      const starter = starterFor(question);
      if (starter === question.starter) continue;
      operations.push({
        op: "set_starter",
        accommodationId: "sentence_starters",
        blockId: question.id,
        starter,
        rationale: "Gives a clear way to begin the response.",
      });
    }
  }

  const vocabularyAccommodation = enabled(student, "key_vocab_support");
  if (vocabularyAccommodation?.id === "key_vocab_support") {
    const after = worksheet.blocks.find((block) => block.type === "directions")?.id ?? null;
    operations.push({
      op: "insert_word_bank",
      accommodationId: "key_vocab_support",
      afterBlockId: after,
      title: "Key words",
      words: vocabularyFor(worksheet, vocabularyAccommodation.params.maxTerms ?? 6),
      questionIds: questions
        .filter((question) => keptQuestionIds.has(question.id))
        .map((question) => question.id),
      rationale: "Defines important words used in the lesson.",
    });
  }

  return {
    studentId: student.id,
    operations,
    summary: operations.length ? "Prepared the selected classroom supports." : "No content changes needed.",
  };
}
