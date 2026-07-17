import { describe, expect, it } from "vitest";
import {
  DEMO_STUDENTS,
  FOOD_CHAIN_WORKSHEET,
  hashStudentFacingContent,
  type ProviderStudentProfile,
} from "@/domain";
import { generateAdaptations, type GenerationEvent } from "./generation";

describe("deterministic demo generation", () => {
  it("creates reviewable results for the six demo profiles", async () => {
    const students: ProviderStudentProfile[] = DEMO_STUDENTS.map(
      ({ id, gradeLevel, accommodations }) => ({ id, gradeLevel, accommodations: accommodations.filter(({ enabled }) => enabled) }),
    );
    const events: GenerationEvent[] = [];
    const results = await generateAdaptations({
      worksheet: FOOD_CHAIN_WORKSHEET,
      students,
      mode: "recorded_fixture",
      emit: (event) => events.push(event),
    });

    expect(results.size).toBe(6);
    expect([...results.values()].every((result) => result.status !== "failed")).toBe(true);
    expect(events.filter((event) => event.type === "result")).toHaveLength(6);
  });

  it("keeps Alex's student-facing content byte-for-byte equivalent", async () => {
    const alex = DEMO_STUDENTS[0];
    const profile: ProviderStudentProfile = {
      id: alex.id,
      gradeLevel: alex.gradeLevel,
      accommodations: alex.accommodations.filter(({ enabled }) => enabled),
    };
    const results = await generateAdaptations({
      worksheet: FOOD_CHAIN_WORKSHEET,
      students: [profile],
      mode: "recorded_fixture",
      emit: () => undefined,
    });

    await expect(hashStudentFacingContent(results.get(alex.id)!)).resolves.toBe(
      await hashStudentFacingContent(FOOD_CHAIN_WORKSHEET),
    );
    expect(results.get(alex.id)?.changes).toHaveLength(1);
    expect(results.get(alex.id)?.changes[0].kind).toBe("restyle");
  });

  it("rejects the recorded fixture when the worksheet identity changes", async () => {
    const alex = DEMO_STUDENTS[0];
    const worksheet = structuredClone(FOOD_CHAIN_WORKSHEET);
    worksheet.sourceHash = "a".repeat(64);

    await expect(generateAdaptations({
      worksheet,
      students: [{
        id: alex.id,
        gradeLevel: alex.gradeLevel,
        accommodations: alex.accommodations.filter(({ enabled }) => enabled),
      }],
      mode: "recorded_fixture",
      emit: () => undefined,
    })).rejects.toThrow(/canonical demo/i);
  });
});
