import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Download } from "@playwright/test";

async function downloadBytes(download: Download) {
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk as Uint8Array));
  return new Uint8Array(Buffer.concat(chunks));
}

async function inspectPdf(download: Download) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const document = await pdfjs.getDocument({ data: await downloadBytes(download) }).promise;
  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    pages.push(content.items.flatMap((item) => "str" in item ? [item.str] : []).join(" "));
  }
  const metadata = await document.getMetadata();
  await document.destroy();
  return { pages, metadata };
}

test("clean-storage teacher journey reaches approved, downloadable PDFs", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/class");
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();

  await expect(page.getByRole("heading", { name: "Build your class" })).toBeVisible();
  const classAccessibility = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(classAccessibility.violations).toEqual([]);

  await page.getByRole("button", { name: "Load demo class" }).click();
  await expect(page.getByText("Alex Morgan", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Continue to worksheet" }).click();

  await page.getByRole("button", { name: "Use sample worksheet" }).click();
  await expect(page.getByRole("heading", { name: "Paper & Ink preview" })).toBeVisible();
  await page.getByRole("button", { name: "Parse worksheet" }).click();
  await expect(page.getByText(/Parsed \d+ editable blocks/)).toBeVisible();
  await page.getByRole("button", { name: "Continue to generate" }).click();

  await page.getByRole("button", { name: "Generate 6 worksheets" }).click();
  const recordedFallback = page.getByRole("button", { name: "Use recorded demo results" });
  await expect(recordedFallback).toBeVisible();
  await recordedFallback.click();
  await expect(page.getByRole("link", { name: "Review & approve" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Review & approve" }).click();

  await expect(page.getByText("Exact text match — 0 content changes", { exact: true })).toBeVisible();
  const alexHashes = page.getByTestId("alex-content-hashes");
  await expect(alexHashes).toContainText("Content SHA-256:");
  const hashEvidence = await alexHashes.textContent();
  const hashMatch = hashEvidence?.match(/([a-f0-9]{12})… = ([a-f0-9]{12})…/);
  expect(hashMatch?.[1]).toBe(hashMatch?.[2]);

  await page.getByRole("tab", { name: /Maya Patel/ }).click();
  await expect(page.getByText("Recorded GPT-5.6 demo fixture").first()).toBeVisible();
  const recordedChanges = page.getByLabel("Recorded changes").getByRole("button");
  await expect(recordedChanges).toHaveCount(5);
  for (let index = 0; index < 3; index += 1) {
    await recordedChanges.nth(index).click();
    await expect(page.getByRole("heading", { name: "Why this changed" })).toBeVisible();
  }
  await page.getByRole("tab", { name: /Alex Morgan/ }).click();

  const reviewAccessibility = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(reviewAccessibility.violations).toEqual([]);

  await page.getByRole("button", { name: "Approve all ready" }).first().click();
  const downloadAll = page.getByRole("button", { name: "Download all 6" }).first();
  await expect(downloadAll).toBeEnabled();

  const individualDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Alex" }).click();
  const alexDownload = await individualDownload;
  expect(alexDownload.suggestedFilename()).toMatch(/food-chains.*alex.*\.pdf$/);
  const alexPdf = await inspectPdf(alexDownload);
  expect(alexPdf.pages).toHaveLength(10);
  expect(alexPdf.pages.join(" ")).toContain("grass → grasshopper → frog → hawk");
  expect((alexPdf.metadata.info as { Creator?: string }).Creator).toBe("SamePage");

  const mergedDownload = page.waitForEvent("download");
  await downloadAll.click();
  const packetDownload = await mergedDownload;
  expect(packetDownload.suggestedFilename()).toMatch(/class-packet\.pdf$/);
  const packetPdf = await inspectPdf(packetDownload);
  const studentNames = ["Alex Morgan", "Maya Patel", "Jordan Lee", "Priya Shah", "Mateo Garcia", "Zoe Williams"];
  const firstPages = studentNames.map((name) => packetPdf.pages.findIndex((text) => text.includes(name)));
  expect(firstPages.every((pageIndex) => pageIndex >= 0)).toBe(true);
  expect(firstPages).toEqual([...firstPages].sort((a, b) => a - b));
  expect(new Set(firstPages).size).toBe(studentNames.length);
  expect(packetPdf.pages.join(" ")).not.toMatch(/simplified language|chunked directions|recorded_fixture|groq|gpt|rationale|modified/i);
});
