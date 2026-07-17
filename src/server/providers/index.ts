import { CodexCliProvider } from "./codex-cli";
import { GroqProvider } from "./groq";
import { OpenAIProvider } from "./openai";
import type { RuntimeInfo, StructuredProvider } from "./types";

export * from "./errors";
export * from "./types";

export function getRuntimeInfo(): RuntimeInfo {
  const requested = process.env.AI_PROVIDER || "groq";
  const recordedFixtureAvailable = process.env.RECORDED_FIXTURE_ENABLED !== "false";
  const customWorkflowsEnabled = process.env.CUSTOM_WORKFLOWS_ENABLED !== "false";

  if (requested === "codex") {
    return {
      provider: "codex",
      model: process.env.CODEX_MODEL || "gpt-5.6",
      mode: "local",
      configured: !process.env.VERCEL && process.env.NODE_ENV !== "production",
      recordedFixtureAvailable,
      customWorkflowsEnabled,
    };
  }
  if (requested === "openai") {
    return {
      provider: "openai",
      model: process.env.OPENAI_MODEL || "gpt-5.6",
      mode: "live",
      configured: Boolean(process.env.OPENAI_API_KEY),
      recordedFixtureAvailable,
      customWorkflowsEnabled,
    };
  }
  if (requested === "groq" && process.env.GROQ_API_KEY) {
    return {
      provider: "groq",
      model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
      mode: "live",
      configured: true,
      recordedFixtureAvailable,
      customWorkflowsEnabled,
    };
  }
  return {
    provider: "deterministic",
    model: "SamePage demo engine",
    mode: "local",
    configured: true,
    recordedFixtureAvailable,
    customWorkflowsEnabled,
  };
}

export function createStructuredProvider(): StructuredProvider | null {
  const runtime = getRuntimeInfo();
  if (runtime.provider === "groq") return new GroqProvider();
  if (runtime.provider === "openai") return new OpenAIProvider();
  if (runtime.provider === "codex") return new CodexCliProvider();
  return null;
}
