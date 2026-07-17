import type {
  AdaptedWorksheet,
  WorksheetBlock,
  WorksheetLayout,
} from "@/domain/types";

export const STANDARD_PRINT_LAYOUT = {
  mode: "standard",
  fontSizePt: 12,
  lineHeight: 1.25,
} as const;

export const ENLARGED_PRINT_LAYOUT = {
  mode: "enlarged",
  fontSizePt: 16,
  lineHeight: 1.5,
} as const;

export type PrintLayoutMode =
  | typeof STANDARD_PRINT_LAYOUT.mode
  | typeof ENLARGED_PRINT_LAYOUT.mode;

export interface PrintLayout {
  mode: PrintLayoutMode;
  fontSizePt: number;
  lineHeight: number;
  pageMarginPt: number;
  answerSpaceLines: number;
}

export type PrintableBlock =
  | {
      kind: "heading";
      level: 1 | 2 | 3;
      text: string;
    }
  | {
      kind: "passage";
      title: string | null;
      text: string;
    }
  | {
      kind: "directions";
      text: string;
      steps: string[];
    }
  | {
      kind: "question";
      number: number;
      prompt: string;
      choices: string[];
      starter: string | null;
      answerSpaceLines: number;
    }
  | {
      kind: "wordBank";
      title: string;
      words: string[];
    };

export interface PrintablePage {
  blocks: PrintableBlock[];
}

/**
 * This is the complete data contract accepted by the PDF renderer. It is
 * deliberately an allow-list rather than a copy of AdaptedWorksheet.
 */
export interface PrintableWorksheet {
  studentName: string;
  title: string;
  layout: PrintLayout;
  pages: PrintablePage[];
}

const MIN_PAGE_MARGIN_IN = 0.4;
const MAX_PAGE_MARGIN_IN = 1.25;
const MIN_ANSWER_LINES = 1;
const MAX_ANSWER_LINES = 8;

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(Math.max(value, minimum), maximum);
}

/**
 * Layout is normalized to the two supported classroom print modes. Adapted
 * worksheets can carry provider-suggested values, but those values do not
 * weaken the fixed readability contract at export time.
 */
export function resolvePrintLayout(layout: WorksheetLayout): PrintLayout {
  const enlarged = layout.fontSizePt >= ENLARGED_PRINT_LAYOUT.fontSizePt;
  const preset = enlarged ? ENLARGED_PRINT_LAYOUT : STANDARD_PRINT_LAYOUT;

  return {
    ...preset,
    pageMarginPt:
      Math.round(
        clamp(layout.pageMarginIn, MIN_PAGE_MARGIN_IN, MAX_PAGE_MARGIN_IN) * 7_200,
      ) / 100,
    answerSpaceLines: Math.round(
      clamp(layout.answerSpaceLines, MIN_ANSWER_LINES, MAX_ANSWER_LINES),
    ),
  };
}

function toPrintableBlock(
  block: WorksheetBlock,
  answerSpaceLines: number,
): PrintableBlock {
  switch (block.type) {
    case "heading":
      return { kind: "heading", level: block.level, text: block.text };
    case "passage":
      return { kind: "passage", title: block.title, text: block.text };
    case "directions":
      return {
        kind: "directions",
        text: block.text,
        steps: [...block.steps],
      };
    case "question":
      return {
        kind: "question",
        number: block.number,
        prompt: block.prompt,
        choices: [...(block.choices ?? [])],
        starter: block.starter,
        answerSpaceLines,
      };
    case "word_bank":
      return {
        kind: "wordBank",
        title: block.title,
        words: [...block.words],
      };
  }
}

/**
 * Enlarged worksheets put at most one question group on a physical page.
 * Introductory material stays with the first question; interstitial headings
 * and word banks stay with the following question. Trailing material stays on
 * the last question page.
 */
export function paginateEnlargedBlocks(
  blocks: PrintableBlock[],
): PrintablePage[] {
  const pages: PrintablePage[] = [];
  let pending: PrintableBlock[] = [];

  for (const block of blocks) {
    if (block.kind === "question") {
      pages.push({ blocks: [...pending, block] });
      pending = [];
    } else {
      pending.push(block);
    }
  }

  if (pages.length === 0) {
    return [{ blocks: pending }];
  }

  if (pending.length > 0) {
    pages[pages.length - 1] = {
      blocks: [...pages[pages.length - 1].blocks, ...pending],
    };
  }

  return pages;
}

export function buildPrintableWorksheet(
  studentName: string,
  result: AdaptedWorksheet,
): PrintableWorksheet {
  const layout = resolvePrintLayout(result.layout);
  const blocks = result.worksheet.blocks.map((block) =>
    toPrintableBlock(block, layout.answerSpaceLines),
  );

  return {
    studentName,
    title: result.worksheet.title,
    layout,
    pages:
      layout.mode === "enlarged"
        ? paginateEnlargedBlocks(blocks)
        : [{ blocks }],
  };
}

/** Preserve caller-provided roster order; never sort by a student identifier. */
export function buildPrintablePacket(
  items: Array<{ studentName: string; result: AdaptedWorksheet }>,
): PrintableWorksheet[] {
  return items.map(({ studentName, result }) =>
    buildPrintableWorksheet(studentName, result),
  );
}

/**
 * Keys that would indicate private workflow metadata crossed the print-data
 * boundary. The guard checks structure, not worksheet prose: a source lesson
 * is allowed to discuss a word such as "status" without being censored.
 */
export const FORBIDDEN_PRINT_METADATA_KEYS = new Set([
  "accommodation",
  "accommodationId",
  "accommodations",
  "approval",
  "audit",
  "change",
  "changes",
  "decidedAt",
  "decidedBy",
  "generatedAt",
  "issues",
  "latencyMs",
  "model",
  "modified",
  "notes",
  "provenance",
  "provider",
  "requestId",
  "retryCount",
  "sourceGrade",
  "sourceHash",
  "status",
  "studentId",
  "targetGrade",
]);

export function findForbiddenPrintMetadataKeys(value: unknown): string[] {
  const found = new Set<string>();

  function visit(current: unknown) {
    if (Array.isArray(current)) {
      current.forEach(visit);
      return;
    }

    if (typeof current !== "object" || current === null) return;

    for (const [key, child] of Object.entries(current)) {
      if (FORBIDDEN_PRINT_METADATA_KEYS.has(key)) found.add(key);
      visit(child);
    }
  }

  visit(value);
  return [...found].sort();
}

export function assertPrintableModelIsPrivate(
  value: unknown,
): asserts value is PrintableWorksheet | PrintableWorksheet[] {
  const forbiddenKeys = findForbiddenPrintMetadataKeys(value);
  if (forbiddenKeys.length > 0) {
    throw new Error(
      `Private metadata reached the PDF renderer: ${forbiddenKeys.join(", ")}`,
    );
  }
}

/** Returns only strings that the renderer can place visibly on the page. */
export function getPrintableText(worksheet: PrintableWorksheet): string {
  const text = [worksheet.studentName, worksheet.title];

  for (const page of worksheet.pages) {
    for (const block of page.blocks) {
      switch (block.kind) {
        case "heading":
          text.push(block.text);
          break;
        case "passage":
          if (block.title) text.push(block.title);
          text.push(block.text);
          break;
        case "directions":
          text.push(block.text, ...block.steps);
          break;
        case "question":
          text.push(
            String(block.number),
            block.prompt,
            ...block.choices,
          );
          if (block.starter) text.push(block.starter);
          break;
        case "wordBank":
          text.push(block.title, ...block.words);
          break;
      }
    }
  }

  return text.join("\n");
}
