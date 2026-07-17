import { ZodError } from "zod";
import { FOOD_CHAIN_SOURCE_TEXT } from "@/domain/fixtures";
import { normalizeSourceText } from "@/domain/hash";
import { IngestRequestSchema } from "@/server/api-schemas";
import { assertSameOrigin, jsonNoStore } from "@/server/http";
import { ingestWorksheet } from "@/server/ingest";
import { reserveCustomWorkflow } from "@/server/quota";

export const runtime = "nodejs";
export const maxDuration = 30;

export async function POST(request: Request) {
  try {
    assertSameOrigin(request);
    const input = IngestRequestSchema.parse(await request.json());
    const isCanonicalSample =
      input.sourceKind === "sample" &&
      normalizeSourceText(input.sourceText) === normalizeSourceText(FOOD_CHAIN_SOURCE_TEXT);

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
    }

    const result = await ingestWorksheet(input, {
      allowDeterministic: isCanonicalSample || process.env.NODE_ENV !== "production",
    });

    return jsonNoStore(
      {
        ...result,
        workflowToken,
        isCanonicalSample,
      },
      { headers: setCookie ? { "Set-Cookie": setCookie } : undefined },
    );
  } catch (error) {
    if (error instanceof ZodError) {
      return jsonNoStore(
        { error: "Check the worksheet fields and try again.", code: "invalid_request", issues: error.issues },
        { status: 400 },
      );
    }
    const message = error instanceof Error ? error.message : "The worksheet could not be parsed.";
    return jsonNoStore({ error: message, code: "ingest_failed" }, { status: 503 });
  }
}
