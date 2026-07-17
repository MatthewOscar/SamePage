"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowRight, Check, ClipboardPaste, FileText, LoaderCircle, Sparkles, Upload } from "lucide-react";

import { SAMPLE_SOURCE_TEXT, SAMPLE_WORKSHEET } from "@/domain/fixtures";
import { generateSourceHash } from "@/domain/hash";
import { WorksheetSchema } from "@/domain/schemas";
import { validateWorksheetStructure } from "@/domain/validation";
import type { Worksheet } from "@/domain/types";
import { extractTextFromPdf } from "@/lib/pdf-extract";
import { AppShell } from "@/components/app-shell";
import { Button, Card, Field, StatusPill, inputClassName } from "@/components/ui";
import { WorksheetPreview } from "@/components/worksheet-preview";
import { useSamePageStore } from "@/store/samepage-store";
import { cn } from "@/lib/utils";

type SaveState = "idle" | "saving" | "saved";

export default function WorksheetPage() {
  return <WorksheetExperience />;
}

function WorksheetExperience() {
  const { state } = useSamePageStore();
  if (!state.hydrated) {
    return (
      <AppShell eyebrow="Step 2 of 4" title="Bring in the shared worksheet" description="Loading your locally saved worksheet…">
        <Card className="grid min-h-72 place-items-center"><LoaderCircle className="size-6 animate-spin text-[#356a56]" aria-label="Loading worksheet" /></Card>
      </AppShell>
    );
  }
  return <HydratedWorksheetExperience />;
}

