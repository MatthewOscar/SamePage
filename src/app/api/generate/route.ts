import type { NextRequest } from "next/server";
import { ZodError } from "zod";
import {
  DEMO_STUDENTS,
  FOOD_CHAIN_WORKSHEET,
  canonicalSerialize,
  hashStudentFacingContent,
} from "@/domain";
import type { ProviderStudentProfile } from "@/domain";
import { GenerateRequestSchema } from "@/server/api-schemas";
import {
  generateAdaptations,
  isProviderAvailabilityError,
  type GenerationEvent,
} from "@/server/generation";
import { assertSameOrigin, NO_STORE_HEADERS } from "@/server/http";
import { reserveLiveProviderRequest, verifyWorkflowToken } from "@/server/quota";
import { estimateWorkflowTokens } from "@/server/token-budget";
import { getRuntimeInfo, ProviderError } from "@/server/providers";

export const runtime = "nodejs";
export const maxDuration = 60;

const encoder = new TextEncoder();

function matchesRecordedProfile(profile: ProviderStudentProfile) {
  const fixture = DEMO_STUDENTS.find(({ id }) => id === profile.id);
  if (!fixture) return false;
  const expected: ProviderStudentProfile = {
    id: fixture.id,
    gradeLevel: fixture.gradeLevel,
    accommodations: fixture.accommodations.filter(({ enabled }) => enabled),
  };
  return canonicalSerialize(profile) === canonicalSerialize(expected);
}

export async function POST(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (contentLength > 160_000) {
      return new Response(JSON.stringify({ error: "Generation request is too large." }), {
        status: 413,
        headers: { "Content-Type": "application/json", ...NO_STORE_HEADERS },
      });
    }

    const input = GenerateRequestSchema.parse(await request.json());
    const [requestContentHash, fixtureContentHash] = await Promise.all([
      hashStudentFacingContent(input.worksheet),
      hashStudentFacingContent(FOOD_CHAIN_WORKSHEET),
    ]);
    const isCanonicalSample =
      input.worksheet.sourceHash === FOOD_CHAIN_WORKSHEET.sourceHash &&
      requestContentHash === fixtureContentHash;

    const isRecordedFixtureRequest =
      isCanonicalSample && input.students.every(matchesRecordedProfile);

    if (input.mode === "recorded_fixture" && process.env.RECORDED_FIXTURE_ENABLED === "false") {
      return new Response(JSON.stringify({ error: "Recorded demo output is disabled for this deployment." }), {
        status: 503,
        headers: { "Content-Type": "application/json", ...NO_STORE_HEADERS },
      });
    }
    if (input.mode === "recorded_fixture" && !isRecordedFixtureRequest) {
      return new Response(JSON.stringify({ error: "Recorded output is available only for exact sample worksheet profiles." }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...NO_STORE_HEADERS },
      });
    }
    if (!isCanonicalSample && process.env.NODE_ENV === "production" && !verifyWorkflowToken(input.workflowToken)) {
      return new Response(JSON.stringify({ error: "This custom workflow token is missing or expired." }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...NO_STORE_HEADERS },
      });
    }

    const budget = estimateWorkflowTokens({ worksheet: input.worksheet, students: input.students });
    if (!budget.withinBudget) {
      return new Response(
        JSON.stringify({
          error: "This worksheet is too large for the public generation budget. Shorten it and try again.",
          code: "token_budget_exceeded",
          budget,
        }),
        { status: 413, headers: { "Content-Type": "application/json", ...NO_STORE_HEADERS } },
      );
    }

    let liveLimitReason: string | null = null;
    let liveLimitCookie: string | null = null;
    if (input.mode === "live" && getRuntimeInfo().configured) {
      const liveLimit = await reserveLiveProviderRequest(request);
      liveLimitReason = liveLimit.allowed ? null : liveLimit.reason;
      liveLimitCookie = liveLimit.setCookie;
    }

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const succeededIds = new Set<string>();
        const emit = (event: GenerationEvent) => {
          if (event.type === "result" && event.result.status !== "failed") {
            succeededIds.add(event.studentId);
          }
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        };

        void (async () => {
          try {
            if (liveLimitReason) {
              throw new ProviderError("rate_limited", liveLimitReason);
            }
            input.students.forEach((student) =>
              emit({ type: "status", studentId: student.id, status: "queued", message: "Waiting to start" }),
            );
            const results = await generateAdaptations({
              worksheet: input.worksheet,
              students: input.students,
              mode: input.mode,
              emit,
            });
            const succeeded = [...results.values()].filter((result) => result.status !== "failed").length;
            emit({ type: "complete", succeeded, failed: input.students.length - succeeded });
          } catch (error) {
            const message = error instanceof Error ? error.message : "Generation failed.";
            if (
              isCanonicalSample &&
              input.mode === "live" &&
              process.env.RECORDED_FIXTURE_ENABLED !== "false" &&
              isProviderAvailabilityError(error)
            ) {
              const reason = error instanceof Error
                ? error.message
                : "Live AI is unavailable.";
              emit({
                type: "fallback_available",
                reason: `${reason} You can explicitly use the transparent sample fallback.`,
              });
            }
            input.students.filter((student) => !succeededIds.has(student.id)).forEach((student) => {
              emit({ type: "error", studentId: student.id, message });
              emit({ type: "status", studentId: student.id, status: "failed", message });
            });
            emit({ type: "complete", succeeded: succeededIds.size, failed: input.students.length - succeededIds.size });
          } finally {
            controller.close();
          }
        })();
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store, max-age=0",
        ...(liveLimitCookie ? { "Set-Cookie": liveLimitCookie } : {}),
      },
    });
  } catch (error) {
    const message = error instanceof ZodError ? "Check the selected worksheet and profiles." : "Generation could not start.";
    return new Response(JSON.stringify({ error: message }), {
      status: error instanceof ZodError ? 400 : 500,
      headers: { "Content-Type": "application/json", ...NO_STORE_HEADERS },
    });
  }
}
