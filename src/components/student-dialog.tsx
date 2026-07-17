"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Check, LockKeyhole, X } from "lucide-react";

import type { Accommodation, AccommodationId, StudentProfile } from "@/domain/types";
import { StudentProfileSchema } from "@/domain/schemas";
import { Button, Field, inputClassName } from "@/components/ui";
import { cn } from "@/lib/utils";

type AccommodationLabels = Record<AccommodationId, string>;

const DEFAULT_ACCOMMODATIONS: Accommodation[] = [
  { id: "simplified_language", enabled: false, params: { targetGrade: 3 } },
  { id: "chunked_directions", enabled: false, params: { maxWordsPerStep: 12 } },
  { id: "reduced_items", enabled: false, params: { targetItemCount: 4 } },
  { id: "sentence_starters", enabled: false, params: { style: "brief" } },
  { id: "key_vocab_support", enabled: false, params: { maxTerms: 6 } },
  { id: "enlarged_format", enabled: false, params: { fontSizePt: 14, lineHeight: 1.5 } },
];

export function makeBlankStudent(): StudentProfile {
  const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `student-${Date.now()}`;
  return {
    id: `student-${id}`,
    displayName: "",
    gradeLevel: 5,
    accommodations: DEFAULT_ACCOMMODATIONS.map((item) => ({ ...item, params: { ...item.params } }) as Accommodation),
    notes: null,
  };
}

function ensureAllAccommodations(student: StudentProfile): Accommodation[] {
  return DEFAULT_ACCOMMODATIONS.map((fallback) => {
    const saved = student.accommodations.find((item) => item.id === fallback.id);
    return saved ? ({ ...saved, params: { ...saved.params } } as Accommodation) : ({ ...fallback, params: { ...fallback.params } } as Accommodation);
  });
}

function updateAccommodationParam(accommodation: Accommodation, value: string, secondValue?: string): Accommodation {
  switch (accommodation.id) {
    case "simplified_language":
      return { ...accommodation, params: { targetGrade: value ? Number(value) : null } };
    case "chunked_directions":
      return { ...accommodation, params: { maxWordsPerStep: value ? Number(value) : null } };
    case "reduced_items":
      return { ...accommodation, params: { targetItemCount: value ? Number(value) : null } };
    case "sentence_starters":
      return { ...accommodation, params: { style: value === "guided" ? "guided" : value === "brief" ? "brief" : null } };
    case "key_vocab_support":
      return { ...accommodation, params: { maxTerms: value ? Number(value) : null } };
    case "enlarged_format":
      return {
        ...accommodation,
        params: {
          fontSizePt: value ? Number(value) : null,
          lineHeight: secondValue ? Number(secondValue) : accommodation.params.lineHeight,
        },
      };
  }
}

