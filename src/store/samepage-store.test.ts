import { beforeEach, describe, expect, it } from "vitest";

import {
  DEFAULT_WORKSHEET_LAYOUT,
  DEMO_STUDENTS,
  FOOD_CHAIN_WORKSHEET,
  type AdaptedWorksheet,
  type GenerationStatus as DomainGenerationStatus,
} from "@/domain";

import {
  STORAGE_KEY,
  STORAGE_VERSION,
  initialSamePageState,
  parsePersistedState,
  samePageReducer,
  toPersistedState,
  type PersistedSamePageState,
  type SamePageState,
} from "./samepage-store";

const OLD_SOURCE_HASH = "a".repeat(64);

function adaptation(
  studentId: string,
  status: DomainGenerationStatus = "ready",
  options: { sourceHash?: string; worksheetSourceHash?: string } = {},
): AdaptedWorksheet {
  const worksheet = structuredClone(FOOD_CHAIN_WORKSHEET);
  worksheet.sourceHash =
    options.worksheetSourceHash ?? FOOD_CHAIN_WORKSHEET.sourceHash;
  return {
    id: `${worksheet.id}-for-${studentId}`,
    studentId,
    sourceHash: options.sourceHash ?? FOOD_CHAIN_WORKSHEET.sourceHash,
    worksheet,
    changes: [],
    issues: [],
    sourceGrade: 4,
    targetGrade: 4,
    retryCount: 0,
    status,
    approval: { status: "pending", decidedAt: null, decidedBy: null },
    provenance: {
      provider: "mock",
      model: null,
      requestId: null,
      generatedAt: "2026-07-17T12:00:00.000Z",
      latencyMs: null,
    },
    layout: structuredClone(DEFAULT_WORKSHEET_LAYOUT),
  };
}

function persisted(
  overrides: Partial<PersistedSamePageState> = {},
): PersistedSamePageState {
  return {
    version: STORAGE_VERSION,
    students: structuredClone(DEMO_STUDENTS),
    worksheet: structuredClone(FOOD_CHAIN_WORKSHEET),
    adaptations: {},
    approvals: {},
    workflowToken: null,
    ...overrides,
  };
}

function activeState(overrides: Partial<SamePageState> = {}): SamePageState {
  return {
    ...initialSamePageState,
    hydrated: true,
    students: structuredClone(DEMO_STUDENTS),
    worksheet: structuredClone(FOOD_CHAIN_WORKSHEET),
    ...overrides,
  };
}

describe("persisted SamePage state", () => {
  beforeEach(() => {
    const values = new Map<string, string>();
    const localStorage: Storage = {
      get length() {
        return values.size;
      },
      clear: () => values.clear(),
      getItem: (key) => values.get(key) ?? null,
      key: (index) => [...values.keys()][index] ?? null,
      removeItem: (key) => values.delete(key),
      setItem: (key, value) => values.set(key, value),
    };
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      value: localStorage,
    });
  });

  it("returns null for corrupt localStorage payloads", () => {
    window.localStorage.setItem(STORAGE_KEY, "{not-json");
    expect(parsePersistedState(window.localStorage.getItem(STORAGE_KEY))).toBeNull();

    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ version: STORAGE_VERSION, students: "not-an-array" }),
    );
    expect(parsePersistedState(window.localStorage.getItem(STORAGE_KEY))).toBeNull();
  });

  it("discards stale, nested-stale, and mis-keyed localStorage adaptations", () => {
    const payload = persisted({
      adaptations: {
        "student-alex": adaptation("student-alex", "ready"),
        "student-maya": adaptation("student-maya", "ready", {
          sourceHash: OLD_SOURCE_HASH,
        }),
        "student-jordan": adaptation("student-jordan", "ready", {
          worksheetSourceHash: OLD_SOURCE_HASH,
        }),
        "wrong-action-key": adaptation("student-priya", "ready"),
        "student-zoe": adaptation("student-zoe", "failed"),
        "student-mateo": adaptation("student-mateo", "needs_review"),
      },
      approvals: {
        "student-alex": true,
        "student-maya": true,
        "student-jordan": true,
        "wrong-action-key": true,
        "student-zoe": true,
        "student-mateo": false,
        "orphan-approval": true,
      },
    });
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));

    const restored = parsePersistedState(
      window.localStorage.getItem(STORAGE_KEY),
    );

    expect(Object.keys(restored?.adaptations ?? {}).sort()).toEqual([
      "student-alex",
      "student-mateo",
      "student-zoe",
    ]);
    expect(restored?.approvals).toEqual({
      "student-alex": true,
      "student-mateo": false,
    });
  });

  it("sanitizes a direct HYDRATE action even when parsing was bypassed", () => {
    const payload = persisted({
      adaptations: {
        "student-alex": adaptation("student-alex", "ready"),
        "student-maya": adaptation("student-maya", "ready", {
          sourceHash: OLD_SOURCE_HASH,
          worksheetSourceHash: OLD_SOURCE_HASH,
        }),
      },
      approvals: { "student-alex": true, "student-maya": true },
    });

    const hydrated = samePageReducer(initialSamePageState, {
      type: "HYDRATE",
      payload,
    });

    expect(hydrated.hydrated).toBe(true);
    expect(Object.keys(hydrated.adaptations)).toEqual(["student-alex"]);
    expect(hydrated.approvals).toEqual({ "student-alex": true });
  });

  it("writes only worksheet-matching, reviewable approvals to persistence", () => {
    const state = activeState({
      adaptations: {
        "student-alex": adaptation("student-alex", "ready"),
        "student-maya": adaptation("student-maya", "generating"),
        "student-jordan": adaptation("student-jordan", "failed"),
        "student-priya": adaptation("student-priya", "ready", {
          sourceHash: OLD_SOURCE_HASH,
        }),
      },
      approvals: {
        "student-alex": true,
        "student-maya": true,
        "student-jordan": true,
        "student-priya": true,
      },
    });

    const snapshot = toPersistedState(state);

    expect(Object.keys(snapshot.adaptations).sort()).toEqual([
      "student-alex",
      "student-jordan",
      "student-maya",
    ]);
    expect(snapshot.approvals).toEqual({ "student-alex": true });
  });
});

