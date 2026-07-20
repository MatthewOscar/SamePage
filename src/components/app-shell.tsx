"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, Cloud, LockKeyhole, ShieldCheck } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

const STEPS = [
  { href: "/class", label: "Class" },
  { href: "/worksheet", label: "Worksheet" },
  { href: "/generate", label: "Generate" },
  { href: "/review", label: "Review & export" },
] as const;

type AppShellProps = {
  children: ReactNode;
  title: string;
  description: string;
  eyebrow?: string;
  actions?: ReactNode;
};

export function AppShell({ children, title, description, eyebrow, actions }: AppShellProps) {
  const pathname = usePathname();
  const currentIndex = Math.max(
    0,
    STEPS.findIndex((step) => pathname.startsWith(step.href)),
  );

  return (
    <div className="min-h-screen bg-[var(--paper)] text-[var(--ink)]">
      <a
        href="#main-content"
        className="fixed left-4 top-3 z-50 -translate-y-24 rounded-md bg-[var(--ink)] px-4 py-2 text-sm font-bold text-white transition-transform focus:translate-y-0"
      >
        Skip to content
      </a>

      <header className="border-b border-[var(--line)] bg-[color:color-mix(in_srgb,var(--surface)_94%,transparent)]">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-5 px-5 py-4 sm:px-8 lg:px-12">
          <Link href="/class" className="group flex min-w-0 items-center gap-3 no-underline">
            <span
              aria-hidden="true"
              className="relative grid size-10 shrink-0 place-items-center rounded-[14px] bg-[#153f32] shadow-[0_5px_15px_rgb(21_63_50_/_18%)]"
            >
              <span className="absolute h-4 w-5 -translate-x-0.5 -translate-y-0.5 rotate-[-7deg] rounded-[2px] border border-[#f8f1df]" />
              <span className="absolute h-4 w-5 translate-x-0.5 translate-y-0.5 rotate-[5deg] rounded-[2px] border border-[#f8f1df] bg-[#153f32]" />
            </span>
            <span className="min-w-0">
              <span className="block font-serif text-[1.45rem] font-semibold tracking-[-0.025em] text-[#153f32]">
                SamePage
              </span>
              <span className="hidden text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-[var(--muted)] sm:block">
                Same lesson, every kid
              </span>
            </span>
          </Link>

          <div className="flex items-center gap-2 text-xs sm:gap-3">
            <span className="hidden items-center gap-1.5 rounded-full border border-[#b9d3c9] bg-[#edf6f1] px-3 py-1.5 font-semibold text-[#225b48] md:flex">
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              Notes stay on this device
            </span>
            <RuntimeBadge />
          </div>
        </div>

        <nav aria-label="Setup progress" className="mx-auto max-w-[1440px] px-3 sm:px-8 lg:px-12">
          <ol className="grid grid-cols-4 border-x border-[var(--line)] bg-[#f1ede3]/65 sm:rounded-t-xl sm:border-t">
            {STEPS.map((step, index) => {
              const isCurrent = index === currentIndex;
              const isComplete = index < currentIndex;

              return (
                <li key={step.href} className="relative min-w-0">
                  <Link
                    href={step.href}
                    aria-current={isCurrent ? "step" : undefined}
                    className={cn(
                      "group flex h-full min-h-14 items-center justify-center gap-2 border-r border-[var(--line)] px-2 py-2.5 text-center text-[0.72rem] font-bold transition-colors last:border-r-0 sm:text-sm",
                      isCurrent
                        ? "bg-[#214d3b] text-white shadow-[inset_0_-3px_0_#d7b779]"
                        : "text-[#455047] hover:bg-white/70 hover:text-[#153f32]",
                    )}
                  >
                    <span
                      className={cn(
                        "grid size-5 shrink-0 place-items-center rounded-full border text-[0.65rem] sm:size-6 sm:text-xs",
                        isCurrent
                          ? "border-white/70 bg-white/10"
                          : isComplete
                            ? "border-[#5d8b77] bg-[#e3efe9] text-[#225b48]"
                            : "border-[#a9a79f] bg-white/65",
                      )}
                    >
                      {isComplete ? <Check className="size-3.5" aria-hidden="true" /> : index + 1}
                    </span>
                    <span className="truncate">{step.label}</span>
                  </Link>
                </li>
              );
            })}
          </ol>
        </nav>
      </header>

      <main id="main-content" className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8 sm:py-10 lg:px-12">
        <div className="mb-8 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
          <div className="max-w-3xl">
            {eyebrow ? (
              <p className="mb-2 text-xs font-extrabold uppercase tracking-[0.16em] text-[#7b5e28]">{eyebrow}</p>
            ) : null}
            <h1 className="font-serif text-3xl font-semibold tracking-[-0.025em] text-[#173b2f] sm:text-[2.35rem]">
              {title}
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)] sm:text-[0.98rem]">{description}</p>
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap items-center gap-3">{actions}</div> : null}
        </div>

        {children}
      </main>

      <footer className="border-t border-[var(--line)] bg-[#eee9dc]/55">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-2 px-5 py-5 text-xs text-[var(--muted)] sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-12">
          <span className="flex items-center gap-1.5">
            <LockKeyhole className="size-3.5 text-[#225b48]" aria-hidden="true" />
            Student notes are stored locally and are never sent to the generation provider.
          </span>
          <span>Teacher review is required before export.</span>
        </div>
      </footer>
    </div>
  );
}

