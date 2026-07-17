"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeftRight, Check, CheckCircle2, Download, FileCheck2, FileText, LoaderCircle, RefreshCw, ScanSearch, ShieldCheck, Sparkles } from "lucide-react";

import { ACCOMMODATION_LABELS } from "@/domain";
import { canonicalSerialize, studentFacingContent, studentFacingContentHash } from "@/domain/hash";
import type { AdaptedWorksheet, ChangeRecord, JsonValue, StudentProfile, Worksheet } from "@/domain/types";
import { downloadIndividualWorksheet, downloadMergedPacket } from "@/pdf/export";
import { AppShell } from "@/components/app-shell";
import { Button, Card, EmptyState, StatusPill } from "@/components/ui";
import { WorksheetPreview } from "@/components/worksheet-preview";
import { useSamePageStore } from "@/store/samepage-store";
import { provenanceLabel } from "@/lib/provenance";
import { cn } from "@/lib/utils";

export default function ReviewPage() {
  return <ReviewExperience />;
}

function ReviewExperience() {
  const router = useRouter();
  const { state, dispatch } = useSamePageStore();
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [selectedChangeId, setSelectedChangeId] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState("");
  const changeButtons = useRef<Array<HTMLButtonElement | null>>([]);
  const studentTabs = useRef<Array<HTMLButtonElement | null>>([]);

  const results = useMemo(
    () => state.students.flatMap((student) => {
      const result = state.adaptations[student.id];
      return result && state.worksheet && adaptationMatchesSource(result, student.id, state.worksheet)
        ? [{ student, result }]
        : [];
    }),
    [state.adaptations, state.students, state.worksheet],
  );

  const current = results.find(({ student }) => student.id === selectedStudentId) ?? results[0];
  const selectedChange = current?.result.changes.find((change) => change.id === selectedChangeId) ?? current?.result.changes[0] ?? null;

  const readyResults = results.filter(({ result }) => isReviewableResult(result));
  const attentionResults = results.filter(({ result }) => result.status === "needs_review" || result.issues.some((issue) => issue.severity === "error"));
  const approvedResults = results.filter(({ student, result }) => state.approvals[student.id] && isReviewableResult(result));
  const allSixApproved = state.students.length === 6 && results.length === 6 && approvedResults.length === 6;
  const averageTargetGrade = results.length
    ? (results.reduce((sum, { result }) => sum + result.targetGrade, 0) / results.length).toFixed(1)
    : "—";

  function approveCurrent() {
    if (!current || !isReviewableResult(current.result)) return;
    dispatch({ type: "SET_APPROVAL", studentId: current.student.id, approved: !state.approvals[current.student.id] });
  }

  function approveAllReady() {
    dispatch({ type: "APPROVE_ALL", studentIds: readyResults.map(({ student }) => student.id) });
    setExportMessage(`${readyResults.length} ready worksheet${readyResults.length === 1 ? "" : "s"} approved.`);
  }

  function regenerateCurrent() {
    if (!current) return;
    dispatch({ type: "SET_APPROVAL", studentId: current.student.id, approved: false });
    router.push(`/generate?student=${encodeURIComponent(current.student.id)}`);
  }

  async function downloadCurrent() {
    if (!current || !state.approvals[current.student.id] || !isReviewableResult(current.result)) return;
    setExporting(true);
    setExportMessage("");
    try {
      await downloadIndividualWorksheet(current.student.displayName, current.result);
      setExportMessage(`${current.student.displayName}'s worksheet downloaded.`);
    } catch (error) {
      setExportMessage(error instanceof Error ? error.message : "The worksheet could not be downloaded.");
    } finally {
      setExporting(false);
    }
  }

  async function downloadApproved() {
    if (!approvedResults.length) return;
    setExporting(true);
    setExportMessage("");
    try {
      await downloadMergedPacket(approvedResults.map(({ student, result }) => ({ studentName: student.displayName, result })));
      setExportMessage(`${approvedResults.length} approved worksheet${approvedResults.length === 1 ? "" : "s"} downloaded as one packet.`);
    } catch (error) {
      setExportMessage(error instanceof Error ? error.message : "The class packet could not be downloaded.");
    } finally {
      setExporting(false);
    }
  }

  function selectChange(change: ChangeRecord) {
    setSelectedChangeId(change.id);
    if (change.blockId) {
      window.setTimeout(() => {
        const element = document.querySelector(`[data-adapted-preview] [data-block-id="${CSS.escape(change.blockId ?? "")}"]`);
        element?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 0);
    }
  }

  function handleChangeKeys(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const count = current?.result.changes.length ?? 0;
    if (!count) return;
    const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? count - 1 : event.key === "ArrowDown" ? (index + 1) % count : (index - 1 + count) % count;
    const next = current?.result.changes[nextIndex];
    if (next) {
      selectChange(next);
      changeButtons.current[nextIndex]?.focus();
    }
  }

  function handleStudentTabKeys(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const nextIndex = event.key === "Home"
      ? 0
      : event.key === "End"
        ? results.length - 1
        : event.key === "ArrowRight"
          ? (index + 1) % results.length
          : (index - 1 + results.length) % results.length;
    const next = results[nextIndex];
    if (!next) return;
    setSelectedStudentId(next.student.id);
    setSelectedChangeId("");
    studentTabs.current[nextIndex]?.focus();
  }

  if (!state.hydrated) {
    return (
      <AppShell eyebrow="Step 4 of 4" title="Review & export" description="Loading locally saved adaptations and approvals…">
        <Card className="grid min-h-72 place-items-center" aria-busy="true">
          <LoaderCircle className="size-6 animate-spin text-[#356a56]" aria-label="Loading review workspace" />
        </Card>
      </AppShell>
    );
  }

  if (!results.length) {
    return (
      <AppShell
        eyebrow="Step 4 of 4"
        title="Review & export"
        description="Compare every adaptation with the shared source, inspect the evidence, and approve only what is ready."
      >
        <EmptyState
          icon={<FileText className="size-6" aria-hidden="true" />}
          title="No generated worksheets yet"
          description="Generate at least one student worksheet before opening the review desk."
          action={
            <Link href="/generate" className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[#214d3b] px-4 py-2 text-sm font-bold text-white">
              <Sparkles className="size-4" aria-hidden="true" />
              Go to generate
            </Link>
          }
        />
      </AppShell>
    );
  }

  return (
    <AppShell
      eyebrow="Step 4 of 4"
      title="Review & export"
      description="Compare the exact source and adapted pages, inspect every recorded change, then approve the student-ready versions."
      actions={
        <>
          <Button variant="secondary" disabled={!readyResults.length} onClick={approveAllReady}>
            <Check className="size-4" aria-hidden="true" />
            Approve all ready
          </Button>
          <Button disabled={!approvedResults.length || exporting} onClick={() => void downloadApproved()}>
            {exporting ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Download className="size-4" aria-hidden="true" />}
            {allSixApproved ? "Download all 6" : `Download approved (${approvedResults.length})`}
          </Button>
        </>
      }
    >
      <p className="sr-only" aria-live="polite" aria-atomic="true">{exportMessage}</p>
      {exportMessage ? (
        <div role="status" className="mb-5 flex items-start gap-2 rounded-xl border border-[#b8cec1] bg-[#edf5f0] px-4 py-3 text-sm text-[#295744]">
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {exportMessage}
        </div>
      ) : null}

      <Card className="mb-6 grid gap-px overflow-hidden bg-[var(--line)] sm:grid-cols-3">
        <SummaryMetric icon={<FileCheck2 className="size-5" />} value={String(readyResults.length)} label="ready worksheets" tone="success" />
        <SummaryMetric icon={<ScanSearch className="size-5" />} value={averageTargetGrade} label="average target grade" tone="info" />
        <SummaryMetric icon={<AlertTriangle className="size-5" />} value={String(attentionResults.length)} label="need attention" tone={attentionResults.length ? "warning" : "neutral"} />
      </Card>

      <div className="mb-5 overflow-x-auto border-b border-[var(--line)]" role="tablist" aria-label="Student worksheets">
        <div className="flex min-w-max gap-1 px-1">
          {results.map(({ student, result }, index) => {
            const selected = student.id === current?.student.id;
            const approved = state.approvals[student.id];
            return (
              <button
                key={student.id}
                ref={(node) => { studentTabs.current[index] = node; }}
                role="tab"
                aria-selected={selected}
                aria-controls="worksheet-review-panel"
                id={`student-tab-${student.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => { setSelectedStudentId(student.id); setSelectedChangeId(""); }}
                onKeyDown={(event) => handleStudentTabKeys(event, index)}
                className={cn(
                  "relative flex min-h-12 items-center gap-2 rounded-t-lg border border-b-0 px-4 py-2 text-sm font-bold transition-colors",
                  selected ? "border-[var(--line)] bg-[var(--surface)] text-[#173b2f]" : "border-transparent text-[var(--muted)] hover:bg-white/55 hover:text-[#315b4b]",
                )}
              >
                <span>{student.displayName}</span>
                {approved ? <CheckCircle2 className="size-3.5 text-[#2d6a50]" aria-label="Approved" /> : result.status === "needs_review" ? <AlertTriangle className="size-3.5 text-[#a56d10]" aria-label="Needs review" /> : null}
                {selected ? <span aria-hidden="true" className="absolute inset-x-3 bottom-0 h-0.5 bg-[#214d3b]" /> : null}
              </button>
            );
          })}
        </div>
      </div>

      {current && state.worksheet ? (
        <section
          id="worksheet-review-panel"
          role="tabpanel"
          aria-labelledby={`student-tab-${current.student.id}`}
          className="space-y-5"
        >
          <StudentReviewHeader
            student={current.student}
            result={current.result}
            source={state.worksheet}
            approved={Boolean(state.approvals[current.student.id])}
            onApprove={approveCurrent}
            onRegenerate={regenerateCurrent}
            onDownload={() => void downloadCurrent()}
            exporting={exporting}
            reviewable={isReviewableResult(current.result)}
          />

          {current.result.issues.length ? (
            <div className="rounded-xl border border-[#e4c27c] bg-[#fff4da] p-4">
              <h3 className="flex items-center gap-2 text-sm font-extrabold text-[#704a09]"><AlertTriangle className="size-4" aria-hidden="true" />Validation notes</h3>
              <ul className="mt-2 space-y-1 text-xs leading-5 text-[#765d31]">
                {current.result.issues.map((issue) => <li key={`${issue.code}-${issue.blockId}`}>• {issue.message}</li>)}
              </ul>
            </div>
          ) : null}

          <div className="grid items-start gap-5 2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_20rem]">
            <PreviewColumn label="Original" status="Shared source" changed={false}>
              <WorksheetPreview worksheet={state.worksheet} compact label={`Original worksheet for comparison with ${current.student.displayName}`} />
            </PreviewColumn>
            <PreviewColumn label="Adapted" status={changeSummary(current.result.changes)} changed>
              <div data-adapted-preview style={{ fontSize: `${Math.max(10, Math.min(current.result.layout.fontSizePt, 18))}px`, lineHeight: current.result.layout.lineHeight }}>
                <WorksheetPreview
                  worksheet={current.result.worksheet}
                  compact
                  highlightText={selectedChange ? evidenceText(selectedChange.after) : null}
                  label={`Adapted worksheet for ${current.student.displayName}`}
                />
              </div>
            </PreviewColumn>

            <aside aria-labelledby="change-inspector-heading" className="rounded-[18px] border border-[var(--line)] bg-[var(--surface)] shadow-[0_12px_36px_rgb(31_48_38_/_6%)] 2xl:sticky 2xl:top-5">
              <div className="border-b border-[var(--line)] bg-[#f1ede3]/65 px-4 py-4">
                <h2 id="change-inspector-heading" className="font-serif text-lg font-semibold text-[#173b2f]">Change inspector</h2>
                <p className="mt-1 text-xs leading-5 text-[var(--muted)]">Use ↑ and ↓ to move through evidence.</p>
              </div>
              {current.result.changes.length ? (
                <>
                  <div className="max-h-64 overflow-y-auto border-b border-[var(--line)] p-2" aria-label="Recorded changes">
                    {current.result.changes.map((change, index) => {
                      const active = selectedChange?.id === change.id;
                      return (
                        <button
                          key={change.id}
                          ref={(node) => { changeButtons.current[index] = node; }}
                          aria-pressed={active}
                          onKeyDown={(event) => handleChangeKeys(event, index)}
                          onClick={() => selectChange(change)}
                          className={cn(
                            "mb-1 flex w-full items-start gap-2 rounded-lg border px-3 py-2.5 text-left transition-colors last:mb-0",
                            active ? "border-[#7d9d8c] bg-[#eaf2ed]" : "border-transparent hover:bg-[#f3f0e8]",
                          )}
                        >
                          <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[0.62rem] font-extrabold", active ? "bg-[#214d3b] text-white" : "bg-[#e3e1da] text-[#656963]")}>{index + 1}</span>
                          <span className="min-w-0">
                            <span className="block text-xs font-extrabold text-[#26382f]">{changeKindLabel(change)}</span>
                            <span className="mt-0.5 block truncate text-[0.67rem] text-[var(--muted)]">{ACCOMMODATION_LABELS[change.accommodationId]}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {selectedChange ? (
                    <ChangeDetail
                      change={selectedChange}
                      source={state.worksheet}
                      result={current.result}
                      student={current.student}
                    />
                  ) : null}
                </>
              ) : (
                <div className="p-5 text-center">
                  <ShieldCheck className="mx-auto size-7 text-[#4b8069]" aria-hidden="true" />
                  <p className="mt-2 text-sm font-bold text-[#214d3b]">No content changes</p>
                  <p className="mt-1 text-xs leading-5 text-[var(--muted)]">The source content is unchanged.</p>
                </div>
              )}
            </aside>
          </div>
        </section>
      ) : null}

      <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-[18px] border border-[#b9cbbf] bg-[#edf3ef] px-5 py-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm font-bold text-[#214d3b]">{approvedResults.length} of {results.length} approved</p>
          <p className="mt-0.5 text-xs leading-5 text-[var(--muted)]">Only approved worksheets are included in the class packet.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button aria-label="Approve ready worksheets from footer" variant="secondary" disabled={!readyResults.length} onClick={approveAllReady}>
            <Check className="size-4" aria-hidden="true" />
            Approve all ready
          </Button>
          <Button aria-label="Download approved class packet from footer" disabled={!approvedResults.length || exporting} onClick={() => void downloadApproved()}>
            <Download className="size-4" aria-hidden="true" />
            {allSixApproved ? "Download all 6" : `Download approved (${approvedResults.length})`}
          </Button>
        </div>
      </div>
    </AppShell>
  );
}

function StudentReviewHeader({
  student,
  result,
  source,
  approved,
  onApprove,
  onRegenerate,
  onDownload,
  exporting,
  reviewable,
}: {
  student: StudentProfile;
  result: AdaptedWorksheet;
  source: Worksheet;
  approved: boolean;
  onApprove: () => void;
  onRegenerate: () => void;
  onDownload: () => void;
  exporting: boolean;
  reviewable: boolean;
}) {
  const exactMatch = canonicalSerialize(studentFacingContent(source)) === canonicalSerialize(studentFacingContent(result));
  const isAlex = student.id === "student-alex" || student.displayName.toLowerCase().startsWith("alex");
  const contentChangeCount = result.changes.filter((change) => change.kind !== "restyle").length;
  const layoutChangeCount = result.changes.length - contentChangeCount;
  const contentHashKey = `${source.sourceHash}:${student.id}:${result.provenance.generatedAt}`;
  const [contentHashes, setContentHashes] = useState<{ key: string; source: string; adapted: string } | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([studentFacingContentHash(source), studentFacingContentHash(result)]).then(([sourceHash, adaptedHash]) => {
      if (active) setContentHashes({ key: contentHashKey, source: sourceHash, adapted: adaptedHash });
    });
    return () => {
      active = false;
    };
  }, [contentHashKey, result, source]);

  return (
    <Card className="flex flex-col justify-between gap-4 p-5 lg:flex-row lg:items-center">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#e4eee8] font-serif text-lg font-semibold text-[#225b48]" aria-hidden="true">
          {student.displayName.slice(0, 1).toUpperCase()}
        </span>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-serif text-xl font-semibold text-[#173b2f]">{student.displayName}</h2>
            <StatusPill tone={approved ? "success" : result.status === "needs_review" ? "warning" : "info"}>
              {approved ? <Check className="size-3" aria-hidden="true" /> : null}
              {approved ? "Approved" : result.status === "needs_review" ? "Needs review" : "Ready to review"}
            </StatusPill>
            {isAlex ? (
              <StatusPill tone={exactMatch ? "success" : "danger"}>
                {exactMatch ? <CheckCircle2 className="size-3" aria-hidden="true" /> : <AlertTriangle className="size-3" aria-hidden="true" />}
                {exactMatch ? "Exact text match — 0 content changes" : "Content mismatch"}
              </StatusPill>
            ) : null}
          </div>
          <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
            {contentChangeCount} content change{contentChangeCount === 1 ? "" : "s"}
            {layoutChangeCount ? ` · ${layoutChangeCount} layout change${layoutChangeCount === 1 ? "" : "s"}` : ""}
            {` · target grade ${result.targetGrade} · ${provenanceLabel(result.provenance)}`}
          </p>
          {isAlex && exactMatch ? (
            <div className="mt-1.5 space-y-1 text-xs font-semibold text-[#356a56]">
              <p>Alex evidence: every student-facing word and question exactly matches the source; only layout values changed.</p>
              <p className="font-mono text-[0.67rem]" data-testid="alex-content-hashes">
                {contentHashes?.key === contentHashKey
                  ? `Content SHA-256: ${contentHashes.source.slice(0, 12)}… = ${contentHashes.adapted.slice(0, 12)}…`
                  : "Calculating content SHA-256…"}
              </p>
            </div>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={onRegenerate}>
          <RefreshCw className="size-4" aria-hidden="true" />
          Regenerate {student.displayName.split(" ")[0]}
        </Button>
        <Button variant="secondary" disabled={!approved || !reviewable || exporting} onClick={onDownload}>
          <Download className="size-4" aria-hidden="true" />
          Download {student.displayName.split(" ")[0]}
        </Button>
        <Button variant={approved ? "secondary" : "primary"} disabled={!reviewable} onClick={onApprove}>
          <Check className="size-4" aria-hidden="true" />
          {approved ? "Undo approval" : `Approve ${student.displayName.split(" ")[0]}`}
        </Button>
      </div>
    </Card>
  );
}

function changeSummary(changes: ChangeRecord[]): string {
  const contentChanges = changes.filter((change) => change.kind !== "restyle").length;
  const layoutChanges = changes.length - contentChanges;
  if (!layoutChanges) return `${contentChanges} content change${contentChanges === 1 ? "" : "s"}`;
  return `${contentChanges} content change${contentChanges === 1 ? "" : "s"} · ${layoutChanges} layout`;
}

function PreviewColumn({ label, status, changed, children }: { label: string; status: string; changed: boolean; children: React.ReactNode }) {
  return (
    <section aria-label={`${label} worksheet`}>
      <div className="mb-2 flex min-h-10 items-center justify-between gap-2 rounded-t-lg border border-[var(--line)] bg-[#f1ede3]/75 px-3 py-2">
        <h2 className="font-serif text-base font-semibold text-[#173b2f]">{label}</h2>
        <StatusPill tone={changed ? "warning" : "neutral"}>{changed ? <ArrowLeftRight className="size-3" aria-hidden="true" /> : <FileText className="size-3" aria-hidden="true" />}{status}</StatusPill>
      </div>
      {children}
    </section>
  );
}

function ChangeDetail({ change, source, result, student }: { change: ChangeRecord; source: Worksheet; result: AdaptedWorksheet; student: StudentProfile }) {
  const evidence = evaluateEvidence(change, result);
  const exactContent = canonicalSerialize(studentFacingContent(source)) === canonicalSerialize(studentFacingContent(result));
  const layoutOnly = change.kind === "restyle";
  return (
    <div className="p-4">
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill tone="info">{ACCOMMODATION_LABELS[change.accommodationId]}</StatusPill>
        <span className="text-[0.67rem] font-bold uppercase tracking-[0.1em] text-[var(--muted)]">{changeKindLabel(change)}</span>
      </div>
      <h3 className="mt-4 text-xs font-extrabold uppercase tracking-[0.11em] text-[#667068]">Why this changed</h3>
      <p className="mt-1.5 text-sm leading-6 text-[#303b34]">{change.rationale ?? defaultRationale(change)}</p>

      <div className="mt-4 grid gap-2">
        <AuditValue label="Before" value={change.before} />
        <AuditValue label="After" value={change.after} emphasized />
      </div>

      <div className={cn(
        "mt-4 rounded-lg border px-3 py-3",
        (layoutOnly ? exactContent : evidence.matched) ? "border-[#b8d0c2] bg-[#edf5f0]" : "border-[#e4c27c] bg-[#fff4da]",
      )}>
        <p className="flex items-start gap-2 text-xs font-extrabold text-[#315b4b]">
          {(layoutOnly ? exactContent : evidence.matched) ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" /> : <ScanSearch className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />}
          <span>
            {layoutOnly && exactContent
              ? "Exact source-content match"
              : evidence.matched
                ? "Exact change evidence found"
                : change.kind === "remove_question"
                  ? "Removed block is absent as recorded"
                  : "Review this evidence manually"}
          </span>
        </p>
        <p className="mt-1.5 text-[0.68rem] leading-5 text-[var(--muted)]">
          {layoutOnly && exactContent
            ? `${student.displayName.split(" ")[0]}'s student-facing content matches the original character for character.`
            : evidence.detail}
        </p>
      </div>

      <dl className="mt-4 space-y-2 border-t border-[var(--line)] pt-4 text-[0.68rem]">
        <div className="flex justify-between gap-3"><dt className="font-bold text-[var(--muted)]">Changed by</dt><dd className="text-right">{provenanceLabel(result.provenance)}</dd></div>
        <div className="flex justify-between gap-3"><dt className="font-bold text-[var(--muted)]">Generated</dt><dd className="text-right">{formatDate(result.provenance.generatedAt)}</dd></div>
        <div className="flex justify-between gap-3"><dt className="font-bold text-[var(--muted)]">Source revision</dt><dd className="text-right">{source.revision}</dd></div>
      </dl>
    </div>
  );
}

function AuditValue({ label, value, emphasized = false }: { label: string; value: JsonValue; emphasized?: boolean }) {
  return (
    <div className={cn("rounded-lg border px-3 py-2", emphasized ? "border-[#d6c18e] bg-[#fff7e5]" : "border-[var(--line)] bg-[#f7f5ee]")}>
      <p className="text-[0.62rem] font-extrabold uppercase tracking-[0.1em] text-[var(--muted)]">{label}</p>
      <p className="mt-1 max-h-28 overflow-y-auto whitespace-pre-wrap break-words text-xs leading-5 text-[#303b34]">{formatAuditValue(value)}</p>
    </div>
  );
}

function SummaryMetric({ icon, value, label, tone }: { icon: React.ReactNode; value: string; label: string; tone: "success" | "info" | "warning" | "neutral" }) {
  return (
    <div className="flex items-center gap-3 bg-[var(--surface)] px-5 py-4">
      <span className={cn(
        "grid size-10 place-items-center rounded-full",
        tone === "success" ? "bg-[#e1efe7] text-[#2d6a50]" : tone === "warning" ? "bg-[#fff0cf] text-[#9a6710]" : tone === "info" ? "bg-[#e2eeee] text-[#28666a]" : "bg-[#efede7] text-[#70756f]",
      )} aria-hidden="true">{icon}</span>
      <span><span className="block font-serif text-xl font-semibold text-[#173b2f]">{value}</span><span className="block text-xs font-semibold text-[var(--muted)]">{label}</span></span>
    </div>
  );
}

function evaluateEvidence(change: ChangeRecord, result: AdaptedWorksheet) {
  const block = change.blockId ? result.worksheet.blocks.find((item) => item.id === change.blockId) : null;
  if (change.kind === "remove_question") {
    return { matched: !block, detail: block ? "The removed question still appears in the adapted worksheet." : "The recorded source question does not appear in the adapted block list." };
  }
  if (!block) return { matched: false, detail: "This change is not tied to a single content block." };
  if (change.kind === "renumber" && block.type === "question") {
    const matched = block.number === change.after;
    return {
      matched,
      detail: matched ? "The adapted question number matches the code-owned audit record." : "The adapted question number does not match the audit record.",
    };
  }
  const expected = evidenceText(change.after);
  const matched = expected ? collectExactStrings(block).includes(expected) : canonicalSerialize(change.after) === canonicalSerialize(block);
  return {
    matched,
    detail: matched ? "The recorded after-value appears exactly in the adapted block." : "The recorded after-value was not found as an exact string in the adapted block.",
  };
}

function adaptationMatchesSource(result: AdaptedWorksheet, studentId: string, source: Worksheet) {
  return result.studentId === studentId &&
    result.sourceHash === source.sourceHash &&
    result.worksheet.sourceHash === source.sourceHash;
}

function isReviewableResult(result: AdaptedWorksheet) {
  return (result.status === "ready" || result.status === "needs_review") &&
    !result.issues.some(({ severity }) => severity === "error");
}

function collectExactStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(collectExactStrings);
  if (value && typeof value === "object") return Object.values(value).flatMap(collectExactStrings);
  return [];
}

function evidenceText(value: JsonValue): string | null {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.find((item): item is string => typeof item === "string") ?? null;
  if (value && typeof value === "object") {
    for (const key of ["text", "prompt", "starter", "title"] as const) {
      const item = value[key];
      if (typeof item === "string") return item;
    }
    const words = value.words;
    if (Array.isArray(words)) return words.find((item): item is string => typeof item === "string") ?? null;
  }
  return null;
}

function formatAuditValue(value: JsonValue): string {
  if (value === null) return "None";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map((item) => formatAuditValue(item)).join("\n");
  return Object.entries(value).map(([key, item]) => `${humanize(key)}: ${formatAuditValue(item)}`).join("\n");
}

function changeKindLabel(change: ChangeRecord) {
  const labels: Record<ChangeRecord["kind"], string> = {
    replace_text: "Simplified text",
    set_steps: "Chunked directions",
    remove_question: "Reduced item set",
    set_starter: "Sentence starter",
    insert_word_bank: "Vocabulary bank",
    renumber: "Question renumbered",
    restyle: "Layout enlarged",
  };
  return labels[change.kind];
}

function defaultRationale(change: ChangeRecord) {
  const labels: Record<ChangeRecord["kind"], string> = {
    replace_text: "Shortens language while preserving the source lesson and skill.",
    set_steps: "Breaks the same directions into smaller, actionable steps.",
    remove_question: "Keeps a representative set of questions for the same learning goal.",
    set_starter: "Adds a response entry point without supplying the answer.",
    insert_word_bank: "Surfaces key terms already required by the source lesson.",
    renumber: "Keeps question numbering sequential after an approved removal.",
    restyle: "Changes print layout only; lesson content stays identical.",
  };
  return labels[change.kind];
}

function humanize(value: string) {
  return value.replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}
