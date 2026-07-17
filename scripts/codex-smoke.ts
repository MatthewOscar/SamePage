import { DEMO_STUDENTS, FOOD_CHAIN_WORKSHEET } from "../src/domain/fixtures";
import type { ProviderStudentProfile } from "../src/domain/types";
import { generateAdaptations } from "../src/server/generation";

process.env.AI_PROVIDER = "codex";
process.env.CODEX_MODEL = process.env.CODEX_MODEL || "gpt-5.6-terra";

async function main() {
  const maya = DEMO_STUDENTS.find(({ id }) => id === "student-maya");
  if (!maya) throw new Error("The canonical Maya profile is missing.");

  const profile: ProviderStudentProfile = {
    id: maya.id,
    gradeLevel: maya.gradeLevel,
    accommodations: maya.accommodations.filter(({ enabled }) => enabled),
  };

  const results = await generateAdaptations({
    worksheet: FOOD_CHAIN_WORKSHEET,
    students: [profile],
    mode: "live",
    emit: (event) => {
      if (event.type === "status") {
        console.log(`[${event.studentId}] ${event.status}: ${event.message ?? ""}`);
      }
    },
  });

  const result = results.get(profile.id);
  if (!result || result.status === "failed") {
    throw new Error("Codex CLI smoke generation did not produce a reviewable worksheet.");
  }

  console.log(JSON.stringify({
    provider: result.provenance.provider,
    model: result.provenance.model,
    status: result.status,
    changes: result.changes.length,
    retryCount: result.retryCount,
    validationErrors: result.issues.filter(({ severity }) => severity === "error").map(({ code }) => code),
  }, null, 2));
}

void main();
