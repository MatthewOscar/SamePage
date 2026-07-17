"use client";

import { GripVertical, Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";

import type { Worksheet, WorksheetBlock } from "@/domain/types";
import { Button, inputClassName } from "@/components/ui";
import { cn } from "@/lib/utils";

type WorksheetPreviewProps = {
  worksheet: Worksheet;
  editable?: boolean;
  onChange?: (worksheet: Worksheet) => void;
  highlightText?: string | null;
  compact?: boolean;
  className?: string;
  label?: string;
};

export function WorksheetPreview({
  worksheet,
  editable = false,
  onChange,
  highlightText,
  compact = false,
  className,
  label = "Worksheet preview",
}: WorksheetPreviewProps) {
  function updateBlock(index: number, block: WorksheetBlock) {
    if (!onChange) return;
    const blocks = worksheet.blocks.map((item, itemIndex) => (itemIndex === index ? block : item));
    onChange({ ...worksheet, revision: worksheet.revision + 1, blocks });
  }

  function removeBlock(index: number) {
    if (!onChange || worksheet.blocks.length <= 1) return;
    onChange({
      ...worksheet,
      revision: worksheet.revision + 1,
      blocks: worksheet.blocks.filter((_, itemIndex) => itemIndex !== index),
    });
  }

  return (
    <article
      aria-label={label}
      className={cn(
        "document-font relative mx-auto w-full border border-[#d3cabb] bg-[#fffdf8] text-[#242a25] shadow-[0_18px_48px_rgb(40_35_25_/_13%)]",
        compact ? "min-h-[35rem] p-5 text-[0.8rem] leading-[1.55] sm:p-6" : "min-h-[48rem] p-6 text-[0.92rem] leading-[1.65] sm:p-9",
        className,
      )}
      style={{
        backgroundImage:
          "linear-gradient(90deg, rgb(121 94 53 / 2%) 1px, transparent 1px), linear-gradient(rgb(121 94 53 / 1.7%) 1px, transparent 1px)",
        backgroundSize: "22px 22px",
      }}
    >
      <div className={cn("mb-7 border-b-2 border-[#284b3b] pb-4", compact && "mb-5 pb-3")}>
        {editable ? (
          <input
            aria-label="Worksheet title in preview"
            value={worksheet.title}
            onChange={(event) => onChange?.({ ...worksheet, revision: worksheet.revision + 1, title: event.target.value })}
            className="w-full border-0 border-b border-transparent bg-transparent px-1 py-1 font-serif text-2xl font-bold text-[#173b2f] hover:border-[#b8b1a5] focus:border-[#356a56]"
          />
        ) : (
          <h2 className={cn("font-serif font-bold text-[#173b2f]", compact ? "text-xl" : "text-2xl")}>
            <HighlightedText text={worksheet.title} match={highlightText} />
          </h2>
        )}
        <p className="mt-1.5 text-[0.7rem] font-bold uppercase tracking-[0.11em] text-[#667068]">
          Grade {worksheet.gradeLevel} · {worksheet.subject}
        </p>
      </div>

      <div className={cn("space-y-5", compact && "space-y-4")}>
        {worksheet.blocks.map((block, index) => (
          <div
            key={block.id}
            className={cn(
              "relative scroll-mt-28",
              editable && "rounded-lg border border-transparent p-2 transition-colors hover:border-[#d9d3c7] hover:bg-white/65 focus-within:border-[#92aa9e]",
            )}
            data-block-id={block.id}
          >
            {editable ? (
              <div className="mb-2 flex items-center justify-between gap-3 font-sans">
                <span className="flex items-center gap-1 text-[0.62rem] font-extrabold uppercase tracking-[0.11em] text-[#777a74]">
                  <GripVertical className="size-3" aria-hidden="true" />
                  {block.type.replace("_", " ")}
                </span>
                <Button
                  variant="quiet"
                  size="sm"
                  className="size-7 min-h-7 px-0 text-[#8d332b]"
                  aria-label={`Remove ${block.type.replace("_", " ")} block ${index + 1}`}
                  disabled={worksheet.blocks.length <= 1}
                  onClick={() => removeBlock(index)}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            ) : null}

            <WorksheetBlockView
              block={block}
              editable={editable}
              compact={compact}
              highlightText={highlightText}
              onChange={(next) => updateBlock(index, next)}
            />

            {editable ? (
              <label className="mt-2 block font-sans text-[0.63rem] font-bold text-[#727771]">
                Skill tags
                <input
                  aria-label={`Skill tags for block ${index + 1}`}
                  value={block.skillTags.join(", ")}
                  onChange={(event) =>
                    updateBlock(index, {
                      ...block,
                      skillTags: event.target.value
                        .split(",")
                        .map((tag) => tag.trim())
                        .filter(Boolean),
                    })
                  }
                  className="ml-2 min-w-0 rounded border border-transparent bg-transparent px-1 py-0.5 font-sans text-[0.65rem] font-normal hover:border-[#c8c3b7] focus:border-[#356a56]"
                />
              </label>
            ) : null}
          </div>
        ))}
      </div>

      <div className="mt-10 border-t border-dashed border-[#b9b3a8] pt-3 text-center text-[0.65rem] uppercase tracking-[0.12em] text-[#8b877e]">
        Same lesson · teacher reviewed
      </div>
    </article>
  );
}

function WorksheetBlockView({
  block,
  editable,
  compact,
  highlightText,
  onChange,
}: {
  block: WorksheetBlock;
  editable: boolean;
  compact: boolean;
  highlightText?: string | null;
  onChange: (block: WorksheetBlock) => void;
}) {
  const editClass = cn(
    inputClassName,
    "document-font min-h-9 rounded border-[#ccc5b9] bg-[#fffefa]/80 px-2 py-1.5 text-[0.88rem] leading-6",
  );

  switch (block.type) {
    case "heading":
      if (editable) {
        return (
          <div className="grid gap-2 sm:grid-cols-[5.5rem_minmax(0,1fr)]">
            <select
              aria-label={`Heading level for ${block.text}`}
              value={block.level}
              onChange={(event) => onChange({ ...block, level: Number(event.target.value) as 1 | 2 | 3 })}
              className={cn(editClass, "font-sans text-xs")}
            >
              <option value={1}>Level 1</option>
              <option value={2}>Level 2</option>
              <option value={3}>Level 3</option>
            </select>
            <input
              aria-label="Heading text"
              value={block.text}
              onChange={(event) => onChange({ ...block, text: event.target.value })}
              className={cn(editClass, "font-bold text-[#173b2f]")}
            />
          </div>
        );
      }
      return (
        <h3 className={cn("font-serif font-bold text-[#173b2f]", block.level === 1 ? "text-xl" : block.level === 2 ? "text-lg" : "text-base")}>
          <HighlightedText text={block.text} match={highlightText} />
        </h3>
      );

    case "passage":
      if (editable) {
        return (
          <div className="space-y-2">
            <input
              aria-label="Passage title"
              placeholder="Optional passage title"
              value={block.title ?? ""}
              onChange={(event) => onChange({ ...block, title: event.target.value || null })}
              className={cn(editClass, "font-semibold")}
            />
            <textarea
              aria-label="Passage text"
              value={block.text}
              onChange={(event) => onChange({ ...block, text: event.target.value })}
              rows={Math.max(6, Math.ceil(block.text.length / 78))}
              className={cn(editClass, "resize-y")}
            />
          </div>
        );
      }
      return (
        <section>
          {block.title ? <h3 className="mb-2 font-serif text-base font-bold"><HighlightedText text={block.title} match={highlightText} /></h3> : null}
          {block.text.split(/\n{2,}/).map((paragraph, index) => (
            <p key={index} className="mb-3 last:mb-0"><HighlightedText text={paragraph} match={highlightText} /></p>
          ))}
        </section>
      );

    case "directions":
      if (editable) {
        return (
          <div className="space-y-2">
            <textarea
              aria-label="Directions text"
              value={block.text}
              onChange={(event) => onChange({ ...block, text: event.target.value })}
              rows={2}
              className={cn(editClass, "resize-y font-semibold")}
            />
            {block.steps.map((step, index) => (
              <div key={index} className="flex items-center gap-2">
                <span className="w-5 text-right font-sans text-xs font-bold text-[#657169]">{index + 1}.</span>
                <input
                  aria-label={`Direction step ${index + 1}`}
                  value={step}
                  onChange={(event) => onChange({ ...block, steps: block.steps.map((item, itemIndex) => itemIndex === index ? event.target.value : item) })}
                  className={editClass}
                />
                <Button
                  variant="quiet"
                  size="sm"
                  className="size-8 min-h-8 px-0 text-[#8d332b]"
                  aria-label={`Remove direction step ${index + 1}`}
                  onClick={() => onChange({ ...block, steps: block.steps.filter((_, itemIndex) => itemIndex !== index) })}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </Button>
              </div>
            ))}
            <Button variant="quiet" size="sm" onClick={() => onChange({ ...block, steps: [...block.steps, ""] })}>
              <Plus className="size-3.5" aria-hidden="true" />
              Add direction step
            </Button>
          </div>
        );
      }
      return (
        <section className="rounded-md border-l-4 border-[#698875] bg-[#f1f5f0] px-4 py-3">
          {block.steps.length === 0 ? <p className="font-semibold"><HighlightedText text={block.text} match={highlightText} /></p> : null}
          {block.steps.length ? (
            <ul className="space-y-1.5">
              {block.steps.map((step, index) => <li key={index} className="flex items-start gap-2"><span aria-hidden="true" className="mt-1 inline-block size-3.5 shrink-0 border border-[#698875]" /><HighlightedText text={step} match={highlightText} /></li>)}
            </ul>
          ) : null}
        </section>
      );

    case "question":
      if (editable) {
        return (
          <div className="space-y-2">
            <div className="grid gap-2 sm:grid-cols-[5rem_minmax(0,1fr)_10rem]">
              <label className="font-sans text-[0.65rem] font-bold text-[#70756f]">
                Number
                <input
                  aria-label="Question number"
                  type="number"
                  min={1}
                  value={block.number}
                  onChange={(event) => onChange({ ...block, number: Number(event.target.value) })}
                  className={cn(editClass, "mt-1 font-sans text-xs")}
                />
              </label>
              <label className="font-sans text-[0.65rem] font-bold text-[#70756f]">
                Prompt
                <input
                  aria-label={`Question ${block.number} prompt`}
                  value={block.prompt}
                  onChange={(event) => onChange({ ...block, prompt: event.target.value })}
                  className={cn(editClass, "mt-1")}
                />
              </label>
              <label className="font-sans text-[0.65rem] font-bold text-[#70756f]">
                Response
                <select
                  aria-label={`Question ${block.number} response type`}
                  value={block.responseType}
                  onChange={(event) => {
                    const responseType = event.target.value as "short_text" | "multiple_choice";
                    onChange({ ...block, responseType, choices: responseType === "multiple_choice" ? block.choices ?? ["Choice A", "Choice B", "Choice C", "Choice D"] : null });
                  }}
                  className={cn(editClass, "mt-1 font-sans text-xs")}
                >
                  <option value="short_text">Short text</option>
                  <option value="multiple_choice">Multiple choice</option>
                </select>
              </label>
            </div>
            {block.choices?.map((choice, index) => (
              <input
                key={index}
                aria-label={`Question ${block.number} choice ${index + 1}`}
                value={choice}
                onChange={(event) => onChange({ ...block, choices: block.choices?.map((item, itemIndex) => itemIndex === index ? event.target.value : item) ?? null })}
                className={editClass}
              />
            ))}
            <input
              aria-label={`Question ${block.number} sentence starter`}
              placeholder="Optional sentence starter"
              value={block.starter ?? ""}
              onChange={(event) => onChange({ ...block, starter: event.target.value || null })}
              className={cn(editClass, "italic")}
            />
          </div>
        );
      }
      return (
        <section className="break-inside-avoid">
          <p className="font-semibold"><span className="mr-1.5 font-bold text-[#214d3b]">{block.number}.</span><HighlightedText text={block.prompt} match={highlightText} /></p>
          {block.choices ? (
            <ol className="mt-2 grid gap-x-6 gap-y-1 pl-6 sm:grid-cols-2" style={{ listStyleType: "upper-alpha" }}>
              {block.choices.map((choice, index) => <li key={index}><HighlightedText text={choice} match={highlightText} /></li>)}
            </ol>
          ) : null}
          {block.starter ? <p className="mt-2 italic text-[#4e6258]"><HighlightedText text={block.starter} match={highlightText} /> …</p> : null}
          {!compact ? <div aria-hidden="true" className="mt-3 space-y-3"><span className="block border-b border-[#b9b3a8]" /><span className="block border-b border-[#b9b3a8]" /></div> : null}
        </section>
      );

    case "word_bank":
      if (editable) {
        return (
          <div className="space-y-2 rounded-md border border-[#c6b894] bg-[#faf3dd] p-3">
            <input
              aria-label="Word bank title"
              value={block.title}
              onChange={(event) => onChange({ ...block, title: event.target.value })}
              className={cn(editClass, "font-bold")}
            />
            <textarea
              aria-label="Word bank words"
              value={block.words.join(", ")}
              onChange={(event) => onChange({ ...block, words: event.target.value.split(",").map((word) => word.trim()).filter(Boolean) })}
              rows={2}
              className={editClass}
            />
          </div>
        );
      }
      return (
        <section className="rounded-md border border-[#b9aa84] bg-[#fbf4df] px-4 py-3">
          <h3 className="font-bold text-[#57482c]"><HighlightedText text={block.title} match={highlightText} /></h3>
          <p className="mt-1.5"><HighlightedText text={block.words.join(" · ")} match={highlightText} /></p>
        </section>
      );
  }
}

function HighlightedText({ text, match }: { text: string; match?: string | null }): ReactNode {
  if (!match || !text.includes(match)) return text;
  const parts = text.split(match);
  return parts.flatMap((part, index) => [
    part,
    index < parts.length - 1 ? (
      <mark key={`${match}-${index}`} className="rounded-sm bg-[#f4dfae] px-0.5 text-inherit ring-1 ring-[#d7b66e]/50">
        {match}
      </mark>
    ) : null,
  ]);
}
