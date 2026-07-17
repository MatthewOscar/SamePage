import { describe, expect, it } from "vitest";

import {
  FOOD_CHAIN_SOURCE_TEXT,
  FOOD_CHAIN_WORKSHEET,
  canonicalSerialize,
  generateSourceHash,
  normalizeSourceText,
  parseWorksheetText,
  sha256,
  studentFacingContentHash,
  worksheetFromIngestWire,
  type QuestionBlock,
} from "./index";

describe("canonical hashes", () => {
  it("sorts object keys recursively and computes standard SHA-256", async () => {
    expect(
      canonicalSerialize({ z: 1, a: { two: 2, one: 1 }, list: [3, 2] }),
    ).toBe('{"a":{"one":1,"two":2},"list":[3,2],"z":1}');
    expect(await sha256("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    expect(await generateSourceHash({
      sourceText: normalizeSourceText(FOOD_CHAIN_SOURCE_TEXT),
      title: FOOD_CHAIN_WORKSHEET.title,
      gradeLevel: FOOD_CHAIN_WORKSHEET.gradeLevel,
      subject: FOOD_CHAIN_WORKSHEET.subject,
    })).toBe(
      FOOD_CHAIN_WORKSHEET.sourceHash,
    );
  });

  it("hashes student-facing content independently of code IDs", async () => {
    const copy = structuredClone(FOOD_CHAIN_WORKSHEET);
    copy.id = "another-id";
    copy.blocks.forEach((block, index) => {
      block.id = `another-block-${index}`;
      block.skillTags = ["different-internal-tag"];
    });

    expect(await studentFacingContentHash(copy)).toBe(
      await studentFacingContentHash(FOOD_CHAIN_WORKSHEET),
    );
  });
});

describe("deterministic fallback parsing", () => {
  it("parses the sample into ten numbered, skill-tagged questions with stable IDs", async () => {
    const first = await parseWorksheetText(FOOD_CHAIN_SOURCE_TEXT);
    const second = await parseWorksheetText(FOOD_CHAIN_SOURCE_TEXT);
    const questions = first.blocks.filter(
      (block): block is QuestionBlock => block.type === "question",
    );

    expect(first).toEqual(second);
    expect(first.sourceHash).toBe(FOOD_CHAIN_WORKSHEET.sourceHash);
    expect(questions).toHaveLength(10);
    expect(questions.map(({ number }) => number)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
    ]);
    expect(questions.every(({ skillTags }) => skillTags.length > 0)).toBe(true);
  });

  it("materializes provider output with code-owned IDs and metadata overrides", async () => {
    const worksheet = await worksheetFromIngestWire(
      {
        title: "Provider title",
        gradeLevel: 3,
        subject: "General",
        blocks: [
          {
            type: "question",
            number: null,
            prompt: "Why do plants need light?",
            responseType: "short_text",
            choices: null,
            starter: null,
            skillTags: ["producers"],
          },
        ],
      },
      { title: "Teacher title", gradeLevel: 4, subject: "Science" },
    );

    expect(worksheet.title).toBe("Teacher title");
    expect(worksheet.gradeLevel).toBe(4);
    expect(worksheet.subject).toBe("Science");
    expect(worksheet.blocks[0].id).toMatch(/^worksheet-[a-f0-9]{12}-b001$/);
  });

  it("includes authoritative teacher metadata in the source identity", async () => {
    const science = await parseWorksheetText(FOOD_CHAIN_SOURCE_TEXT, {
      title: "Teacher title",
      gradeLevel: 4,
      subject: "Science",
    });
    const reading = await parseWorksheetText(FOOD_CHAIN_SOURCE_TEXT, {
      title: "Teacher title",
      gradeLevel: 3,
      subject: "Reading",
    });

    expect(science.sourceHash).not.toBe(reading.sourceHash);
  });
});
