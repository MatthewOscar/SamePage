import type {
  AdaptedWorksheet,
  Worksheet,
  WorksheetLayout,
} from "@/domain/types";
import { describe, expect, it } from "vitest";
import {
  assertPrintableModelIsPrivate,
  buildPrintablePacket,
  buildPrintableWorksheet,
  findForbiddenPrintMetadataKeys,
  getPrintableText,
  resolvePrintLayout,
} from "./print-model";

const worksheet: Worksheet = {
  id: "source-worksheet",
  title: "Finding Evidence",
  gradeLevel: 6,
  subject: "ELA",
  revision: 1,
  sourceHash: "private-source-hash",
  blocks: [
    {
      id: "directions-1",
      type: "directions",
      skillTags: ["private-skill-tag"],
      text: "Read the passage and answer each question.",
      steps: ["Read the passage.", "Support each answer."],
    },
    {
      id: "passage-1",
      type: "passage",
      skillTags: [],
      title: "Community Garden",
      text: "Neighbors worked together to grow vegetables.",
    },
    {
      id: "question-1",
      type: "question",
      skillTags: [],
      number: 1,
      prompt: "Which detail states the main idea?",
      responseType: "multiple_choice",
      choices: ["The garden grew food.", "The sky was blue."],
      starter: null,
    },
    {
      id: "word-bank-1",
      type: "word_bank",
      skillTags: [],
      title: "Words to use",
      words: ["because", "evidence"],
      questionIds: ["question-2"],
    },
    {
      id: "question-2",
      type: "question",
      skillTags: [],
      number: 2,
      prompt: "Explain your answer.",
      responseType: "short_text",
      choices: null,
      starter: "The strongest evidence is",
    },
  ],
};

function makeResult(layout: WorksheetLayout): AdaptedWorksheet {
  return {
    id: "adapted-private-id",
    studentId: "DO-NOT-PRINT-STUDENT-ID",
    sourceHash: "DO-NOT-PRINT-SOURCE-HASH",
    worksheet,
    changes: [
      {
        id: "change-private-id",
        kind: "set_starter",
        accommodationId: "sentence_starters",
        blockId: "question-2",
        before: null,
        after: "The strongest evidence is",
        rationale: "DO-NOT-PRINT-CHANGE-RATIONALE",
      },
    ],
    issues: [
      {
        code: "private_issue",
        severity: "warning",
        message: "DO-NOT-PRINT-ISSUE",
        accommodationId: "sentence_starters",
        blockId: "question-2",
      },
    ],
    sourceGrade: 6,
    targetGrade: 4,
    retryCount: 1,
    status: "needs_review",
    approval: {
      status: "approved",
      decidedAt: "2026-01-02T03:04:05.000Z",
      decidedBy: "DO-NOT-PRINT-APPROVER",
    },
    provenance: {
      provider: "groq",
      model: "DO-NOT-PRINT-MODEL",
      requestId: "DO-NOT-PRINT-REQUEST-ID",
      generatedAt: "2026-01-02T03:04:05.000Z",
      latencyMs: 42,
    },
    layout,
  };
}

describe("PDF print-data boundary", () => {
  it("normalizes standard and enlarged typography", () => {
    expect(
      resolvePrintLayout({
        fontSizePt: 11,
        lineHeight: 9,
        pageMarginIn: 0.65,
        answerSpaceLines: 3,
      }),
    ).toMatchObject({
      mode: "standard",
      fontSizePt: 12,
      lineHeight: 1.25,
      pageMarginPt: 46.8,
    });

    expect(
      resolvePrintLayout({
        fontSizePt: 16,
        lineHeight: 1,
        pageMarginIn: 0.75,
        answerSpaceLines: 4,
      }),
    ).toMatchObject({
      mode: "enlarged",
      fontSizePt: 16,
      lineHeight: 1.5,
      pageMarginPt: 54,
    });
  });

  it("keeps each enlarged question group on its own page", () => {
    const printable = buildPrintableWorksheet(
      "River",
      makeResult({
        fontSizePt: 16,
        lineHeight: 1.5,
        pageMarginIn: 0.65,
        answerSpaceLines: 3,
      }),
    );

    expect(printable.pages).toHaveLength(2);
    expect(
      printable.pages.map(
        (page) =>
          page.blocks.filter((block) => block.kind === "question").length,
      ),
    ).toEqual([1, 1]);
    expect(printable.pages[1].blocks[0]).toMatchObject({ kind: "wordBank" });
  });

  it("preserves the caller's roster order", () => {
    const result = makeResult({
      fontSizePt: 12,
      lineHeight: 1.25,
      pageMarginIn: 0.65,
      answerSpaceLines: 3,
    });
    const packet = buildPrintablePacket([
      { studentName: "Zephyr", result },
      { studentName: "Ash", result },
      { studentName: "Moss", result },
    ]);

    expect(packet.map((item) => item.studentName)).toEqual([
      "Zephyr",
      "Ash",
      "Moss",
    ]);
  });

  it("allow-lists visible content and excludes private workflow metadata", () => {
    const printable = buildPrintableWorksheet(
      "River",
      makeResult({
        fontSizePt: 12,
        lineHeight: 1.25,
        pageMarginIn: 0.65,
        answerSpaceLines: 3,
      }),
    );
    const visibleText = getPrintableText(printable);
    const serialized = JSON.stringify(printable);

    expect(visibleText).toContain("River");
    expect(visibleText).toContain("Finding Evidence");
    expect(visibleText).toContain("The strongest evidence is");
    expect(visibleText).not.toMatch(/DO-NOT-PRINT/);
    expect(serialized).not.toContain("private-skill-tag");
    expect(findForbiddenPrintMetadataKeys(printable)).toEqual([]);
    expect(() => assertPrintableModelIsPrivate(printable)).not.toThrow();
  });

  it("fails closed if a forbidden metadata field is introduced", () => {
    const unsafe = {
      studentName: "River",
      title: "Lesson",
      provider: "DO-NOT-PRINT-PROVIDER",
    };

    expect(findForbiddenPrintMetadataKeys(unsafe)).toEqual(["provider"]);
    expect(() => assertPrintableModelIsPrivate(unsafe)).toThrow(
      /provider/,
    );
  });
});
