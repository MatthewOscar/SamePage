import {
  applyAdaptationPlan,
  createEnlargedAdaptation,
  hasValidationErrors,
  type AdaptedWorksheet,
  type PatchPlan,
  type ProviderProvenance,
  type ProviderStudentProfile,
  type ValidationIssue,
  type Worksheet,
} from "@/domain";
import { RECORDED_GPT56_METADATA } from "@/domain/recorded-gpt56-plans";
import { requestBatchPlans } from "@/server/adaptation-provider";
import { buildDeterministicPatchPlan } from "@/server/deterministic";
import { assertRecordedFixtureInput, getRecordedFixturePlan } from "@/server/recorded-fixture";
import {
  createStructuredProvider,
  getRuntimeInfo,
  normalizeProviderError,
  ProviderError,
  type StructuredProvider,
  type StructuredResponse,
} from "@/server/providers";

export type GenerationEvent =
  | {
      type: "status";
      studentId: string;
      status: "queued" | "generating" | "validating" | "retrying" | "ready" | "failed";
      message?: string;
    }
  | { type: "result"; studentId: string; result: AdaptedWorksheet }
  | { type: "fallback_available"; reason: string }
  | { type: "error"; studentId?: string; message: string }
  | { type: "complete"; succeeded: number; failed: number };

export type EmitGenerationEvent = (event: GenerationEvent) => void;

function activeAccommodationIds(profile: ProviderStudentProfile) {
  return profile.accommodations.filter((item) => item.enabled).map((item) => item.id);
}

function isEnlargedOnly(profile: ProviderStudentProfile) {
  const active = activeAccommodationIds(profile);
  return active.length === 1 && active[0] === "enlarged_format";
}

function provenanceFromResponse(
  response: StructuredResponse,
  latencyMs: number,
): ProviderProvenance {
  const provider =
    response.source === "live_groq"
      ? "groq"
      : response.source === "live_openai"
        ? "openai"
        : "codex";
  return {
    provider,
    model: response.model,
    requestId: response.requestId,
    generatedAt: response.generatedAt,
    latencyMs,
  };
}

function localProvenance(mode: "deterministic" | "recorded_fixture"): ProviderProvenance {
  return {
    provider: mode,
    model: mode === "recorded_fixture" ? RECORDED_GPT56_METADATA.model : "SamePage demo engine v1",
    requestId: null,
    generatedAt: mode === "recorded_fixture"
      ? RECORDED_GPT56_METADATA.recordedAt
      : new Date().toISOString(),
    latencyMs: 0,
  };
}

async function wait(milliseconds: number) {
  await new Promise<void>((resolve) => setTimeout(resolve, milliseconds));
}

async function withinDeadline<T>(promise: Promise<T>, deadlineAt: number): Promise<T> {
  const remaining = deadlineAt - Date.now();
  if (remaining <= 0) throw new ProviderError("timeout", "The generation deadline was reached.");
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => reject(new ProviderError("timeout", "The generation deadline was reached.")),
          remaining,
        );
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

async function requestWithOneTransportRetry(input: {
  worksheet: Worksheet;
  students: ProviderStudentProfile[];
  feedback?: Record<string, ValidationIssue[]>;
  provider: StructuredProvider;
  deadlineAt: number;
}) {
  try {
    return await withinDeadline(requestBatchPlans({
      worksheet: input.worksheet,
      students: input.students,
      validatorFeedback: input.feedback,
      provider: input.provider,
    }), input.deadlineAt);
  } catch (error) {
    const normalized = normalizeProviderError(error);
    if (!new Set(["rate_limited", "unavailable", "timeout"]).has(normalized.code)) throw normalized;
    const delay = normalized.retryAfterMs ?? 650;
    if (Date.now() + delay + 1_000 >= input.deadlineAt) throw normalized;
    await wait(delay);
    return withinDeadline(requestBatchPlans({
      worksheet: input.worksheet,
      students: input.students,
      validatorFeedback: input.feedback,
      provider: input.provider,
    }), input.deadlineAt);
  }
}

async function applyPlan(input: {
  worksheet: Worksheet;
  profile: ProviderStudentProfile;
  plan: PatchPlan;
  provenance: ProviderProvenance;
  retryCount: number;
}) {
  return applyAdaptationPlan(input.worksheet, input.profile, input.plan, {
    provenance: input.provenance,
    retryCount: input.retryCount,
  });
}

