"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { z } from "zod";

import { AdaptedWorksheetSchema, StudentProfileSchema, WorksheetSchema } from "@/domain/schemas";
import type { AdaptedWorksheet, StudentProfile, Worksheet } from "@/domain/types";

export const STORAGE_KEY = "samepage:v1";
export const STORAGE_VERSION = 1 as const;

export type GenerationPhase = "idle" | "queued" | "generating" | "ready" | "error";

export type GenerationStatus = {
  phase: GenerationPhase;
  message?: string;
};

export type SamePageState = {
  hydrated: boolean;
  students: StudentProfile[];
  worksheet: Worksheet | null;
  adaptations: Record<string, AdaptedWorksheet>;
  approvals: Record<string, boolean>;
  workflowToken: string | null;
  generation: Record<string, GenerationStatus>;
};

export type SamePageAction =
  | { type: "HYDRATE"; payload: PersistedSamePageState | null }
  | { type: "LOAD_DEMO_CLASS"; students: StudentProfile[] }
  | { type: "ADD_STUDENT"; student: StudentProfile }
  | { type: "UPDATE_STUDENT"; student: StudentProfile }
  | { type: "REMOVE_STUDENT"; studentId: string }
  | { type: "SET_WORKSHEET"; worksheet: Worksheet }
  | { type: "SET_WORKFLOW_TOKEN"; workflowToken: string | null }
  | { type: "CLEAR_WORKSHEET" }
  | { type: "QUEUE_GENERATION"; studentIds: string[] }
  | { type: "SET_GENERATION_STATUS"; studentId: string; status: GenerationStatus }
  | { type: "UPSERT_ADAPTATION"; studentId: string; adaptation: AdaptedWorksheet }
  | { type: "SET_APPROVAL"; studentId: string; approved: boolean }
  | { type: "APPROVE_ALL"; studentIds: string[] }
  | { type: "CLEAR_GENERATED"; studentIds?: string[] };

export const persistedSamePageSchema = z.object({
  version: z.literal(STORAGE_VERSION),
  students: z.array(StudentProfileSchema),
  worksheet: WorksheetSchema.nullable(),
  adaptations: z.record(z.string(), AdaptedWorksheetSchema),
  approvals: z.record(z.string(), z.boolean()),
  workflowToken: z.string().max(2_000).nullable().optional().default(null),
});

export type PersistedSamePageState = z.infer<typeof persistedSamePageSchema>;

export const initialSamePageState: SamePageState = {
  hydrated: false,
  students: [],
  worksheet: null,
  adaptations: {},
  approvals: {},
  workflowToken: null,
  generation: {},
};

function withoutKey<T>(record: Record<string, T>, key: string) {
  const next = { ...record };
  delete next[key];
  return next;
}

function clearStudentArtifacts(state: SamePageState, studentId: string): SamePageState {
  return {
    ...state,
    adaptations: withoutKey(state.adaptations, studentId),
    approvals: withoutKey(state.approvals, studentId),
    generation: withoutKey(state.generation, studentId),
  };
}

function adaptationMatchesWorksheet(
  worksheet: Worksheet | null,
  studentId: string,
  adaptation: AdaptedWorksheet,
) {
  return Boolean(
    worksheet &&
      studentId === adaptation.studentId &&
      adaptation.sourceHash === worksheet.sourceHash &&
      adaptation.worksheet.sourceHash === worksheet.sourceHash,
  );
}

function isReviewableAdaptation(adaptation: AdaptedWorksheet) {
  return (adaptation.status === "ready" || adaptation.status === "needs_review") &&
    !adaptation.issues.some(({ severity }) => severity === "error");
}

function sanitizeArtifacts(
  worksheet: Worksheet | null,
  adaptations: Record<string, AdaptedWorksheet>,
  approvals: Record<string, boolean>,
) {
  const matchingAdaptations = worksheet
    ? Object.fromEntries(
        Object.entries(adaptations).filter(([studentId, adaptation]) =>
          adaptationMatchesWorksheet(worksheet, studentId, adaptation),
        ),
      )
    : {};
  const matchingApprovals = Object.fromEntries(
    Object.entries(approvals).filter(([studentId]) => {
      const adaptation = matchingAdaptations[studentId];
      return adaptation !== undefined && isReviewableAdaptation(adaptation);
    }),
  );

  return {
    adaptations: matchingAdaptations,
    approvals: matchingApprovals,
  };
}

