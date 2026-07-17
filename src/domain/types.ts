export const ACCOMMODATION_IDS = [
  "simplified_language",
  "chunked_directions",
  "reduced_items",
  "sentence_starters",
  "key_vocab_support",
  "enlarged_format",
] as const;

export type AccommodationId = (typeof ACCOMMODATION_IDS)[number];

export const ACCOMMODATION_LABELS: Record<AccommodationId, string> = {
  simplified_language: "Simplified language",
  chunked_directions: "Chunked directions",
  reduced_items: "Reduced items",
  sentence_starters: "Sentence starters",
  key_vocab_support: "Key vocabulary support",
  enlarged_format: "Enlarged format",
};

export type StarterStyle = "brief" | "guided";

export type Accommodation =
  | {
      id: "simplified_language";
      enabled: boolean;
      params: { targetGrade: number | null };
    }
  | {
      id: "chunked_directions";
      enabled: boolean;
      params: { maxWordsPerStep: number | null };
    }
  | {
      id: "reduced_items";
      enabled: boolean;
      params: { targetItemCount: number | null };
    }
  | {
      id: "sentence_starters";
      enabled: boolean;
      params: { style: StarterStyle | null };
    }
  | {
      id: "key_vocab_support";
      enabled: boolean;
      params: { maxTerms: number | null };
    }
  | {
      id: "enlarged_format";
      enabled: boolean;
      params: { fontSizePt: number | null; lineHeight: number | null };
    };

export interface StudentProfile {
  id: string;
  displayName: string;
  gradeLevel: number;
  accommodations: Accommodation[];
  notes: string | null;
}

/**
 * The only student profile shape that may be sent to a model provider. Names
 * and free-form teacher notes are intentionally absent.
 */
export type ProviderStudentProfile = Omit<
  StudentProfile,
  "displayName" | "notes"
>;

interface BlockBase {
  id: string;
  skillTags: string[];
}

export interface HeadingBlock extends BlockBase {
  type: "heading";
  level: 1 | 2 | 3;
  text: string;
}

export interface PassageBlock extends BlockBase {
  type: "passage";
  title: string | null;
  text: string;
}

export interface DirectionsBlock extends BlockBase {
  type: "directions";
  text: string;
  steps: string[];
}

export type QuestionResponseType = "short_text" | "multiple_choice";

export interface QuestionBlock extends BlockBase {
  type: "question";
  number: number;
  prompt: string;
  responseType: QuestionResponseType;
  choices: string[] | null;
  starter: string | null;
}

export interface WordBankBlock extends BlockBase {
  type: "word_bank";
  title: string;
  words: string[];
  questionIds: string[];
}

export type WorksheetBlock =
  | HeadingBlock
  | PassageBlock
  | DirectionsBlock
  | QuestionBlock
  | WordBankBlock;

export interface Worksheet {
  id: string;
  title: string;
  gradeLevel: number;
  subject: string;
  revision: number;
  sourceHash: string;
  blocks: WorksheetBlock[];
}

export type PatchOperation =
  | {
      op: "replace_text";
      accommodationId: "simplified_language";
      blockId: string;
      text: string;
      rationale: string | null;
    }
  | {
      op: "set_steps";
      accommodationId: "chunked_directions";
      blockId: string;
      steps: string[];
      rationale: string | null;
    }
  | {
      op: "remove_question";
      accommodationId: "reduced_items";
      blockId: string;
      rationale: string | null;
    }
  | {
      op: "set_starter";
      accommodationId: "sentence_starters";
      blockId: string;
      starter: string;
      rationale: string | null;
    }
  | {
      op: "insert_word_bank";
      accommodationId: "key_vocab_support";
      afterBlockId: string | null;
      title: string;
      words: string[];
      questionIds: string[];
      rationale: string | null;
    };

export interface PatchPlan {
  studentId: string;
  operations: PatchOperation[];
  summary: string | null;
}

export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };

export type ChangeKind =
  | PatchOperation["op"]
  | "renumber"
  | "restyle";

export interface ChangeRecord {
  id: string;
  kind: ChangeKind;
  accommodationId: AccommodationId;
  blockId: string | null;
  before: JsonValue;
  after: JsonValue;
  rationale: string | null;
}

export type ValidationSeverity = "error" | "warning";

export interface ValidationIssue {
  code: string;
  severity: ValidationSeverity;
  message: string;
  accommodationId: AccommodationId | null;
  blockId: string | null;
}

export type GenerationStatus =
  | "pending"
  | "queued"
  | "generating"
  | "retrying"
  | "validating"
  | "ready"
  | "needs_review"
  | "failed";

export type ApprovalStatus = "pending" | "approved" | "rejected";

export interface ApprovalState {
  status: ApprovalStatus;
  decidedAt: string | null;
  decidedBy: string | null;
}

export type ProviderName =
  | "openai"
  | "groq"
  | "codex"
  | "deterministic"
  | "recorded_fixture"
  | "mock";

export interface ProviderProvenance {
  provider: ProviderName;
  model: string | null;
  requestId: string | null;
  generatedAt: string;
  latencyMs: number | null;
}

export interface WorksheetLayout {
  fontSizePt: number;
  lineHeight: number;
  pageMarginIn: number;
  answerSpaceLines: number;
}

export interface AdaptedWorksheet {
  id: string;
  studentId: string;
  sourceHash: string;
  worksheet: Worksheet;
  changes: ChangeRecord[];
  issues: ValidationIssue[];
  sourceGrade: number;
  targetGrade: number;
  retryCount: number;
  status: GenerationStatus;
  approval: ApprovalState;
  provenance: ProviderProvenance;
  layout: WorksheetLayout;
}

export const DEFAULT_WORKSHEET_LAYOUT: WorksheetLayout = {
  fontSizePt: 11,
  lineHeight: 1.35,
  pageMarginIn: 0.65,
  answerSpaceLines: 3,
};
