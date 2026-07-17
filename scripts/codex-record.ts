import { DEMO_STUDENTS, FOOD_CHAIN_WORKSHEET } from "../src/domain/fixtures";
import type { AdaptedWorksheet, PatchPlan, ProviderStudentProfile } from "../src/domain/types";
import { generateAdaptations } from "../src/server/generation";

process.env.AI_PROVIDER = "codex";
process.env.CODEX_MODEL = process.env.CODEX_MODEL || "gpt-5.6-terra";

async function main() {
  const requestedIds = new Set(
    (process.env.CODEX_STUDENT_IDS ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
  const profiles: ProviderStudentProfile[] = DEMO_STUDENTS
    .filter(({ id }) => requestedIds.size === 0 || requestedIds.has(id))
    .map((student) => ({
    id: student.id,
    gradeLevel: student.gradeLevel,
    accommodations: student.accommodations.filter(({ enabled }) => enabled),
    }));
  if (profiles.length === 0) throw new Error("No canonical profiles matched CODEX_STUDENT_IDS.");
  const plans = new Map<string, PatchPlan>();

  const results = new Map<string, AdaptedWorksheet>();
  for (const profile of profiles) {
    const current = await generateAdaptations({
      worksheet: FOOD_CHAIN_WORKSHEET,
      students: [profile],
      mode: "live",
      onAcceptedPlan: (plan) => plans.set(plan.studentId, plan),
      emit: (event) => {
        if (event.type === "status") {
          console.error(`[${event.studentId}] ${event.status}: ${event.message ?? ""}`);
        }
      },
    });
    for (const [id, result] of current) results.set(id, result);
  }

  const failed = [...results.values()].filter((result) => result.status === "failed");
  const expectedPlans = profiles.filter(({ id }) => id !== "student-alex").length;
  console.log(JSON.stringify({
    plans: profiles.flatMap(({ id }) => {
      const plan = plans.get(id);
      return plan ? [plan] : [];
    }),
    failures: failed.map(({ studentId, issues }) => ({
      studentId,
      issues: issues.map(({ code, message }) => ({ code, message })),
    })),
  }, null, 2));

  if (results.size !== profiles.length || failed.length > 0 || plans.size !== expectedPlans) {
    throw new Error(
      `Expected ${profiles.length} reviewable results and ${expectedPlans} content plans; received ${results.size}, ${failed.length} failed, and ${plans.size} plans.`,
    );
  }
}

void main();
