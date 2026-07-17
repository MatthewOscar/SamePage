import type { NextRequest } from "next/server";
import { ZodError } from "zod";
import {
  FOOD_CHAIN_WORKSHEET,
  hashStudentFacingContent,
} from "@/domain";
import { GenerateRequestSchema } from "@/server/api-schemas";
import {
  generateAdaptations,
  isProviderAvailabilityError,
  type GenerationEvent,
} from "@/server/generation";
import { assertSameOrigin, NO_STORE_HEADERS } from "@/server/http";
import { verifyWorkflowToken } from "@/server/quota";
import { estimateWorkflowTokens } from "@/server/token-budget";

export const runtime = "nodejs";
export const maxDuration = 60;

const encoder = new TextEncoder();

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

    if (input.mode === "recorded_fixture" && !isCanonicalSample) {
      return new Response(JSON.stringify({ error: "Recorded output is available only for the exact sample worksheet." }), {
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

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const emit = (event: GenerationEvent) => {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        };

        void (async () => {
          try {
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
            if (isCanonicalSample && input.mode === "live" && isProviderAvailabilityError(error)) {
              emit({ type: "fallback_available", reason: "Live AI is unavailable. You can explicitly use the transparent sample fallback." });
            }
            input.students.forEach((student) => {
              emit({ type: "error", studentId: student.id, message });
              emit({ type: "status", studentId: student.id, status: "failed", message });
            });
            emit({ type: "complete", succeeded: 0, failed: input.students.length });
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