export function sanitizePersistedState(
  state: PersistedSamePageState,
): PersistedSamePageState {
  const artifacts = sanitizeArtifacts(
    state.worksheet,
    state.adaptations,
    state.approvals,
  );
  return { ...state, ...artifacts };
}

function generationStatusForAdaptation(
  adaptation: AdaptedWorksheet,
): GenerationStatus {
  if (adaptation.status === "failed") {
    return { phase: "error", message: "Generation failed" };
  }
  if (isReviewableAdaptation(adaptation)) {
    return { phase: "ready", message: "Ready for review" };
  }
  if (adaptation.status === "pending" || adaptation.status === "queued") {
    return { phase: "queued", message: "Waiting to start" };
  }
  return { phase: "generating", message: "Generation in progress" };
}

export function samePageReducer(state: SamePageState, action: SamePageAction): SamePageState {
  switch (action.type) {
    case "HYDRATE":
      if (action.payload) {
        const payload = sanitizePersistedState(action.payload);
        return {
          ...initialSamePageState,
          hydrated: true,
          students: payload.students,
          worksheet: payload.worksheet,
          adaptations: payload.adaptations,
          approvals: payload.approvals,
          workflowToken: payload.workflowToken,
        };
      }
      return { ...initialSamePageState, hydrated: true };

    case "LOAD_DEMO_CLASS":
      return {
        ...state,
        students: action.students,
        adaptations: {},
        approvals: {},
        generation: {},
      };

    case "ADD_STUDENT":
      return { ...state, students: [...state.students, action.student] };

    case "UPDATE_STUDENT": {
      const next = clearStudentArtifacts(state, action.student.id);
      return {
        ...next,
        students: next.students.map((student) => (student.id === action.student.id ? action.student : student)),
      };
    }

    case "REMOVE_STUDENT": {
      const next = clearStudentArtifacts(state, action.studentId);
      return { ...next, students: next.students.filter((student) => student.id !== action.studentId) };
    }

    case "SET_WORKSHEET":
      return {
        ...state,
        worksheet: action.worksheet,
        adaptations: {},
        approvals: {},
        generation: {},
      };

    case "SET_WORKFLOW_TOKEN":
      return { ...state, workflowToken: action.workflowToken };

    case "CLEAR_WORKSHEET":
      return { ...state, worksheet: null, workflowToken: null, adaptations: {}, approvals: {}, generation: {} };

    case "QUEUE_GENERATION": {
      const queued = Object.fromEntries(
        action.studentIds.map((studentId) => [studentId, { phase: "queued" as const, message: "Waiting to start" }]),
      );
      const clearedAdaptations = { ...state.adaptations };
      const clearedApprovals = { ...state.approvals };
      for (const studentId of action.studentIds) {
        delete clearedAdaptations[studentId];
        delete clearedApprovals[studentId];
      }
      return {
        ...state,
        generation: { ...state.generation, ...queued },
        adaptations: clearedAdaptations,
        approvals: clearedApprovals,
      };
    }

    case "SET_GENERATION_STATUS":
      return { ...state, generation: { ...state.generation, [action.studentId]: action.status } };

    case "UPSERT_ADAPTATION": {
      const parsed = AdaptedWorksheetSchema.safeParse(action.adaptation);
      if (
        !parsed.success ||
        !adaptationMatchesWorksheet(
          state.worksheet,
          action.studentId,
          parsed.data,
        )
      ) {
        return state;
      }

      const artifacts = sanitizeArtifacts(
        state.worksheet,
        state.adaptations,
        state.approvals,
      );
      const approvals = { ...artifacts.approvals };
      if (isReviewableAdaptation(parsed.data)) {
        approvals[action.studentId] = false;
      } else {
        delete approvals[action.studentId];
      }
      return {
        ...state,
        adaptations: {
          ...artifacts.adaptations,
          [action.studentId]: parsed.data,
        },
        generation: {
          ...state.generation,
          [action.studentId]: generationStatusForAdaptation(parsed.data),
        },
        approvals,
      };
    }

    case "SET_APPROVAL": {
      const adaptation = state.adaptations[action.studentId];
      if (
        !adaptation ||
        !adaptationMatchesWorksheet(
          state.worksheet,
          action.studentId,
          adaptation,
        ) ||
        !isReviewableAdaptation(adaptation)
      ) {
        if (!(action.studentId in state.approvals)) return state;
        return {
          ...state,
          approvals: withoutKey(state.approvals, action.studentId),
        };
      }
      return {
        ...state,
        approvals: {
          ...state.approvals,
          [action.studentId]: action.approved,
        },
      };
    }

    case "APPROVE_ALL": {
      const artifacts = sanitizeArtifacts(
        state.worksheet,
        state.adaptations,
        state.approvals,
      );
      const eligibleIds = action.studentIds.filter((studentId) => {
        const adaptation = artifacts.adaptations[studentId];
        return adaptation !== undefined && isReviewableAdaptation(adaptation);
      });
      return {
        ...state,
        adaptations: artifacts.adaptations,
        approvals: {
          ...artifacts.approvals,
          ...Object.fromEntries(eligibleIds.map((studentId) => [studentId, true])),
        },
      };
    }

    case "CLEAR_GENERATED": {
      if (!action.studentIds) {
        return { ...state, adaptations: {}, approvals: {}, generation: {} };
      }
      const ids = new Set(action.studentIds);
      return {
        ...state,
        adaptations: Object.fromEntries(Object.entries(state.adaptations).filter(([id]) => !ids.has(id))),
        approvals: Object.fromEntries(Object.entries(state.approvals).filter(([id]) => !ids.has(id))),
        generation: Object.fromEntries(Object.entries(state.generation).filter(([id]) => !ids.has(id))),
      };
    }

    default:
      return state;
  }
}

