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
  const liveAiEnabled = process.env.LIVE_AI_ENABLED !== "false";

  if (requested === "codex") {
    return {
      provider: "codex",
      model: process.env.CODEX_MODEL || "gpt-5.6-terra",
      mode: "local",
      configured: liveAiEnabled && !process.env.VERCEL && process.env.NODE_ENV !== "production",
      recordedFixtureAvailable,
      customWorkflowsEnabled,
      configurationError: !liveAiEnabled ? "Live AI is paused." : process.env.VERCEL || process.env.NODE_ENV === "production" ? "Codex CLI is local-only." : null,
    };
  }
  if (requested === "openai") {
    return {
      provider: "openai",
      model: process.env.OPENAI_MODEL || "gpt-5.6",
      mode: "live",
      configured: liveAiEnabled && Boolean(process.env.OPENAI_API_KEY),
      recordedFixtureAvailable,
      customWorkflowsEnabled,
      configurationError: !liveAiEnabled ? "Live AI is paused." : process.env.OPENAI_API_KEY ? null : "OPENAI_API_KEY is not configured.",
    };
  }
  if (requested === "groq") {
    return {
      provider: "groq",
      model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
      mode: "live",
      configured: liveAiEnabled && Boolean(process.env.GROQ_API_KEY),
      recordedFixtureAvailable,
      customWorkflowsEnabled,
      configurationError: !liveAiEnabled ? "Live AI is paused." : process.env.GROQ_API_KEY ? null : "GROQ_API_KEY is not configured.",
    };
  }
  return {
    provider: "groq",
    model: process.env.GROQ_MODEL || "openai/gpt-oss-120b",
    mode: "live",
    configured: false,
    recordedFixtureAvailable,
    customWorkflowsEnabled,
    configurationError: `Unsupported AI_PROVIDER value: ${requested}.`,
  };
}

export function createStructuredProvider(): StructuredProvider | null {
  const runtime = getRuntimeInfo();
  if (!runtime.configured) return null;
  if (runtime.provider === "groq") return new GroqProvider();
  if (runtime.provider === "openai") return new OpenAIProvider();
  if (runtime.provider === "codex") return new CodexCliProvider();
  return null;
}
