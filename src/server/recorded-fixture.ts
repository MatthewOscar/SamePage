import { RECORDED_GPT56_PLANS } from "@/domain/recorded-gpt56-plans";
import { BatchTransformWireSchema, PatchPlanSchema } from "@/domain/schemas";
import { canonicalSerialize, sha256 } from "@/domain/hash";
import { DEMO_STUDENTS, FOOD_CHAIN_WORKSHEET } from "@/domain/fixtures";
import type { PatchPlan, ProviderStudentProfile, Worksheet } from "@/domain/types";
import { strictJsonSchema } from "@/server/json-schema";

const RECORDED_SCHEMA_DIGEST = "9e5b5beb153850fdfffebc6686ffeaa94b16e4273da315a92c6d3be955ac0625";

const RECORDED_PLAN_DIGESTS: Record<string, string> = {
  "student-maya": "77178645a990e22c559727bf310e06fce532cfe59ca789b0b6995069d58208bd",
  "student-jordan": "51d5aa0a6156d1dc21ed183602b8ad67d436d3e45e485ee40bf2edb5276c99e1",
  "student-priya": "37b0394e8e23abce0d2af896a0982dcec479555a2cc4e69f7d18d0af32812038",
  "student-mateo": "852c58c7abcef5b802c00402cb443f7e7539159196b1c9f686db75cbcbd74fd5",
  "student-zoe": "4775461bb44c3283db98739023b4d98d90404fdd409a506d74758939a5781104",
};

function canonicalProfile(studentId: string): ProviderStudentProfile | null {
  const student = DEMO_STUDENTS.find(({ id }) => id === studentId);
  return student
    ? {
        id: student.id,
        gradeLevel: student.gradeLevel,
        accommodations: student.accommodations.filter(({ enabled }) => enabled),
      }
    : null;
}

export function assertRecordedFixtureInput(
  worksheet: Worksheet,
  profile: ProviderStudentProfile,
) {
  const expectedProfile = canonicalProfile(profile.id);
  if (
    canonicalSerialize(worksheet) !== canonicalSerialize(FOOD_CHAIN_WORKSHEET) ||
    !expectedProfile ||
    canonicalSerialize(profile) !== canonicalSerialize(expectedProfile)
  ) {
    throw new Error("Recorded fixture input does not match the canonical demo.");
  }
}

/**
 * Returns only the digest-locked GPT-5.6 plan recorded for the canonical
 * sample. This deliberately refuses custom inputs, schema revisions, and any
 * changed fixture artifact.
 */
export async function getRecordedFixturePlan(
  worksheet: Worksheet,
  profile: ProviderStudentProfile,
): Promise<PatchPlan> {
  assertRecordedFixtureInput(worksheet, profile);

  const schemaDigest = await sha256(
    canonicalSerialize(strictJsonSchema(BatchTransformWireSchema)),
  );
  if (schemaDigest !== RECORDED_SCHEMA_DIGEST) {
    throw new Error("Recorded fixture schema digest does not match.");
  }

  const plan = RECORDED_GPT56_PLANS[profile.id];
  if (!plan) throw new Error("Recorded fixture content plan is unavailable.");
  PatchPlanSchema.parse(plan);
  const planDigest = await sha256(canonicalSerialize(plan));
  if (planDigest !== RECORDED_PLAN_DIGESTS[profile.id]) {
    throw new Error("Recorded fixture plan digest does not match.");
  }
  return structuredClone(plan);
}

export const RECORDED_FIXTURE_SCHEMA_DIGEST = RECORDED_SCHEMA_DIGEST;
