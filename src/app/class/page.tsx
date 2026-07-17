"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ChevronRight, GraduationCap, LockKeyhole, Pencil, Plus, Sparkles, UsersRound } from "lucide-react";

import { ACCOMMODATION_LABELS, DEMO_STUDENTS } from "@/domain";
import type { AccommodationId, StudentProfile } from "@/domain/types";
import { AppShell } from "@/components/app-shell";
import { StudentDialog, makeBlankStudent } from "@/components/student-dialog";
import { Button, Card, EmptyState, StatusPill } from "@/components/ui";
import { useSamePageStore } from "@/store/samepage-store";

export default function ClassPage() {
  return <ClassExperience />;
}

function ClassExperience() {
  const { state, dispatch } = useSamePageStore();
  const [editingStudent, setEditingStudent] = useState<StudentProfile | null>(null);
  const editButtonRef = useRef<HTMLButtonElement | null>(null);

  function closeDialog() {
    setEditingStudent(null);
    window.setTimeout(() => editButtonRef.current?.focus(), 0);
  }

  function saveStudent(student: StudentProfile) {
    const exists = state.students.some((item) => item.id === student.id);
    dispatch({ type: exists ? "UPDATE_STUDENT" : "ADD_STUDENT", student });
    closeDialog();
  }

  const enabledSupportCount = state.students.reduce(
    (sum, student) => sum + student.accommodations.filter((item) => item.enabled).length,
    0,
  );

  if (!state.hydrated) {
    return (
      <AppShell eyebrow="Step 1 of 4" title="Build your class" description="Loading your locally saved class…">
        <Card className="grid min-h-72 place-items-center" aria-busy="true">
          <span className="text-sm font-semibold text-[var(--muted)]">Loading class profiles…</span>
        </Card>
      </AppShell>
    );
  }

  return (
    <AppShell
      eyebrow="Step 1 of 4"
      title="Build your class"
      description="Add only what matters for adapting this worksheet. Profiles stay in this browser, and teacher notes never leave this device."
      actions={
        <>
          {state.students.length ? (
            <Button
              variant="secondary"
              onClick={() => dispatch({ type: "LOAD_DEMO_CLASS", students: DEMO_STUDENTS })}
            >
              <Sparkles className="size-4" aria-hidden="true" />
              Load demo class
            </Button>
          ) : null}
          <Button
            ref={(node) => {
              editButtonRef.current = node;
            }}
            onClick={() => setEditingStudent(makeBlankStudent())}
          >
            <Plus className="size-4" aria-hidden="true" />
            Add student
          </Button>
        </>
      }
    >
      {state.students.length ? (
        <>
          <Card className="mb-6 grid gap-px overflow-hidden bg-[var(--line)] sm:grid-cols-3">
            <Metric icon={<UsersRound className="size-5" />} value={String(state.students.length)} label="students included" />
            <Metric icon={<GraduationCap className="size-5" />} value={String(enabledSupportCount)} label="active supports" />
            <Metric icon={<LockKeyhole className="size-5" />} value="Local" label="profile storage" />
          </Card>

          <section aria-labelledby="student-list-heading">
            <div className="mb-3 flex items-center justify-between gap-4">
              <h2 id="student-list-heading" className="font-serif text-xl font-semibold text-[#173b2f]">
                Student profiles
              </h2>
              <p className="text-xs font-semibold text-[var(--muted)]">{state.students.length} selected for this run</p>
            </div>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {state.students.map((student, index) => {
                const enabled = student.accommodations.filter((item) => item.enabled);
                return (
                  <Card key={student.id} className="group relative overflow-hidden p-5 transition-shadow hover:shadow-[0_15px_42px_rgb(31_48_38_/_10%)]">
                    <div className="flex items-start gap-3">
                      <span
                        aria-hidden="true"
                        className="grid size-11 shrink-0 place-items-center rounded-full bg-[#e4eee8] font-serif text-lg font-semibold text-[#225b48]"
                      >
                        {student.displayName.slice(0, 1).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate font-serif text-lg font-semibold text-[#173b2f]">{student.displayName}</h3>
                        <p className="text-xs font-semibold text-[var(--muted)]">Grade {student.gradeLevel}</p>
                      </div>
                      <Button
                        ref={index === 0 ? (node) => { editButtonRef.current = node; } : undefined}
                        variant="quiet"
                        size="sm"
                        aria-label={`Edit ${student.displayName}`}
                        className="size-9 px-0"
                        onClick={(event) => {
                          editButtonRef.current = event.currentTarget;
                          setEditingStudent(student);
                        }}
                      >
                        <Pencil className="size-4" aria-hidden="true" />
                      </Button>
                    </div>

                    <div className="mt-5 min-h-[4.5rem]">
                      {enabled.length ? (
                        <div className="flex flex-wrap gap-1.5">
                          {enabled.map((accommodation) => (
                            <StatusPill key={accommodation.id} tone="info">
                              {ACCOMMODATION_LABELS[accommodation.id]}
                            </StatusPill>
                          ))}
                        </div>
                      ) : (
                        <p className="rounded-lg border border-dashed border-[var(--line)] px-3 py-2 text-xs leading-5 text-[var(--muted)]">
                          Original worksheet format — no adaptations selected.
                        </p>
                      )}
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-[var(--line)] pt-3 text-xs">
                      <span className="font-semibold text-[var(--muted)]">{enabled.length} supports</span>
                      {student.notes ? (
                        <span className="flex items-center gap-1 font-semibold text-[#356a56]">
                          <LockKeyhole className="size-3" aria-hidden="true" />
                          Local note
                        </span>
                      ) : (
                        <span className="text-[var(--muted)]">No private note</span>
                      )}
                    </div>
                  </Card>
                );
              })}
            </div>
          </section>

          <div className="mt-8 flex flex-col items-start justify-between gap-4 rounded-[18px] border border-[#b9cbbf] bg-[#edf3ef] px-5 py-4 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-bold text-[#214d3b]">Class profiles are ready.</p>
              <p className="mt-0.5 text-xs leading-5 text-[var(--muted)]">Next, bring in the shared worksheet everyone will work from.</p>
            </div>
            <Link
              href="/worksheet"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#214d3b] bg-[#214d3b] px-4 py-2 text-sm font-bold text-white shadow-[0_5px_14px_rgb(33_77_59_/_18%)] transition-transform hover:-translate-y-px hover:bg-[#173d2f]"
            >
              Continue to worksheet
              <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
        </>
      ) : (
        <EmptyState
          icon={<UsersRound className="size-6" aria-hidden="true" />}
          title="Start with a class"
          description="Load the six-student demo to see the full workflow, or add your own student profiles one at a time."
          action={
            <Button onClick={() => dispatch({ type: "LOAD_DEMO_CLASS", students: DEMO_STUDENTS })}>
              <Sparkles className="size-4" aria-hidden="true" />
              Load demo class
            </Button>
          }
        />
      )}

      {editingStudent ? (
        <StudentDialog
          student={editingStudent}
          labels={ACCOMMODATION_LABELS as Record<AccommodationId, string>}
          onSave={saveStudent}
          onClose={closeDialog}
        />
      ) : null}
    </AppShell>
  );
}

function Metric({ icon, value, label }: { icon: React.ReactNode; value: string; label: string }) {
  return (
    <div className="flex items-center gap-3 bg-[var(--surface)] px-5 py-4">
      <span className="grid size-10 place-items-center rounded-full bg-[#e6eee9] text-[#225b48]" aria-hidden="true">{icon}</span>
      <span>
        <span className="block font-serif text-xl font-semibold text-[#173b2f]">{value}</span>
        <span className="block text-xs font-semibold text-[var(--muted)]">{label}</span>
      </span>
    </div>
  );
}