describe("adaptation reducer invariants", () => {
  it("rejects a mismatched action key", () => {
    const state = activeState();
    const next = samePageReducer(state, {
      type: "UPSERT_ADAPTATION",
      studentId: "student-maya",
      adaptation: adaptation("student-alex"),
    });

    expect(next).toBe(state);
    expect(next.adaptations).toEqual({});
  });

  it.each([
    ["outer sourceHash", { sourceHash: OLD_SOURCE_HASH }],
    ["nested worksheet sourceHash", { worksheetSourceHash: OLD_SOURCE_HASH }],
  ])("rejects a mismatched %s", (_label, hashOptions) => {
    const state = activeState();
    const next = samePageReducer(state, {
      type: "UPSERT_ADAPTATION",
      studentId: "student-alex",
      adaptation: adaptation("student-alex", "ready", hashOptions),
    });

    expect(next).toBe(state);
    expect(next.adaptations).toEqual({});
  });

  it("accepts a fully matching adaptation and initializes review state", () => {
    const state = activeState();
    const result = adaptation("student-alex", "ready");
    const next = samePageReducer(state, {
      type: "UPSERT_ADAPTATION",
      studentId: "student-alex",
      adaptation: result,
    });

    expect(next.adaptations["student-alex"]).toEqual(result);
    expect(next.approvals).toEqual({ "student-alex": false });
    expect(next.generation["student-alex"].phase).toBe("ready");
  });

  it("never creates or retains approval state for failed adaptations", () => {
    const failed = adaptation("student-alex", "failed");
    const inserted = samePageReducer(activeState(), {
      type: "UPSERT_ADAPTATION",
      studentId: "student-alex",
      adaptation: failed,
    });
    expect(inserted.approvals).toEqual({});
    expect(inserted.generation["student-alex"].phase).toBe("error");

    const withCorruptApproval = {
      ...inserted,
      approvals: { "student-alex": true },
    };
    const reviewed = samePageReducer(withCorruptApproval, {
      type: "SET_APPROVAL",
      studentId: "student-alex",
      approved: true,
    });
    expect(reviewed.approvals).toEqual({});
  });

  it("does not approve a needs-review result with validation errors", () => {
    const needsReview = adaptation("student-alex", "needs_review");
    needsReview.issues = [{
      code: "validator_failed",
      severity: "error",
      message: "A required validator failed.",
      accommodationId: null,
      blockId: null,
    }];
    const inserted = samePageReducer(activeState(), {
      type: "UPSERT_ADAPTATION",
      studentId: "student-alex",
      adaptation: needsReview,
    });
    const reviewed = samePageReducer(inserted, {
      type: "SET_APPROVAL",
      studentId: "student-alex",
      approved: true,
    });

    expect(reviewed.approvals).toEqual({});
  });

  it("APPROVE_ALL approves only matching ready or needs-review results", () => {
    const state = activeState({
      adaptations: {
        "student-alex": adaptation("student-alex", "ready"),
        "student-maya": adaptation("student-maya", "needs_review"),
        "student-jordan": adaptation("student-jordan", "failed"),
        "student-priya": adaptation("student-priya", "ready", {
          worksheetSourceHash: OLD_SOURCE_HASH,
        }),
      },
      approvals: {
        "student-jordan": true,
        "student-priya": true,
      },
    });

    const next = samePageReducer(state, {
      type: "APPROVE_ALL",
      studentIds: [
        "student-alex",
        "student-maya",
        "student-jordan",
        "student-priya",
      ],
    });

    expect(next.approvals).toEqual({
      "student-alex": true,
      "student-maya": true,
    });
    expect(Object.keys(next.adaptations).sort()).toEqual([
      "student-alex",
      "student-jordan",
      "student-maya",
    ]);
  });
});
