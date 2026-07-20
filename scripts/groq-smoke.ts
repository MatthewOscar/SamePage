import { DEMO_STUDENTS, FOOD_CHAIN_WORKSHEET } from "../src/domain/fixtures";
import type { ProviderStudentProfile } from "../src/domain/types";
import { generateAdaptations } from "../src/server/generation";

process.env.AI_PROVIDER = "groq";

async function main() {
  if (!process.env.GROQ_API_KEY) throw new Error("GROQ_API_KEY is not configured.");
  const priya = DEMO_STUDENTS.find(({ id }) => id === "student-priya");
  if (!priya) throw new Error("The canonical Priya profile is missing.");

  const requestedIds = (process.env.GROQ_SMOKE_STUDENT_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  const selected = requestedIds.length > 0
    ? requestedIds.map((id) => {
        const student = DEMO_STUDENTS.find((candidate) => candidate.id === id);
        if (!student) throw new Error(`Unknown canonical student ID: ${id}`);
        return student;
      })
    : process.env.GROQ_SMOKE_ALL === "1"
      ? DEMO_STUDENTS
      : [priya];
  const profiles: ProviderStudentProfile[] = selected.map((student) => ({
    id: student.id,
    gradeLevel: student.gradeLevel,
    accommodations: student.accommodations.filter(({ enabled }) => enabled),
  }));
  const results = await generateAdaptations({
    worksheet: FOOD_CHAIN_WORKSHEET,
    students: profiles,
    mode: "live",
    emit: (event) => {
      if (event.type === "status") {
        console.log(`[${event.studentId}] ${event.status}: ${event.message ?? ""}`);
      }
    },
  });

  const failed = [...results.values()].filter(({ status }) => status === "failed");
  if (results.size !== profiles.length || failed.length > 0) {
    const codes = failed.flatMap(({ issues }) => issues.map(({ code }) => code)).join(", ") || "missing result";
    throw new Error(`Groq smoke generation was not reviewable: ${codes}`);
  }

  const liveResult = [...results.values()].find(({ provenance }) => provenance.provider === "groq");
  console.log(JSON.stringify({
    provider: liveResult?.provenance.provider ?? null,
    model: liveResult?.provenance.model ?? null,
    requestId: liveResult?.provenance.requestId ?? null,
    students: results.size,
    statuses: [...results.values()].map(({ studentId, status }) => ({ studentId, status })),
    changes: [...results.values()].reduce((total, result) => total + result.changes.length, 0),
    retryCount: Math.max(...[...results.values()].map(({ retryCount }) => retryCount)),
    validationErrors: [...results.values()].flatMap(({ issues }) => issues)
      .filter(({ severity }) => severity === "error")
      .map(({ code }) => code),
  }, null, 2));
}

void main();
