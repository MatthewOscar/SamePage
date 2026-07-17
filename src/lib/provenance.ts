import type { ProviderProvenance } from "@/domain/types";

export function friendlyModelName(value: string | null) {
  return (value ?? "")
    .replace(/^openai\//i, "")
    .replace(/gpt-oss-(\d+)b/i, "GPT-OSS $1B")
    .replace(/gpt-(\d+(?:\.\d+)?)(?:-terra)?/i, "GPT-$1")
    .trim();
}

export function provenanceLabel(provenance: ProviderProvenance) {
  const model = friendlyModelName(provenance.model);
  switch (provenance.provider) {
    case "groq":
      return `Live AI${model ? ` · ${model}` : ""} on Groq`;
    case "codex":
      return `Live ${model || "GPT-5.6"} · Codex CLI`;
    case "openai":
      return `Live ${model || "OpenAI model"} · OpenAI API`;
    case "recorded_fixture":
      return "Recorded GPT-5.6 demo fixture";
    case "deterministic":
      return "Code-derived layout engine";
    default:
      return model || "Test provider";
  }
}