export function parsePersistedState(raw: string | null): PersistedSamePageState | null {
  if (!raw) return null;
  try {
    const parsed = persistedSamePageSchema.safeParse(JSON.parse(raw));
    return parsed.success ? sanitizePersistedState(parsed.data) : null;
  } catch {
    return null;
  }
}

export function toPersistedState(state: SamePageState): PersistedSamePageState {
  return sanitizePersistedState({
    version: STORAGE_VERSION,
    students: state.students,
    worksheet: state.worksheet,
    adaptations: state.adaptations,
    approvals: state.approvals,
    workflowToken: state.workflowToken,
  });
}

type SamePageStore = {
  state: SamePageState;
  dispatch: (action: SamePageAction) => void;
};

const SamePageStoreContext = createContext<SamePageStore | null>(null);

export function SamePageStoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SamePageState>(initialSamePageState);
  const stateRef = useRef(state);
  const hydratedOnce = useRef(false);

  const dispatch = useCallback((action: SamePageAction) => {
    const next = samePageReducer(stateRef.current, action);
    stateRef.current = next;
    setState(next);

    if (typeof window !== "undefined" && next.hydrated && action.type !== "HYDRATE") {
      const snapshot = persistedSamePageSchema.safeParse(toPersistedState(next));
      if (snapshot.success) {
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot.data));
        } catch {
          // The in-memory workflow remains usable when storage is unavailable.
        }
      }
    }
  }, []);

  useEffect(() => {
    if (hydratedOnce.current) return;
    hydratedOnce.current = true;
    let raw: string | null = null;
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch {
      // Private browsing settings may deny storage access.
    }
    const saved = parsePersistedState(raw);
    dispatch({ type: "HYDRATE", payload: saved });
  }, [dispatch]);

  const value = useMemo(() => ({ state, dispatch }), [dispatch, state]);
  return <SamePageStoreContext.Provider value={value}>{children}</SamePageStoreContext.Provider>;
}

export function useSamePageStore() {
  const store = useContext(SamePageStoreContext);
  if (!store) throw new Error("useSamePageStore must be used within SamePageStoreProvider");
  return store;
}
