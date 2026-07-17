import type {
  AdaptedWorksheet,
  JsonValue,
  Worksheet,
  WorksheetBlock,
} from "./types";

function toCanonicalValue(value: unknown, seen: Set<object>): JsonValue {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return value;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new TypeError("Canonical JSON cannot contain non-finite numbers");
    }
    return Object.is(value, -0) ? 0 : value;
  }

  if (typeof value !== "object") {
    throw new TypeError(`Canonical JSON cannot contain ${typeof value}`);
  }

  if (seen.has(value)) {
    throw new TypeError("Canonical JSON cannot contain circular references");
  }
  seen.add(value);

  try {
    if (Array.isArray(value)) {
      return value.map((item) => toCanonicalValue(item, seen));
    }

    const result: Record<string, JsonValue> = {};
    for (const key of Object.keys(value).sort()) {
      const item = (value as Record<string, unknown>)[key];
      if (item === undefined) {
        throw new TypeError(`Canonical JSON cannot contain undefined at ${key}`);
      }
      result[key] = toCanonicalValue(item, seen);
    }
    return result;
  } finally {
    seen.delete(value);
  }
}

/** Stable JSON serialization with lexicographically sorted object keys. */
export function canonicalSerialize(value: unknown): string {
  return JSON.stringify(toCanonicalValue(value, new Set()));
}

export const stableSerialize = canonicalSerialize;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

/** Async SHA-256 backed by Web Crypto, available in browsers and Node 22+. */
export async function sha256(value: string | Uint8Array): Promise<string> {
  const cryptoApi = globalThis.crypto;
  if (!cryptoApi?.subtle) {
    throw new Error("SHA-256 requires the Web Crypto API");
  }

  const bytes =
    typeof value === "string" ? new TextEncoder().encode(value) : value.slice();
  const input = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  const digest = await cryptoApi.subtle.digest("SHA-256", input);
  return bytesToHex(new Uint8Array(digest));
}

export function normalizeSourceText(sourceText: string): string {
  return sourceText
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
}

/**
 * Produces the source identity used to reject stale provider responses. The
 * `sourceHash` field itself is excluded when hashing an existing worksheet.
 */
export async function generateSourceHash(
  source: string | Worksheet | Record<string, unknown>,
): Promise<string> {
  if (typeof source === "string") {
    return sha256(normalizeSourceText(source));
  }

  const hashable: Record<string, unknown> = { ...source };
  delete hashable.sourceHash;
  return sha256(canonicalSerialize(hashable));
}

export const hashWorksheet = generateSourceHash;

function studentFacingBlock(block: WorksheetBlock): JsonValue {
  switch (block.type) {
    case "heading":
      return { type: block.type, level: block.level, text: block.text };
    case "passage":
      return { type: block.type, title: block.title, text: block.text };
    case "directions":
      return { type: block.type, text: block.text, steps: [...block.steps] };
    case "question":
      return {
        type: block.type,
        number: block.number,
        prompt: block.prompt,
        responseType: block.responseType,
        choices: block.choices === null ? null : [...block.choices],
        starter: block.starter,
      };
    case "word_bank":
      return {
        type: block.type,
        title: block.title,
        words: [...block.words],
      };
  }
}

export function studentFacingContent(
  value: Worksheet | AdaptedWorksheet,
): JsonValue {
  const worksheet = "worksheet" in value ? value.worksheet : value;
  return {
    title: worksheet.title,
    blocks: worksheet.blocks.map(studentFacingBlock),
  };
}

export async function studentFacingContentHash(
  value: Worksheet | AdaptedWorksheet,
): Promise<string> {
  return sha256(canonicalSerialize(studentFacingContent(value)));
}

export const hashStudentFacingContent = studentFacingContentHash;
