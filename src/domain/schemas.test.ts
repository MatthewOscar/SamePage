import { describe, expect, it } from "vitest";

import {
  ACCOMMODATION_IDS,
  DEMO_STUDENTS,
  FOOD_CHAIN_WORKSHEET,
} from "./index";
import {
  IngestWireSchema,
  ProviderStudentProfileSchema,
  StudentProfileSchema,
  WorksheetSchema,
} from "./schemas";

describe("domain persistence schemas and fixtures", () => {
  it("exposes exactly the six approved accommodation IDs", () => {
    expect(ACCOMMODATION_IDS).toEqual([
      "simplified_language",
      "chunked_directions",
      "reduced_items",
      "sentence_starters",
      "key_vocab_support",
      "enlarged_format",
    ]);
  });

  it("ships six valid synthetic grade-4 profiles with Alex enlarged-only", () => {
    expect(DEMO_STUDENTS).toHaveLength(6);
    for (const profile of DEMO_STUDENTS) {
      expect(StudentProfileSchema.parse(profile).gradeLevel).toBe(4);
      expect(profile.accommodations.map(({ id }) => id)).toEqual(
        ACCOMMODATION_IDS,
      );
    }

    const alex = DEMO_STUDENTS.find(({ id }) => id === "student-alex");
    expect(
      alex?.accommodations
        .filter(({ enabled }) => enabled)
        .map(({ id }) => id),
    ).toEqual(["enlarged_format"]);
  });

  it("keeps display names and notes out of the strict provider profile", () => {
    const alex = DEMO_STUDENTS[0];
    const providerProfile = {
      id: alex.id,
      gradeLevel: alex.gradeLevel,
      accommodations: alex.accommodations.filter(({ enabled }) => enabled),
    };

    expect(ProviderStudentProfileSchema.safeParse(providerProfile).success).toBe(
      true,
    );
    expect(ProviderStudentProfileSchema.safeParse(alex).success).toBe(false);
    expect(
      ProviderStudentProfileSchema.safeParse({
        id: alex.id,
        gradeLevel: alex.gradeLevel,
        accommodations: alex.accommodations,
      }).success,
    ).toBe(false);
  });

  it("ships a valid ten-question food-chain worksheet", () => {
    expect(WorksheetSchema.safeParse(FOOD_CHAIN_WORKSHEET).success).toBe(true);
    expect(
      FOOD_CHAIN_WORKSHEET.blocks.filter(({ type }) => type === "question"),
    ).toHaveLength(10);
  });

  it("requires nullable wire fields to be present and rejects open-ended keys", () => {
    const valid = {
      title: "One question",
      gradeLevel: 4,
      subject: "Science",
      blocks: [
        {
          type: "question",
          number: null,
          prompt: "What is energy?",
          responseType: "short_text",
          choices: null,
          starter: null,
          skillTags: ["energy-flow"],
        },
      ],
    };

    expect(IngestWireSchema.safeParse(valid).success).toBe(true);
    expect(
      IngestWireSchema.safeParse({
        ...valid,
        blocks: [{ ...valid.blocks[0], starter: undefined }],
      }).success,
    ).toBe(false);
    expect(
      IngestWireSchema.safeParse({ ...valid, providerCommentary: "surprise" })
        .success,
    ).toBe(false);
    expect(
      IngestWireSchema.safeParse({
        ...valid,
        blocks: [{ ...valid.blocks[0], responseType: "multiple_choice", choices: null }],
      }).success,
    ).toBe(false);
    expect(
      IngestWireSchema.safeParse({
        ...valid,
        blocks: [{ ...valid.blocks[0], responseType: "short_text", choices: ["A", "B"] }],
      }).success,
    ).toBe(false);
  });
});
