import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { normalizeProviderError, ProviderError } from "./errors";
import type { StructuredProvider, StructuredRequest, StructuredResponse } from "./types";

function executeCodex(args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = execFile(
      "codex",
      args,
      {
        cwd: process.cwd(),
        timeout: 44_000,
        maxBuffer: 2 * 1024 * 1024,
        env: process.env,
        encoding: "utf8",
      },
      (error, stdout, stderr) => {
        if (!error) {
          resolve();
          return;
        }
        reject(Object.assign(error, { stdout, stderr }));
      },
    );

    // `codex exec` otherwise waits for optional additional stdin after the
    // positional prompt when launched from a non-interactive Node process.
    child.stdin?.end();
  });
}

function reportLocalDebug(error: unknown) {
  if (process.env.CODEX_DEBUG !== "1") return;
  const candidate = error as {
    code?: string | number;
    signal?: string;
    killed?: boolean;
    message?: string;
    stderr?: string;
  };
  console.error("[samepage:codex-cli]", {
    code: candidate.code,
    signal: candidate.signal,
    killed: candidate.killed,
    message: candidate.message,
    stderr: candidate.stderr?.slice(-4_000),
  });
}

export class CodexCliProvider implements StructuredProvider {
  readonly source = "live_codex" as const;
  readonly model: string;

  constructor(model = process.env.CODEX_MODEL) {
    if (process.env.VERCEL || process.env.NODE_ENV === "production") {
      throw new ProviderError("not_configured", "Codex CLI is intentionally disabled in production.");
    }
    this.model = model || "gpt-5.6-terra";
  }

  async complete<T>(request: StructuredRequest): Promise<StructuredResponse<T>> {
    const directory = await mkdtemp(join(tmpdir(), "samepage-codex-"));
    const schemaPath = join(directory, "schema.json");
    const outputPath = join(directory, "output.json");

    try {
      await writeFile(schemaPath, JSON.stringify(request.schema), "utf8");
      const prompt = `${request.system}\n\n${request.prompt}`;

      await executeCodex(
        [
          "exec",
          "--ignore-user-config",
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
      reportLocalDebug(error);
      throw normalizeProviderError(error);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
}
