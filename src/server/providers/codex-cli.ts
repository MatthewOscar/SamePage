import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { normalizeProviderError, ProviderError } from "./errors";
import type { StructuredProvider, StructuredRequest, StructuredResponse } from "./types";

const execFileAsync = promisify(execFile);

export class CodexCliProvider implements StructuredProvider {
  readonly source = "live_codex" as const;
  readonly model: string;

  constructor(model = process.env.CODEX_MODEL) {
    if (process.env.VERCEL || process.env.NODE_ENV === "production") {
      throw new ProviderError("not_configured", "Codex CLI is intentionally disabled in production.");
    }
    this.model = model || "gpt-5.6";
  }

  async complete<T>(request: StructuredRequest): Promise<StructuredResponse<T>> {
    const directory = await mkdtemp(join(tmpdir(), "samepage-codex-"));
    const schemaPath = join(directory, "schema.json");
    const outputPath = join(directory, "output.json");

    try {
      await writeFile(schemaPath, JSON.stringify(request.schema), "utf8");
      const prompt = `${request.system}\n\n${request.prompt}`;

      await execFileAsync(
        "codex",
        [
          "exec",
          prompt,
          "--ephemeral",
          "--sandbox",
          "read-only",
          "--model",
          this.model,
          "--output-schema",
          schemaPath,
          "-o",
          outputPath,
        ],
        {
          cwd: process.cwd(),
          timeout: 55_000,
          maxBuffer: 2 * 1024 * 1024,
          env: process.env,
        },
      );

      const output = await readFile(outputPath, "utf8");
      return {
        data: JSON.parse(output) as T,
        source: this.source,
        model: this.model,
        requestId: null,
        generatedAt: new Date().toISOString(),
      };
    } catch (error) {
      throw normalizeProviderError(error);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
}
