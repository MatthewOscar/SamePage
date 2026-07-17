"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, CircleDashed, Clock3, CloudCog, LoaderCircle, LockKeyhole, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import { z } from "zod";

import { ACCOMMODATION_LABELS } from "@/domain";
import { AdaptedWorksheetSchema, GenerationStatusSchema } from "@/domain/schemas";
import type { GenerationStatus as DomainGenerationStatus, ProviderStudentProfile, StudentProfile } from "@/domain/types";
import { AppShell } from "@/components/app-shell";
import { Button, Card, EmptyState, StatusPill } from "@/components/ui";
import { useSamePageStore, type GenerationPhase } from "@/store/samepage-store";
import { cn } from "@/lib/utils";

const StreamEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("status"), studentId: z.string().min(1), status: GenerationStatusSchema, message: z.string().optional() }).strict(),
  z.object({ type: z.literal("result"), studentId: z.string().min(1), result: AdaptedWorksheetSchema }).strict(),
  z.object({ type: z.literal("fallback_available"), reason: z.string() }).strict(),
  z.object({ type: z.literal("error"), studentId: z.string().min(1).optional(), message: z.string() }).strict(),
  z.object({ type: z.literal("complete"), succeeded: z.union([z.number().int().nonnegative(), z.array(z.string())]), failed: z.union([z.number().int().nonnegative(), z.array(z.string())]) }).strict(),
]);

type StreamEvent = z.infer<typeof StreamEventSchema>;

export default function GeneratePage() {
  return (
    <Suspense fallback={null}>
      <GenerateExperience />
    </Suspense>
  );
}

function GenerateExperience() {
  const searchParams = useSearchParams();
  const { state } = useSamePageStore();
  if (!state.hydrated) {
    return (
      <AppShell eyebrow="Step 3 of 4" title="Generate with teacher control" description="Loading your locally saved class and worksheet…">
        <Card className="grid min-h-72 place-items-center"><LoaderCircle className="size-6 animate-spin text-[#356a56]" aria-label="Loading generation setup" /></Card>
      </AppShell>
    );
  }
  return <HydratedGenerateExperience requestedStudentId={searchParams.get("student")} />;
}

