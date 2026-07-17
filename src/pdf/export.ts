"use client";

import { pdf } from "@react-pdf/renderer";

import type { AdaptedWorksheet } from "@/domain/types";
import { createWorksheetPdfElement } from "@/pdf/document";
import {
  assertPrintableModelIsPrivate,
  buildPrintablePacket,
  buildPrintableWorksheet,
} from "@/pdf/print-model";

function filenamePart(value: string, fallback: string): string {
  const normalized = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

  return normalized || fallback;
}

export function individualWorksheetFilename(
  studentName: string,
  title: string,
): string {
  return `${filenamePart(title, "worksheet")}-${filenamePart(
    studentName,
    "student",
  )}.pdf`;
}

export function mergedPacketFilename(title: string): string {
  return `${filenamePart(title, "worksheet")}-class-packet.pdf`;
}

function triggerBrowserDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

async function renderAndDownload(
  items: ReturnType<typeof buildPrintablePacket>,
  filename: string,
) {
  assertPrintableModelIsPrivate(items);
  const element = createWorksheetPdfElement(
    items,
  ) as Parameters<typeof pdf>[0];
  const blob = await pdf(element).toBlob();
  triggerBrowserDownload(blob, filename);
}

export async function downloadIndividualWorksheet(
  studentName: string,
  result: AdaptedWorksheet,
): Promise<void> {
  const printable = buildPrintableWorksheet(studentName, result);
  await renderAndDownload(
    [printable],
    individualWorksheetFilename(studentName, printable.title),
  );
}

export async function downloadMergedPacket(
  items: Array<{ studentName: string; result: AdaptedWorksheet }>,
): Promise<void> {
  if (items.length === 0) {
    throw new Error("Choose at least one approved worksheet to download.");
  }

  const printable = buildPrintablePacket(items);
  await renderAndDownload(printable, mergedPacketFilename(printable[0].title));
}