export function StudentDialog({
  student,
  labels,
  onSave,
  onClose,
}: {
  student: StudentProfile;
  labels: AccommodationLabels;
  onSave: (student: StudentProfile) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<StudentProfile>(() => ({
    ...student,
    accommodations: ensureAllAccommodations(student),
  }));
  const [error, setError] = useState("");

  useEffect(() => {
    nameRef.current?.focus();
  }, []);

  function handleDialogKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
      return;
    }

    if (event.key !== "Tab") return;
    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
    );
    if (!focusable?.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function toggleAccommodation(id: AccommodationId) {
    setDraft((current) => ({
      ...current,
      accommodations: current.accommodations.map((item) =>
        item.id === id ? ({ ...item, enabled: !item.enabled } as Accommodation) : item,
      ),
    }));
  }

  function setParam(id: AccommodationId, value: string, secondValue?: string) {
    setDraft((current) => ({
      ...current,
      accommodations: current.accommodations.map((item) =>
        item.id === id ? updateAccommodationParam(item, value, secondValue) : item,
      ),
    }));
  }

  function submit() {
    const displayName = draft.displayName.trim();
    if (!displayName) {
      setError("Enter a name teachers can recognize.");
      nameRef.current?.focus();
      return;
    }
    const parsed = StudentProfileSchema.safeParse({
      ...draft,
      displayName,
      notes: draft.notes?.trim() || null,
    });
    if (!parsed.success) {
      setError("Check each enabled support and keep its value within the shown range.");
      return;
    }
    onSave(parsed.data);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#10251d]/45 p-3 py-8 backdrop-blur-[2px] sm:p-8"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        onKeyDown={handleDialogKeys}
        className="w-full max-w-3xl overflow-hidden rounded-[20px] border border-[#c7c0b2] bg-[var(--surface)] shadow-[0_25px_90px_rgb(15_34_27_/_28%)]"
      >
        <div className="flex items-start justify-between gap-5 border-b border-[var(--line)] bg-[#f1ede3]/70 px-5 py-5 sm:px-7">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#7b5e28]">Student profile</p>
            <h2 id={titleId} className="mt-1 font-serif text-2xl font-semibold text-[#173b2f]">
              {student.displayName ? `Edit ${student.displayName}` : "Add a student"}
            </h2>
            <p id={descriptionId} className="mt-1 text-sm leading-5 text-[var(--muted)]">
              Choose only the supports this student already uses in class.
            </p>
          </div>
          <Button variant="quiet" size="sm" aria-label="Close student dialog" onClick={onClose} className="size-10 px-0">
            <X className="size-5" aria-hidden="true" />
          </Button>
        </div>

        <div className="max-h-[calc(100vh-12rem)] overflow-y-auto px-5 py-6 sm:px-7">
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
            <Field label="Student name" htmlFor="student-name" error={error || undefined}>
              <input
                ref={nameRef}
                id="student-name"
                value={draft.displayName}
                onChange={(event) => {
                  setDraft((current) => ({ ...current, displayName: event.target.value }));
                  if (error) setError("");
                }}
                className={inputClassName}
                autoComplete="off"
                aria-invalid={Boolean(error)}
                aria-describedby={error ? "student-name-error" : undefined}
              />
            </Field>
            <Field label="Grade" htmlFor="student-grade">
              <select
                id="student-grade"
                value={draft.gradeLevel}
                onChange={(event) => setDraft((current) => ({ ...current, gradeLevel: Number(event.target.value) }))}
                className={inputClassName}
              >
                {Array.from({ length: 12 }, (_, index) => index + 1).map((grade) => (
                  <option key={grade} value={grade}>
                    Grade {grade}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <fieldset className="mt-7">
            <legend className="text-sm font-extrabold text-[#26382f]">Accommodations</legend>
            <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
              Turn on a support to set its classroom-specific target.
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {draft.accommodations.map((accommodation) => (
                <div
                  key={accommodation.id}
                  className={cn(
                    "rounded-xl border p-3.5 transition-colors",
                    accommodation.enabled ? "border-[#7da08f] bg-[#eef5f1]" : "border-[var(--line)] bg-[#faf8f2]",
                  )}
                >
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={accommodation.enabled}
                      onChange={() => toggleAccommodation(accommodation.id)}
                      className="peer sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className="mt-0.5 grid size-5 shrink-0 place-items-center rounded border border-[#8e928b] bg-white text-white peer-checked:border-[#214d3b] peer-checked:bg-[#214d3b] peer-focus-visible:ring-2 peer-focus-visible:ring-[#356a56] peer-focus-visible:ring-offset-2"
                    >
                      {accommodation.enabled ? <Check className="size-3.5" /> : null}
                    </span>
                    <span className="text-sm font-bold leading-5 text-[#26382f]">{labels[accommodation.id]}</span>
                  </label>
                  {accommodation.enabled ? (
                    <div className="ml-8 mt-3">
                      <AccommodationParameter accommodation={accommodation} onChange={setParam} />
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          </fieldset>

          <Field
            label="Teacher notes"
            htmlFor="student-notes"
            className="mt-7"
            hint="Optional. Use this for classroom context, never diagnoses. These notes stay on this device."
          >
            <textarea
              id="student-notes"
              value={draft.notes ?? ""}
              onChange={(event) => setDraft((current) => ({ ...current, notes: event.target.value }))}
              rows={3}
              maxLength={400}
              className={cn(inputClassName, "resize-y")}
              aria-describedby="student-notes-hint"
            />
          </Field>
          <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-[#356a56]">
            <LockKeyhole className="size-3.5" aria-hidden="true" />
            Excluded from generation requests
          </p>
        </div>

        <div className="flex flex-col-reverse gap-2 border-t border-[var(--line)] bg-[#f5f2e9]/70 px-5 py-4 sm:flex-row sm:justify-end sm:px-7">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit}>Save student</Button>
        </div>
      </div>
    </div>
  );
}

function AccommodationParameter({
  accommodation,
  onChange,
}: {
  accommodation: Accommodation;
  onChange: (id: AccommodationId, value: string, secondValue?: string) => void;
}) {
  const selectClasses = cn(inputClassName, "min-h-9 py-1 text-xs");
  switch (accommodation.id) {
    case "simplified_language":
      return (
        <label className="block text-xs font-semibold text-[var(--muted)]">
          Target reading grade
          <select
            aria-label="Target reading grade"
            className={cn(selectClasses, "mt-1")}
            value={accommodation.params.targetGrade ?? ""}
            onChange={(event) => onChange(accommodation.id, event.target.value)}
          >
            {Array.from({ length: 8 }, (_, index) => index + 1).map((grade) => (
              <option key={grade} value={grade}>Grade {grade}</option>
            ))}
          </select>
        </label>
      );
    case "chunked_directions":
      return (
        <label className="block text-xs font-semibold text-[var(--muted)]">
          Maximum words per step
          <input
            aria-label="Maximum words per step"
            type="number"
            min={4}
            max={30}
            className={cn(selectClasses, "mt-1")}
            value={accommodation.params.maxWordsPerStep ?? ""}
            onChange={(event) => onChange(accommodation.id, event.target.value)}
          />
        </label>
      );
    case "reduced_items":
      return (
        <label className="block text-xs font-semibold text-[var(--muted)]">
          Target question count
          <input
            aria-label="Target question count"
            type="number"
            min={1}
            max={20}
            className={cn(selectClasses, "mt-1")}
            value={accommodation.params.targetItemCount ?? ""}
            onChange={(event) => onChange(accommodation.id, event.target.value)}
          />
        </label>
      );
    case "sentence_starters":
      return (
        <label className="block text-xs font-semibold text-[var(--muted)]">
          Starter style
          <select
            aria-label="Starter style"
            className={cn(selectClasses, "mt-1")}
            value={accommodation.params.style ?? ""}
            onChange={(event) => onChange(accommodation.id, event.target.value)}
          >
            <option value="brief">Brief prompts</option>
            <option value="guided">Guided stems</option>
          </select>
        </label>
      );
    case "key_vocab_support":
      return (
        <label className="block text-xs font-semibold text-[var(--muted)]">
          Maximum vocabulary terms
          <input
            aria-label="Maximum vocabulary terms"
            type="number"
            min={3}
            max={6}
            className={cn(selectClasses, "mt-1")}
            value={accommodation.params.maxTerms ?? ""}
            onChange={(event) => onChange(accommodation.id, event.target.value)}
          />
        </label>
      );
    case "enlarged_format":
      return (
        <div className="grid grid-cols-2 gap-2">
          <label className="block text-xs font-semibold text-[var(--muted)]">
            Font size
            <select
              aria-label="Worksheet font size"
              className={cn(selectClasses, "mt-1")}
              value={accommodation.params.fontSizePt ?? ""}
              onChange={(event) => onChange(accommodation.id, event.target.value, String(accommodation.params.lineHeight ?? 1.5))}
            >
              {[12, 14, 16, 18].map((size) => <option key={size} value={size}>{size} pt</option>)}
            </select>
          </label>
          <label className="block text-xs font-semibold text-[var(--muted)]">
            Line spacing
            <select
              aria-label="Worksheet line spacing"
              className={cn(selectClasses, "mt-1")}
              value={accommodation.params.lineHeight ?? ""}
              onChange={(event) => onChange(accommodation.id, String(accommodation.params.fontSizePt ?? 14), event.target.value)}
            >
              {[1.35, 1.5, 1.75, 2].map((height) => <option key={height} value={height}>{height}×</option>)}
            </select>
          </label>
        </div>
      );
  }
}