export async function generateAdaptations(input: {
  worksheet: Worksheet;
  students: ProviderStudentProfile[];
  mode: "live" | "recorded_fixture";
  emit: EmitGenerationEvent;
  onAcceptedPlan?: (plan: PatchPlan) => void;
}): Promise<Map<string, AdaptedWorksheet>> {
  const deadlineAt = Date.now() + 52_000;
  const completed = new Map<string, AdaptedWorksheet>();
  const provider = input.mode === "live" ? createStructuredProvider() : null;
  if (input.mode === "live" && !provider) {
    throw new ProviderError(
      "not_configured",
      getRuntimeInfo().configurationError ?? "The live AI provider is not configured.",
    );
  }
  const layoutOnly = input.students.filter(isEnlargedOnly);
  const contentProfiles = input.students.filter((student) => !isEnlargedOnly(student));
  if (input.mode === "recorded_fixture") {
    input.students.forEach((profile) => assertRecordedFixtureInput(input.worksheet, profile));
  }
  const recordedPlans = input.mode === "recorded_fixture"
    ? new Map((await Promise.all(contentProfiles.map(async (profile) => [
        profile.id,
        await getRecordedFixturePlan(input.worksheet, profile),
      ] as const))))
    : null;

  for (const profile of layoutOnly) {
    input.emit({ type: "status", studentId: profile.id, status: "validating", message: "Checking exact text match" });
    const result = await createEnlargedAdaptation(input.worksheet, profile, {
      provenance: localProvenance(input.mode === "recorded_fixture" ? "recorded_fixture" : "deterministic"),
    });
    completed.set(profile.id, result);
    input.emit({ type: "result", studentId: profile.id, result });
    input.emit({ type: "status", studentId: profile.id, status: "ready", message: "Exact text match verified" });
  }

  if (contentProfiles.length === 0) return completed;

  if (!provider) {
    for (const profile of contentProfiles) {
      input.emit({ type: "status", studentId: profile.id, status: "generating", message: "Applying the transparent demo engine" });
      const plan = input.mode === "recorded_fixture"
        ? recordedPlans?.get(profile.id)
        : buildDeterministicPatchPlan(input.worksheet, profile);
      if (!plan) throw new Error("Recorded fixture plan is missing.");
      input.emit({ type: "status", studentId: profile.id, status: "validating", message: "Running classroom checks" });
      const result = await applyPlan({
        worksheet: input.worksheet,
        profile,
        plan,
        provenance: localProvenance(input.mode === "recorded_fixture" ? "recorded_fixture" : "deterministic"),
        retryCount: 0,
      });
      completed.set(profile.id, result);
      input.emit({ type: "result", studentId: profile.id, result });
      input.emit({
        type: "status",
        studentId: profile.id,
        status: result.status === "ready" ? "ready" : "failed",
        message: result.status === "ready" ? "Ready for teacher review" : "Review the validation findings",
      });
    }
    return completed;
  }

  let remaining = [...contentProfiles];
  let feedback: Record<string, ValidationIssue[]> | undefined;
  let lastResults = new Map<string, AdaptedWorksheet>();

  for (let semanticAttempt = 0; semanticAttempt <= 2 && remaining.length > 0; semanticAttempt += 1) {
    for (const profile of remaining) {
      const repairCodes = feedback?.[profile.id]?.map(({ code }) => code).join(", ");
      input.emit({
        type: "status",
        studentId: profile.id,
        status: semanticAttempt === 0 ? "generating" : "retrying",
        message: semanticAttempt === 0
          ? "Planning selected supports"
          : `Repairing ${repairCodes || "validation issues"} · attempt ${semanticAttempt + 1}`,
      });
    }

    const startedAt = Date.now();
    const batch = await requestWithOneTransportRetry({
      worksheet: input.worksheet,
      students: remaining,
      feedback,
      provider,
      deadlineAt,
    });
    const provenance = provenanceFromResponse(batch.response, Date.now() - startedAt);
    const plans = new Map(batch.wire.plans.map((plan) => [plan.studentId, plan]));
    const failed: ProviderStudentProfile[] = [];
    const nextFeedback: Record<string, ValidationIssue[]> = {};
    lastResults = new Map();

    for (const profile of remaining) {
      input.emit({ type: "status", studentId: profile.id, status: "validating", message: "Running deterministic checks" });
      const plan = plans.get(profile.id);
      if (!plan) {
        failed.push(profile);
        nextFeedback[profile.id] = [
          {
            code: "missing_student_plan",
            severity: "error",
            message: "The provider did not return a plan for this profile.",
            accommodationId: null,
            blockId: null,
          },
        ];
        continue;
      }

      try {
        const result = await applyPlan({
          worksheet: input.worksheet,
          profile,
          plan,
          provenance,
          retryCount: semanticAttempt,
        });
        lastResults.set(profile.id, result);
        if (hasValidationErrors(result.issues)) {
          failed.push(profile);
          nextFeedback[profile.id] = result.issues.filter((item) => item.severity === "error");
          continue;
        }
        input.onAcceptedPlan?.(structuredClone(plan));
        completed.set(profile.id, result);
        input.emit({ type: "result", studentId: profile.id, result });
        input.emit({ type: "status", studentId: profile.id, status: "ready", message: "Ready for teacher review" });
      } catch (error) {
        failed.push(profile);
        nextFeedback[profile.id] =
          error && typeof error === "object" && "issues" in error
            ? (error as { issues: ValidationIssue[] }).issues
            : [
                {
                  code: "patch_application_failed",
                  severity: "error",
                  message: "The adaptation plan could not be applied safely.",
                  accommodationId: null,
                  blockId: null,
                },
              ];
      }
    }

    remaining = failed;
    feedback = nextFeedback;
  }

  for (const profile of remaining) {
    const last = lastResults.get(profile.id);
    if (last) {
      const failedResult: AdaptedWorksheet = { ...last, status: "failed" };
      completed.set(profile.id, failedResult);
      input.emit({ type: "result", studentId: profile.id, result: failedResult });
    }
    input.emit({
      type: "status",
      studentId: profile.id,
      status: "failed",
      message: "Could not satisfy every deterministic check after three attempts",
    });
  }

  return completed;
}

export function isProviderAvailabilityError(error: unknown) {
  const normalized = error instanceof ProviderError ? error : normalizeProviderError(error);
  return new Set([
    "rate_limited",
    "unavailable",
    "timeout",
    "not_configured",
    "incomplete",
    "refusal",
    "invalid_response",
  ]).has(normalized.code);
}