type RuntimePayload = {
  configured?: boolean;
  label?: string;
  provider?: string;
  model?: string | null;
  mode?: string;
  runtime?: string;
  recordedFixtureAvailable?: boolean;
  configurationError?: string | null;
};

function RuntimeBadge() {
  const [runtime, setRuntime] = useState<{ label: string; configured: boolean | null; detail: string | null }>({
    label: "Checking runtime…",
    configured: null,
    detail: null,
  });

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/runtime", { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error("Runtime status unavailable");
        return (await response.json()) as RuntimePayload;
      })
      .then((payload) => {
        const providerId = (payload.provider ?? payload.runtime ?? "").toLowerCase();
        const configured = payload.configured ?? payload.mode === "live";
        const model = friendlyModel(payload.model ?? "");
        const label = payload.label?.trim() || (
          providerId === "codex"
              ? `Local ${model || "GPT"} · Codex CLI`
              : providerId === "groq" && configured
                ? `Live AI${model ? ` · ${model}` : ""} on Groq`
                : providerId === "openai" && configured
                  ? `Live ${model || "OpenAI model"} · OpenAI API`
              : configured
                ? `Live AI${model ? ` · ${model}` : ""}`
                : payload.recordedFixtureAvailable
                  ? "Recorded demo ready · live key missing"
                  : "Live AI is not configured"
        );
        setRuntime({ label, configured, detail: payload.configurationError ?? null });
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError") return;
        setRuntime({ label: "Demo engine · runtime offline", configured: false, detail: "Runtime status could not be loaded." });
      });
    return () => controller.abort();
  }, []);

  return (
    <span
      title={runtime.configured === null ? "Checking generation configuration" : runtime.detail ?? (runtime.configured ? "Generation runtime is configured" : "Generation runtime is not configured")}
      className={cn(
        "flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-semibold",
        runtime.configured ? "border-[#b9d3c9] bg-[#edf6f1] text-[#225b48]" : "border-[var(--line)] bg-white/70 text-[var(--muted)]",
      )}
    >
      <Cloud className={cn("size-3.5", runtime.configured && "text-[#225b48]")} aria-hidden="true" />
      <span className="max-w-[10rem] truncate sm:max-w-[16rem]">{runtime.label}</span>
    </span>
  );
}

function friendlyModel(value: string) {
  return value
    .replace(/^openai\//i, "")
    .replace(/gpt-oss-(\d+)b/i, "GPT-OSS $1B")
    .replace(/gpt-(\d+(?:\.\d+)?)/i, "GPT-$1")
    .trim();
}