function HydratedWorksheetExperience() {
  const router = useRouter();
  const { state, dispatch } = useSamePageStore();
  const editSequence = useRef(0);
  const latestSave = useRef<Promise<Worksheet> | null>(null);
  const [sourceText, setSourceText] = useState(() => state.worksheet ? worksheetToPlainText(state.worksheet) : "");
  const [sourceKind, setSourceKind] = useState<"paste" | "pdf" | "sample">("paste");
  const [title, setTitle] = useState(() => state.worksheet?.title ?? "");
  const [gradeLevel, setGradeLevel] = useState(() => state.worksheet?.gradeLevel ?? 4);
  const [subject, setSubject] = useState(() => state.worksheet?.subject ?? "Science");
  const [preview, setPreview] = useState<Worksheet | null>(() => state.worksheet);
  const [saveState, setSaveState] = useState<SaveState>(() => state.worksheet ? "saved" : "idle");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [parsing, setParsing] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [requiresParse, setRequiresParse] = useState(false);

  function useSample() {
    const sample = structuredClone(SAMPLE_WORKSHEET);
    setSourceText(SAMPLE_SOURCE_TEXT);
    setTitle(sample.title);
    setGradeLevel(sample.gradeLevel);
    setSubject(sample.subject);
    setSourceKind("sample");
    setPreview(sample);
    setError("");
    setRequiresParse(false);
    setNotice("Sample worksheet loaded. Every block remains editable before generation.");
    setSaveState("saved");
    dispatch({ type: "SET_WORKSHEET", worksheet: sample });
    dispatch({ type: "SET_WORKFLOW_TOKEN", workflowToken: null });
  }

  async function parseSource() {
    if (!sourceText.trim()) {
      setError("Paste worksheet text or upload a PDF before parsing.");
      return;
    }
    setParsing(true);
    setError("");
    try {
      const response = await fetch("/api/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          sourceText,
          title: title.trim(),
          gradeLevel,
          subject: subject.trim(),
          sourceKind,
        }),
      });
      const payload = await response.json() as { worksheet?: Worksheet; workflowToken?: string | null; error?: string };
      if (!response.ok || !payload.worksheet) {
        throw new Error(payload.error || "The worksheet ingestion service could not parse this source.");
      }
      const parsedWorksheet = WorksheetSchema.safeParse(payload.worksheet);
      if (!parsedWorksheet.success) throw new Error("The ingestion service returned an invalid worksheet structure.");
      const worksheet = parsedWorksheet.data;
      const structureIssues = validateWorksheetStructure(worksheet).filter(({ severity }) => severity === "error");
      if (structureIssues.length) throw new Error(structureIssues[0].message);
      setPreview(worksheet);
      setTitle(worksheet.title);
      setGradeLevel(worksheet.gradeLevel);
      setSubject(worksheet.subject);
      setSaveState("saved");
      setRequiresParse(false);
      setNotice(`Parsed ${worksheet.blocks.length} editable blocks. Review the preview before continuing.`);
      dispatch({ type: "SET_WORKSHEET", worksheet });
      dispatch({ type: "SET_WORKFLOW_TOKEN", workflowToken: payload.workflowToken ?? null });
    } catch (parseError) {
      setError(parseError instanceof Error ? parseError.message : "We could not parse that worksheet.");
    } finally {
      setParsing(false);
    }
  }

  async function handlePdf(file: File | undefined) {
    if (!file) return;
    setExtracting(true);
    setError("");
    try {
      const text = await extractTextFromPdf(file);
      setSourceText(text);
      setSourceKind("pdf");
      setRequiresParse(true);
      if (!title) setTitle(file.name.replace(/\.pdf$/i, ""));
      setNotice("PDF text extracted locally. Check the text, then parse the worksheet.");
    } catch (extractError) {
      setError(extractError instanceof Error ? extractError.message : "We could not read that PDF.");
    } finally {
      setExtracting(false);
    }
  }

  function commitEdit(next: Worksheet) {
    const hadGenerated = Object.keys(state.adaptations).length > 0 || Object.keys(state.approvals).length > 0;
    setPreview(next);
    setTitle(next.title);
    setGradeLevel(next.gradeLevel);
    setSubject(next.subject);
    setSourceText(worksheetToPlainText(next));
    setSaveState("saving");
    dispatch({ type: "CLEAR_GENERATED" });
    if (hadGenerated) setNotice("Source changed. Prior adaptations and approvals were cleared to prevent stale exports.");
    if (sourceKind === "sample" && !state.workflowToken) {
      setSourceKind("paste");
      setRequiresParse(true);
      setNotice("The edited sample is now a custom worksheet. Parse it once more to validate the new source before generation.");
    }

    const sequence = ++editSequence.current;
    const save = generateSourceHash(next).then((sourceHash) => {
      const saved = { ...next, sourceHash };
      if (sequence === editSequence.current) {
        dispatch({ type: "SET_WORKSHEET", worksheet: saved });
        setPreview(saved);
        setSaveState("saved");
      }
      return saved;
    });
    latestSave.current = save;
  }

  function updateMetadata(field: "title" | "gradeLevel" | "subject", value: string | number) {
    const makesSampleCustom = sourceKind === "sample";
    if (makesSampleCustom) {
      setSourceKind("paste");
      setRequiresParse(true);
    }
    if (field === "title") setTitle(String(value));
    if (field === "gradeLevel") setGradeLevel(Number(value));
    if (field === "subject") setSubject(String(value));
    if (requiresParse || makesSampleCustom) return;
    if (preview) commitEdit({ ...preview, [field]: value, revision: preview.revision + 1 });
  }

  async function continueToGenerate() {
    if (latestSave.current) await latestSave.current;
    if (preview) router.push("/generate");
  }

  const questionCount = preview?.blocks.filter((block) => block.type === "question").length ?? 0;
  const structureIssues = preview ? validateWorksheetStructure(preview).filter(({ severity }) => severity === "error") : [];
  const previewIsValid = preview ? WorksheetSchema.safeParse(preview).success && structureIssues.length === 0 : false;

  return (
    <AppShell
      eyebrow="Step 2 of 4"
      title="Bring in the shared worksheet"
      description="Paste the source or extract text from a PDF. SamePage turns it into a structured, editable paper preview before any adaptation begins."
      actions={
        <Button variant="secondary" onClick={useSample}>
          <Sparkles className="size-4" aria-hidden="true" />
          Use sample worksheet
        </Button>
      }
    >
      {notice ? (
        <div role="status" className="mb-5 flex items-start gap-2 rounded-xl border border-[#b8cec1] bg-[#edf5f0] px-4 py-3 text-sm text-[#295744]">
          <Check className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      ) : null}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(21rem,0.72fr)_minmax(34rem,1.28fr)]">
        <div className="space-y-5 xl:sticky xl:top-5">
          <Card className="overflow-hidden">
            <div className="border-b border-[var(--line)] bg-[#f1ede3]/65 px-5 py-4">
              <h2 className="flex items-center gap-2 font-serif text-lg font-semibold text-[#173b2f]">
                <ClipboardPaste className="size-5 text-[#356a56]" aria-hidden="true" />
                Source worksheet
              </h2>
              <p className="mt-1 text-xs leading-5 text-[var(--muted)]">Text extraction happens before content is sent for adaptation.</p>
            </div>
            <div className="space-y-4 p-5">
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_7.5rem]">
                <Field label="Worksheet title" htmlFor="worksheet-title">
                  <input
                    id="worksheet-title"
                    value={title}
                    onChange={(event) => updateMetadata("title", event.target.value)}
                    placeholder="Food Chains"
                    className={inputClassName}
                  />
                </Field>
                <Field label="Grade" htmlFor="worksheet-grade">
                  <select
                    id="worksheet-grade"
                    value={gradeLevel}
                    onChange={(event) => updateMetadata("gradeLevel", Number(event.target.value))}
                    className={inputClassName}
                  >
                    {Array.from({ length: 12 }, (_, index) => index + 1).map((grade) => (
                      <option key={grade} value={grade}>Grade {grade}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="Subject" htmlFor="worksheet-subject">
                <input
                  id="worksheet-subject"
                  value={subject}
                  onChange={(event) => updateMetadata("subject", event.target.value)}
                  placeholder="Science"
                  className={inputClassName}
                />
              </Field>
              <Field
                label="Paste worksheet text"
                htmlFor="worksheet-source"
                hint="Headings, directions, numbered questions, multiple-choice options, and word banks are recognized."
              >
                <textarea
                  id="worksheet-source"
                  value={sourceText}
                  onChange={(event) => {
                    setSourceText(event.target.value);
                    setSourceKind("paste");
                    setRequiresParse(true);
                  }}
                  rows={13}
                  placeholder="Paste the full worksheet here…"
                  className={cn(inputClassName, "resize-y leading-6")}
                  aria-describedby="worksheet-source-hint"
                />
              </Field>

              <div className="relative flex items-center gap-3 py-1">
                <span className="h-px flex-1 bg-[var(--line)]" />
                <span className="text-[0.65rem] font-extrabold uppercase tracking-[0.12em] text-[var(--muted)]">or</span>
                <span className="h-px flex-1 bg-[var(--line)]" />
              </div>

              <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#9ea89f] bg-[#f8f8f3] px-4 py-2 text-sm font-bold text-[#315b4b] transition-colors hover:border-[#356a56] hover:bg-[#eef4f0]">
                {extracting ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Upload className="size-4" aria-hidden="true" />}
                {extracting ? "Extracting PDF…" : "Upload a PDF"}
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  className="sr-only"
                  disabled={extracting}
                  aria-label="Upload worksheet PDF"
                  onChange={(event) => void handlePdf(event.target.files?.[0])}
                />
              </label>

              {error ? (
                <p role="alert" className="flex items-start gap-2 rounded-lg border border-[#e4b3ac] bg-[#fae8e5] px-3 py-2 text-xs font-semibold leading-5 text-[#8d332b]">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                  {error}
                </p>
              ) : null}

              <Button className="w-full" size="lg" disabled={parsing || !sourceText.trim()} onClick={() => void parseSource()}>
                {parsing ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <FileText className="size-4" aria-hidden="true" />}
                Parse worksheet
              </Button>
            </div>
          </Card>

          {preview ? (
            <Card className="p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-bold text-[var(--muted)]">Structured source</span>
                <StatusPill tone={saveState === "saving" ? "warning" : "success"}>
                  {saveState === "saving" ? <LoaderCircle className="size-3 animate-spin" aria-hidden="true" /> : <Check className="size-3" aria-hidden="true" />}
                  {saveState === "saving" ? "Saving changes" : "Saved locally"}
                </StatusPill>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-lg bg-[#f3f0e8] p-3"><dt className="text-[var(--muted)]">Blocks</dt><dd className="mt-1 font-serif text-lg font-semibold">{preview.blocks.length}</dd></div>
                <div className="rounded-lg bg-[#f3f0e8] p-3"><dt className="text-[var(--muted)]">Questions</dt><dd className="mt-1 font-serif text-lg font-semibold">{questionCount}</dd></div>
              </dl>
            </Card>
          ) : null}
        </div>

        <section aria-labelledby="preview-heading">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 id="preview-heading" className="font-serif text-xl font-semibold text-[#173b2f]">Paper & Ink preview</h2>
              <p className="mt-1 text-xs text-[var(--muted)]">Edit any structured block directly on the page.</p>
            </div>
            {preview ? <StatusPill tone="neutral">Revision {preview.revision}</StatusPill> : null}
          </div>
          {preview ? (
            <WorksheetPreview worksheet={preview} editable onChange={commitEdit} />
          ) : (
            <Card className="grid min-h-[48rem] place-items-center border-dashed px-8 text-center">
              <div className="max-w-sm">
                <FileText className="mx-auto size-10 text-[#8fa095]" aria-hidden="true" />
                <h3 className="mt-4 font-serif text-lg font-semibold text-[#173b2f]">Your worksheet will appear here</h3>
                <p className="mt-2 text-sm leading-6 text-[var(--muted)]">Use the sample, paste text, or upload a PDF to create an editable structured preview.</p>
              </div>
            </Card>
          )}
        </section>
      </div>

      <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-[18px] border border-[#b9cbbf] bg-[#edf3ef] px-5 py-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm font-bold text-[#214d3b]">
            {requiresParse ? "Parse the updated source before continuing." : preview ? "Worksheet structure is ready." : "A parsed worksheet is required."}
          </p>
          <p className={cn("mt-0.5 text-xs leading-5", preview && !previewIsValid ? "font-semibold text-[#8d332b]" : "text-[var(--muted)]")}>
            {preview && !previewIsValid ? structureIssues[0]?.message ?? "Finish any empty or invalid fields before continuing." : "Generation always uses the exact revision shown in this preview."}
          </p>
        </div>
        <Button size="lg" disabled={!preview || !previewIsValid || saveState === "saving" || requiresParse} onClick={() => void continueToGenerate()}>
          Continue to generate
          <ArrowRight className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </AppShell>
  );
}

function worksheetToPlainText(worksheet: Worksheet) {
  const lines = [worksheet.title, `Grade: ${worksheet.gradeLevel}`, `Subject: ${worksheet.subject}`, ""];
  for (const block of worksheet.blocks) {
    switch (block.type) {
      case "heading":
        if (block.text !== worksheet.title) lines.push(block.text, "");
        break;
      case "passage":
        lines.push(block.title ? `Passage — ${block.title}:` : "Passage:", block.text, "");
        break;
      case "directions":
        lines.push("Directions:", block.text, ...block.steps.map((step) => `- ${step}`), "");
        break;
      case "question":
        lines.push(`${block.number}. ${block.prompt}${block.choices ? ` ${block.choices.map((choice, index) => `${String.fromCharCode(65 + index)}. ${choice}`).join(" ")}` : ""}`);
        break;
      case "word_bank":
        lines.push(`Word Bank: ${block.words.join(", ")}`);
        break;
    }
  }
  return lines.join("\n").trim();
}
