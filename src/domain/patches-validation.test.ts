import { describe, expect, it } from "vitest";

import { buildDeterministicPatchPlan } from "@/server/deterministic";
import {
  DEFAULT_WORKSHEET_LAYOUT,
  DEMO_STUDENTS,
  FOOD_CHAIN_WORKSHEET,
  PatchPlanError,
  applyAdaptationPlan,
  applyPatchPlan,
  createEnlargedAdaptation,
  studentFacingContentHash,
  validateChunkedDirections,
  validateEnlargedFormat,
  validateKeyVocabSupport,
  validateReducedItems,
  validateSentenceStarters,
  validateSimplifiedLanguage,
  type AdaptedWorksheet,
  type ProviderStudentProfile,
} from "./index";

function profile(id: string): ProviderStudentProfile {
  const match = DEMO_STUDENTS.find((student) => student.id === id);
  if (!match) throw new Error(`Missing profile ${id}`);
  return structuredClone({
    id: match.id,
    gradeLevel: match.gradeLevel,
    accommodations: match.accommodations,
  });
}

function unadaptedCandidate(
  student: ProviderStudentProfile,
): AdaptedWorksheet {
  return {
    id: `${FOOD_CHAIN_WORKSHEET.id}-for-${student.id}`,
    studentId: student.id,
    sourceHash: FOOD_CHAIN_WORKSHEET.sourceHash,
    worksheet: structuredClone(FOOD_CHAIN_WORKSHEET),
    changes: [],
    issues: [],
    sourceGrade: 4,
    targetGrade: 4,
    retryCount: 0,
    status: "validating",
    approval: { status: "pending", decidedAt: null, decidedBy: null },
    provenance: {
      provider: "mock",
      model: null,
      requestId: null,
      generatedAt: "2026-07-17T12:00:00.000Z",
      latencyMs: null,
    },
    layout: structuredClone(DEFAULT_WORKSHEET_LAYOUT),
  };
}

