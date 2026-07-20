import { describe, expect, it } from "vitest";

import { DEMO_STUDENTS, FOOD_CHAIN_WORKSHEET } from "@/domain/fixtures";
import type { ProviderStudentProfile } from "@/domain/types";
import { buildTransformPrompt } from "@/server/prompts";

describe("buildTransformPrompt", () => {
  it("provides exact code-derived skill coverage for reduced-item profiles", () => {
    const priya = DEMO_STUDENTS.find(({ id }) => id === "student-priya")!;
    const profile: ProviderStudentProfile = {
      id: priya.id,
      gradeLevel: priya.gradeLevel,
      accommodations: priya.accommodations.filter(({ enabled }) => enabled),
    };
    const prompt = buildTransformPrompt({
      worksheet: FOOD_CHAIN_WORKSHEET,
      students: [profile],
    });
    const guardrails = JSON.parse(
      prompt.match(/Code-derived reduced-item guardrails[^\n]*:\n([^\n]+)/)?.[1] ?? "[]",
    ) as Array<{ targetItemCount: number; retainQuestionIds: string[] }>;
    expect(guardrails).toHaveLength(1);
    expect(guardrails[0].targetItemCount).toBe(6);
    expect(guardrails[0].retainQuestionIds).toHaveLength(6);

    const retainedSkills = new Set(
      FOOD_CHAIN_WORKSHEET.blocks
        .filter((block): block is Extract<(typeof FOOD_CHAIN_WORKSHEET.blocks)[number], { type: "question" }> =>
          block.type === "question" && guardrails[0].retainQuestionIds.includes(block.id),
        )
        .flatMap(({ skillTags }) => skillTags),
    );
    const allSkills = new Set(
      FOOD_CHAIN_WORKSHEET.blocks
        .filter(({ type }) => type === "question")
        .flatMap(({ skillTags }) => skillTags),
    );
    expect([...allSkills].every((skill) => retainedSkills.has(skill))).toBe(true);
  });

  it("provides a concrete lower reading-grade ceiling for simplified profiles", () => {
    const maya = DEMO_STUDENTS.find(({ id }) => id === "student-maya")!;
    const profile: ProviderStudentProfile = {
      id: maya.id,
      gradeLevel: maya.gradeLevel,
      accommodations: maya.accommodations.filter(({ enabled }) => enabled),
    };
    const prompt = buildTransformPrompt({ worksheet: FOOD_CHAIN_WORKSHEET, students: [profile] });
    const guardrails = JSON.parse(
      prompt.match(/Code-derived simplified-language guardrails[^\n]*:\n([^\n]+)/)?.[1] ?? "[]",
    ) as Array<{
      sourceReadingGrade: number;
      maximumReadingGrade: number;
      requiredPassageBlockIds: string[];
    }>;

    expect(guardrails).toHaveLength(1);
    expect(guardrails[0].maximumReadingGrade).toBeLessThan(guardrails[0].sourceReadingGrade);
    expect(guardrails[0].requiredPassageBlockIds).toEqual(["worksheet-food-chains-passage"]);
  });
});