function HydratedGenerateExperience({ requestedStudentId }: { requestedStudentId: string | null }) {
  const { state, dispatch } = useSamePageStore();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => {
    const requested = requestedStudentId && state.students.some((student) => student.id === requestedStudentId)
      ? [requestedStudentId]
      : state.students.map((student) => student.id);
    return new Set(requested);
  });
  const [runningIds, setRunningIds] = useState<string[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [fallbackReason, setFallbackReason] = useState("");
  const [globalError, setGlobalError] = useState("");
  const [announcement, setAnnouncement] = useState("");
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const selectedStudents = useMemo(
    () => state.students.filter((student) => selectedIds.has(student.id)),
    [selectedIds, state.students],
  );

  const statusFor = (studentId: string): GenerationPhase => {
    if (state.adaptations[studentId]) return "ready";
    return state.generation[studentId]?.phase ?? "idle";
  };
  const readyIds = state.students.filter((student) => state.adaptations[student.id]).map((student) => student.id);
  const failedIds = state.students.filter((student) => statusFor(student.id) === "error").map((student) => student.id);
  const activeIds = state.students.filter((student) => ["queued", "generating"].includes(statusFor(student.id))).map((student) => student.id);

  function toggleStudent(id: string) {
    if (isRunning) return;
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAll(checked: boolean) {
    if (isRunning) return;
    setSelectedIds(checked ? new Set(state.students.map((student) => student.id)) : new Set());
  }

  async function startGeneration(students: StudentProfile[], mode: "live" | "recorded_fixture") {
    if (!state.worksheet || students.length === 0 || isRunning) return;
    const ids = students.map((student) => student.id);
    setRunningIds(ids);
    setIsRunning(true);
    setGlobalError("");
    setFallbackReason("");
    setAnnouncement(`Starting ${ids.length} worksheet${ids.length === 1 ? "" : "s"}.`);
    dispatch({ type: "QUEUE_GENERATION", studentIds: ids });

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const providerSafeStudents: ProviderStudentProfile[] = students.map((student) => ({
        id: student.id,
        gradeLevel: student.gradeLevel,
        accommodations: student.accommodations.filter((accommodation) => accommodation.enabled),
      }));
      const response = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
        body: JSON.stringify({
          worksheet: state.worksheet,
          students: providerSafeStudents,
          mode,
          workflowToken: state.workflowToken,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const body = await response.text();
        let message = body;
        try {
          const parsed = JSON.parse(body) as { error?: unknown };
          if (typeof parsed.error === "string") message = parsed.error;
        } catch {
          // Keep a plain-text server error as-is.
        }
        throw new Error(message || `Generation failed with status ${response.status}.`);
      }
      if (!response.body) throw new Error("The generation stream was empty.");

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        buffer += decoder.decode(value, { stream: !done });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          handleEvent(StreamEventSchema.parse(JSON.parse(line)), ids);
        }
        if (done) break;
      }
      if (buffer.trim()) handleEvent(StreamEventSchema.parse(JSON.parse(buffer)), ids);
    } catch (error) {
      if (controller.signal.aborted) return;
      const message = error instanceof Error ? error.message : "Generation stopped unexpectedly.";
      setGlobalError(message);
      ids.forEach((studentId) => {
        if (!state.adaptations[studentId]) {
          dispatch({ type: "SET_GENERATION_STATUS", studentId, status: { phase: "error", message } });
        }
      });
      setAnnouncement(`Generation stopped. ${message}`);
    } finally {
      setIsRunning(false);
      abortRef.current = null;
    }
  }

  function handleEvent(event: StreamEvent, requestedIds: string[]) {
    switch (event.type) {
      case "status": {
        const phase = mapDomainStatus(event.status);
        dispatch({
          type: "SET_GENERATION_STATUS",
          studentId: event.studentId,
          status: { phase, message: event.message ?? defaultStatusMessage(event.status) },
        });
        const student = state.students.find((item) => item.id === event.studentId);
        setAnnouncement(`${student?.displayName ?? "Student"}: ${event.message ?? defaultStatusMessage(event.status)}.`);
        break;
      }
      case "result": {
        dispatch({ type: "UPSERT_ADAPTATION", studentId: event.studentId, adaptation: event.result });
        const student = state.students.find((item) => item.id === event.studentId);
        setAnnouncement(`${student?.displayName ?? "Student"}'s worksheet is ready for review.`);
        break;
      }
      case "fallback_available":
        setFallbackReason(event.reason || "The live provider is unavailable.");
        setAnnouncement("A recorded demo fallback is available. It will only run if you choose it.");
        break;
      case "error": {
        if (event.studentId) {
          dispatch({ type: "SET_GENERATION_STATUS", studentId: event.studentId, status: { phase: "error", message: event.message } });
        } else {
          setGlobalError(event.message);
          for (const studentId of requestedIds) {
            dispatch({ type: "SET_GENERATION_STATUS", studentId, status: { phase: "error", message: event.message } });
          }
        }
        setAnnouncement(`Generation error: ${event.message}`);
        break;
      }
      case "complete": {
        const succeeded = Array.isArray(event.succeeded) ? event.succeeded.length : event.succeeded;
        const failed = Array.isArray(event.failed) ? event.failed.length : event.failed;
        setAnnouncement(`Generation complete. ${succeeded} ready and ${failed} failed.`);
        break;
      }
    }
  }

  if (state.hydrated && (!state.students.length || !state.worksheet)) {
    return (
      <AppShell
        eyebrow="Step 3 of 4"
        title="Generate with teacher control"
        description="SamePage makes one bounded adaptation plan per student and validates every result before it reaches review."
      >
        <EmptyState
          icon={<ArrowLeft className="size-6" aria-hidden="true" />}
          title={!state.students.length ? "Add your class first" : "Add the source worksheet first"}
          description={!state.students.length ? "Student profiles determine which supports are applied." : "A structured source is required so every change can be audited."}
          action={
            <Link
              href={!state.students.length ? "/class" : "/worksheet"}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#214d3b] px-4 py-2 text-sm font-bold text-white"
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              {!state.students.length ? "Go to class" : "Go to worksheet"}
            </Link>
          }
        />
      </AppShell>
    );
  }

  return (
    <AppShell
      eyebrow="Step 3 of 4"
      title="Generate with teacher control"
      description="Choose the students for this run. Names label your screen, while names and private notes are removed before provider processing."
      actions={
        <Button
          size="lg"
          disabled={isRunning || selectedStudents.length === 0 || !state.worksheet}
          onClick={() => void startGeneration(selectedStudents, "live")}
        >
          {isRunning ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Sparkles className="size-4" aria-hidden="true" />}
          {isRunning ? "Generating…" : `Generate ${selectedStudents.length} worksheet${selectedStudents.length === 1 ? "" : "s"}`}
        </Button>
      }
    >
      <p className="sr-only" aria-live="polite" aria-atomic="true">{announcement}</p>

      <Card className="mb-6 overflow-hidden border-[#abc2b4] bg-[#f2f7f3]">
        <div className="grid gap-0 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,0.72fr)]">
          <div className="flex items-start gap-3 p-5">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#dbeae2] text-[#225b48]">
              <ShieldCheck className="size-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-extrabold text-[#214d3b]">Provider-safe by design</h2>
              <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
                The provider receives the source worksheet, anonymous student ID, grade, and enabled accommodation settings. Display names and free-form teacher notes stay in this browser.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 border-t border-[#c5d5cb] bg-white/45 p-5 lg:border-l lg:border-t-0">
            <LockKeyhole className="size-5 shrink-0 text-[#356a56]" aria-hidden="true" />
            <p className="text-xs leading-5 text-[var(--muted)]"><strong className="text-[#26382f]">No automatic fallback.</strong> Recorded demo output appears only after you explicitly choose it.</p>
          </div>
        </div>
      </Card>

      {fallbackReason ? (
        <div className="mb-5 flex flex-col items-start justify-between gap-4 rounded-xl border border-[#e4c27c] bg-[#fff4da] px-4 py-3 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-[#93630c]" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold text-[#704a09]">Live generation is unavailable</p>
              <p className="mt-0.5 text-xs leading-5 text-[#765d31]">{fallbackReason}</p>
            </div>
          </div>
          <Button
            variant="secondary"
            disabled={isRunning}
            onClick={() => void startGeneration(
              state.students.filter((student) => runningIds.includes(student.id) && !state.adaptations[student.id]),
              "recorded_fixture",
            )}
          >
            <CloudCog className="size-4" aria-hidden="true" />
            Use recorded demo results
          </Button>
        </div>
      ) : null}

      {globalError ? (
        <div role="alert" className="mb-5 flex items-start gap-2 rounded-xl border border-[#e4b3ac] bg-[#fae8e5] px-4 py-3 text-sm text-[#8d332b]">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{globalError}</span>
        </div>
      ) : null}

      <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="font-serif text-xl font-semibold text-[#173b2f]">Class run</h2>
          <p className="mt-1 text-xs text-[var(--muted)]">All students are selected by default.</p>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-[#315b4b]">
          <input
            type="checkbox"
            checked={state.students.length > 0 && selectedIds.size === state.students.length}
            onChange={(event) => selectAll(event.target.checked)}
            disabled={isRunning}
            className="size-4 accent-[#214d3b]"
          />
          Select all students
        </label>
      </div>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {state.students.map((student) => {
          const phase = statusFor(student.id);
          const status = state.generation[student.id];
          const selected = selectedIds.has(student.id);
          const supports = student.accommodations.filter((item) => item.enabled);
          return (
            <Card
              key={student.id}
              className={cn(
                "relative overflow-hidden transition-colors",
                selected ? "border-[#8eaa9a]" : "opacity-70",
                phase === "ready" && "border-[#72a288] bg-[#fcfffd]",
                phase === "error" && "border-[#d49c95] bg-[#fffdfc]",
              )}
            >
              <label className="flex cursor-pointer items-start gap-3 p-5">
                <input
                  type="checkbox"
                  checked={selected}
                  disabled={isRunning}
                  onChange={() => toggleStudent(student.id)}
                  className="mt-1 size-4 shrink-0 accent-[#214d3b]"
                  aria-label={`Include ${student.displayName}`}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span>
                      <span className="block truncate font-serif text-lg font-semibold text-[#173b2f]">{student.displayName}</span>
                      <span className="block text-xs font-semibold text-[var(--muted)]">Grade {student.gradeLevel}</span>
                    </span>
                    <GenerationStatusIcon phase={phase} />
                  </span>
                  <span className="mt-4 flex min-h-12 flex-wrap content-start gap-1.5">
                    {supports.length ? supports.map((support) => (
                      <StatusPill key={support.id} tone="info">{ACCOMMODATION_LABELS[support.id]}</StatusPill>
                    )) : <StatusPill>Original format</StatusPill>}
                  </span>
                </span>
              </label>
              <div className={cn(
                "flex min-h-11 items-center gap-2 border-t px-5 py-2.5 text-xs font-semibold",
                phase === "ready" ? "border-[#c8ddd1] bg-[#edf6f1] text-[#255b47]" :
                  phase === "error" ? "border-[#ead0cc] bg-[#faece9] text-[#8d332b]" :
                    "border-[var(--line)] bg-[#f5f2e9]/65 text-[var(--muted)]",
              )}>
                <GenerationStatusIcon phase={phase} small />
                <span>{status?.message ?? defaultPhaseMessage(phase)}</span>
              </div>
            </Card>
          );
        })}
      </div>

      {(readyIds.length > 0 || failedIds.length > 0 || activeIds.length > 0) ? (
        <Card className="mt-6 grid gap-px overflow-hidden bg-[var(--line)] sm:grid-cols-3">
          <RunMetric icon={<Check className="size-4" />} value={readyIds.length} label="ready to review" tone="success" />
          <RunMetric icon={<LoaderCircle className={cn("size-4", activeIds.length && "animate-spin")} />} value={activeIds.length} label="in progress" tone="info" />
          <RunMetric icon={<AlertTriangle className="size-4" />} value={failedIds.length} label="need attention" tone={failedIds.length ? "danger" : "neutral"} />
        </Card>
      ) : null}

      <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-[18px] border border-[#b9cbbf] bg-[#edf3ef] px-5 py-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm font-bold text-[#214d3b]">
            {readyIds.length ? `${readyIds.length} worksheet${readyIds.length === 1 ? " is" : "s are"} ready.` : "Generate when your selection is ready."}
          </p>
          <p className="mt-0.5 text-xs leading-5 text-[var(--muted)]">Partial results are saved. Failed students can be retried without replacing successful work.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {failedIds.length ? (
            <Button
              variant="secondary"
              disabled={isRunning}
              onClick={() => void startGeneration(state.students.filter((student) => failedIds.includes(student.id)), "live")}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              Retry {failedIds.length} failed
            </Button>
          ) : null}
          {readyIds.length ? (
            <Link
              href="/review"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#214d3b] bg-[#214d3b] px-4 py-2 text-sm font-bold text-white shadow-[0_5px_14px_rgb(33_77_59_/_18%)] transition-transform hover:-translate-y-px hover:bg-[#173d2f]"
            >
              Review & approve
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          ) : null}
        </div>
      </div>
    </AppShell>
  );
}

function mapDomainStatus(status: DomainGenerationStatus): GenerationPhase {
  if (status === "ready" || status === "needs_review") return "ready";
  if (status === "failed") return "error";
  if (status === "pending" || status === "queued") return "queued";
  return "generating";
}

function defaultStatusMessage(status: DomainGenerationStatus) {
  const messages: Record<DomainGenerationStatus, string> = {
    pending: "Queued",
    queued: "Queued",
    generating: "Adapting the source",
    retrying: "Retrying adaptation",
    validating: "Checking lesson fidelity",
    ready: "Ready for review",
    needs_review: "Ready — validation note attached",
    failed: "Generation failed",
  };
  return messages[status];
}

function defaultPhaseMessage(phase: GenerationPhase) {
  const messages: Record<GenerationPhase, string> = {
    idle: "Not generated yet",
    queued: "Waiting to start",
    generating: "Adapting worksheet",
    ready: "Ready for review",
    error: "Needs attention",
  };
  return messages[phase];
}

function GenerationStatusIcon({ phase, small = false }: { phase: GenerationPhase; small?: boolean }) {
  const size = small ? "size-3.5" : "size-8";
  const iconSize = small ? "size-3.5" : "size-4";
  if (phase === "ready") return <span className={cn("grid shrink-0 place-items-center rounded-full bg-[#d9ebe1] text-[#255b47]", size)}><Check className={iconSize} aria-hidden="true" /></span>;
  if (phase === "error") return <span className={cn("grid shrink-0 place-items-center rounded-full bg-[#fae5e1] text-[#9b3e35]", size)}><AlertTriangle className={iconSize} aria-hidden="true" /></span>;
  if (phase === "generating") return <span className={cn("grid shrink-0 place-items-center rounded-full bg-[#e4efef] text-[#28666a]", size)}><LoaderCircle className={cn(iconSize, "animate-spin")} aria-hidden="true" /></span>;
  if (phase === "queued") return <span className={cn("grid shrink-0 place-items-center rounded-full bg-[#f2ead6] text-[#8b651b]", size)}><Clock3 className={iconSize} aria-hidden="true" /></span>;
  return <span className={cn("grid shrink-0 place-items-center rounded-full bg-[#efede7] text-[#7a7d78]", size)}><CircleDashed className={iconSize} aria-hidden="true" /></span>;
}

function RunMetric({ icon, value, label, tone }: { icon: React.ReactNode; value: number; label: string; tone: "success" | "info" | "danger" | "neutral" }) {
  return (
    <div className="flex items-center gap-3 bg-[var(--surface)] px-5 py-4">
      <StatusPill tone={tone}>{icon}{value}</StatusPill>
      <span className="text-xs font-bold text-[var(--muted)]">{label}</span>
    </div>
  );
}