describe("closed patch application", () => {
  it("removes questions immutably and audits code-owned renumbering", () => {
    const priya = profile("student-priya");
    const sourceBefore = structuredClone(FOOD_CHAIN_WORKSHEET);
    const questions = FOOD_CHAIN_WORKSHEET.blocks.filter(
      (block) => block.type === "question",
    );
    // Retain at least one item for every source skill tag.
    const removeIndexes = [3, 5, 6, 9];
    const result = applyPatchPlan(
      FOOD_CHAIN_WORKSHEET,
      {
        studentId: priya.id,
        operations: removeIndexes.map((index) => ({
          op: "remove_question" as const,
          accommodationId: "reduced_items" as const,
          blockId: questions[index].id,
          rationale: "Representative item set",
        })),
        summary: "Keep six representative questions",
      },
      priya,
    );

    expect(FOOD_CHAIN_WORKSHEET).toEqual(sourceBefore);
    expect(result.worksheet).not.toBe(FOOD_CHAIN_WORKSHEET);
    const remaining = result.worksheet.blocks.filter(
      (block) => block.type === "question",
    );
    expect(remaining).toHaveLength(6);
    expect(remaining.map(({ number }) => number)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(result.changes.filter(({ kind }) => kind === "remove_question")).toHaveLength(
      4,
    );
    expect(result.changes.some(({ kind }) => kind === "renumber")).toBe(true);
  });

  it("assigns inserted word-bank IDs in application code", () => {
    const zoe = profile("student-zoe");
    zoe.accommodations.forEach((accommodation) => {
      accommodation.enabled = accommodation.id === "key_vocab_support";
    });
    const questions = FOOD_CHAIN_WORKSHEET.blocks.filter(
      (block) => block.type === "question",
    );
    const result = applyPatchPlan(
      FOOD_CHAIN_WORKSHEET,
      {
        studentId: zoe.id,
        operations: [
          {
            op: "insert_word_bank",
            accommodationId: "key_vocab_support",
            afterBlockId: "worksheet-food-chains-directions",
            title: "Key Words",
            words: ["producer", "consumer", "decomposer"],
            questionIds: questions.slice(0, 3).map(({ id }) => id),
            rationale: null,
          },
        ],
        summary: null,
      },
      zoe,
    );

    const bank = result.worksheet.blocks.find(
      (block) => block.type === "word_bank",
    );
    expect(bank?.id).toBe("worksheet-food-chains-word-bank-001");
    expect(result.changes[0]).toMatchObject({
      kind: "insert_word_bank",
      before: null,
      blockId: "worksheet-food-chains-word-bank-001",
    });
  });

  it("rejects unknown targets before any patch is applied", () => {
    const maya = profile("student-maya");
    expect(() =>
      applyPatchPlan(
        FOOD_CHAIN_WORKSHEET,
        {
          studentId: maya.id,
          operations: [
            {
              op: "replace_text",
              accommodationId: "simplified_language",
              blockId: "provider-invented-id",
              text: "Simple text.",
              rationale: null,
            },
          ],
          summary: null,
        },
        maya,
      ),
    ).toThrow(PatchPlanError);
  });
});

describe("accommodation validators", () => {
  it("accepts deterministic plans for all six demo students", async () => {
    for (const student of DEMO_STUDENTS) {
      const providerProfile = profile(student.id);
      const adapted =
        student.id === "student-alex"
          ? await createEnlargedAdaptation(
              FOOD_CHAIN_WORKSHEET,
              providerProfile,
              { generatedAt: "2026-07-17T12:00:00.000Z" },
            )
          : await applyAdaptationPlan(
              FOOD_CHAIN_WORKSHEET,
              providerProfile,
              buildDeterministicPatchPlan(
                FOOD_CHAIN_WORKSHEET,
                providerProfile,
              ),
              { generatedAt: "2026-07-17T12:00:00.000Z" },
            );

      expect(
        adapted.issues.filter(({ severity }) => severity === "error"),
        `${student.id}: ${adapted.issues.map(({ code }) => code).join(", ")}`,
      ).toEqual([]);
      expect(adapted.status).toBe("ready");
    }
  });

  it("enforces the enlarged-only deep-clone and content-hash invariant", async () => {
    const alex = profile("student-alex");
    const adapted = await createEnlargedAdaptation(
      FOOD_CHAIN_WORKSHEET,
      alex,
      { generatedAt: "2026-07-17T12:00:00.000Z" },
    );

    expect(adapted.status).toBe("ready");
    expect(adapted.worksheet).not.toBe(FOOD_CHAIN_WORKSHEET);
    expect(adapted.worksheet.blocks[0]).not.toBe(
      FOOD_CHAIN_WORKSHEET.blocks[0],
    );
    expect(await studentFacingContentHash(adapted)).toBe(
      await studentFacingContentHash(FOOD_CHAIN_WORKSHEET),
    );
    expect(adapted.changes.map(({ kind }) => kind)).toEqual(["restyle"]);
  });

  it("reports deterministic failures for every unsupported accommodation state", async () => {
    const maya = profile("student-maya");
    expect(
      validateSimplifiedLanguage(
        FOOD_CHAIN_WORKSHEET,
        unadaptedCandidate(maya),
        maya,
      ).map(({ code }) => code),
    ).toContain("missing_simplified_language_change");

    const jordan = profile("student-jordan");
    expect(
      validateChunkedDirections(
        FOOD_CHAIN_WORKSHEET,
        unadaptedCandidate(jordan),
        jordan,
      ).map(({ code }) => code),
    ).toContain("directions_not_chunked");
    expect(
      validateSentenceStarters(
        FOOD_CHAIN_WORKSHEET,
        unadaptedCandidate(jordan),
        jordan,
      ).map(({ code }) => code),
    ).toContain("missing_sentence_starter");

    const priya = profile("student-priya");
    expect(
      validateReducedItems(
        FOOD_CHAIN_WORKSHEET,
        unadaptedCandidate(priya),
        priya,
      ).map(({ code }) => code),
    ).toContain("reduced_item_count_mismatch");

    const zoe = profile("student-zoe");
    expect(
      validateKeyVocabSupport(
        FOOD_CHAIN_WORKSHEET,
        unadaptedCandidate(zoe),
        zoe,
      ).map(({ code }) => code),
    ).toContain("missing_word_bank");

    const alex = profile("student-alex");
    const enlargedIssues = await validateEnlargedFormat(
      FOOD_CHAIN_WORKSHEET,
      unadaptedCandidate(alex),
      alex,
    );
    expect(enlargedIssues.map(({ code }) => code)).toEqual(
      expect.arrayContaining([
        "enlarged_layout_too_small",
        "missing_restyle_audit",
      ]),
    );
  });
});
