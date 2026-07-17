import { ZodError } from "zod";
import { FOOD_CHAIN_SOURCE_TEXT, FOOD_CHAIN_WORKSHEET } from "@/domain/fixtures";
import { normalizeSourceText } from "@/domain/hash";
import { validateWorksheetStructure } from "@/domain/validation";
import { IngestRequestSchema } from "@/server/api-schemas";
import { assertSameOrigin, jsonNoStore } from "@/server/http";
import { ingestWorksheet } from "@/server/ingest";
import { reserveCustomWorkflow, rollbackCustomWorkflow } from "@/server/quota";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(request: Request) {
  let reservationKey: string | null = null;
  let responseCookie: string | null = null;
  try {
    assertSameOrigin(request);
    const input = IngestRequestSchema.parse(await request.json());
    const isCanonicalSample =
      input.sourceKind === "sample" &&
      normalizeSourceText(input.sourceText) === normalizeSourceText(FOOD_CHAIN_SOURCE_TEXT) &&
      input.title === FOOD_CHAIN_WORKSHEET.title &&
      input.gradeLevel === FOOD_CHAIN_WORKSHEET.gradeLevel &&
      input.subject === FOOD_CHAIN_WORKSHEET.subject;

    let workflowToken: string | null = null;
    let setCookie: string | null = null;
    if (!isCanonicalSample) {
      const quota = await reserveCustomWorkflow(request as Parameters<typeof reserveCustomWorkflow>[0]);
      if (!quota.allowed) {
        return jsonNoStore(
          { error: quota.reason, code: "custom_quota_exhausted" },
          { status: 429, headers: quota.setCookie ? { "Set-Cookie": quota.setCookie } : undefined },
        );
      }
      workflowToken = quota.workflowToken;
      setCookie = quota.setCookie;
      responseCookie = quota.setCookie;
      reservationKey = quota.reservationKey ?? null;
    }

    const result = isCanonicalSample
      ? {
          worksheet: structuredClone(FOOD_CHAIN_WORKSHEET),
          provenance: {
            provider: "deterministic" as const,
            model: "SamePage canonical parser v1",
            requestId: null,
            generatedAt: new Date().toISOString(),
            latencyMs: 0,
          },
          fallbackReason: null,
        }
      : await ingestWorksheet(input, {
          allowDeterministic: process.env.NODE_ENV !== "production",
        });

    const structureIssues = validateWorksheetStructure(result.worksheet);
    if (structureIssues.some(({ severity }) => severity === "error")) {
      throw new Error("The worksheet structure is incomplete or inconsistent.");
    }

    return jsonNoStore(
      {
        ...result,
        workflowToken,
        isCanonicalSample,
      },
      { headers: setCookie ? { "Set-Cookie": setCookie } : undefined },
    );
  } catch (error) {
    await rollbackCustomWorkflow(reservationKey);
    if (error instanceof ZodError) {
      return jsonNoStore(
        { error: "Check the worksheet fields and try again.", code: "invalid_request", issues: error.issues },
        { status: 400, headers: responseCookie ? { "Set-Cookie": responseCookie } : undefined },
      );
    }
    const message = error instanceof Error ? error.message : "The worksheet could not be parsed.";
    return jsonNoStore(
      { error: message, code: "ingest_failed" },
      { status: 503, headers: responseCookie ? { "Set-Cookie": responseCookie } : undefined },
    );
  }
}
