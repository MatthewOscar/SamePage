const MAX_PDF_BYTES = 10 * 1024 * 1024;
const MAX_PDF_PAGES = 20;
const MAX_EXTRACTED_CHARACTERS = 20_000;

export class PdfExtractionError extends Error {
  constructor(
    public readonly code: "too_large" | "too_many_pages" | "encrypted" | "image_only" | "invalid",
    message: string,
  ) {
    super(message);
    this.name = "PdfExtractionError";
  }
}

export async function extractTextFromPdf(file: File): Promise<string> {
  if (file.size > MAX_PDF_BYTES) {
    throw new PdfExtractionError("too_large", "Choose a PDF smaller than 10 MB.");
  }

  try {
    const pdfjs = await import("pdfjs-dist");
    pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
    const bytes = new Uint8Array(await file.arrayBuffer());
    const document = await pdfjs.getDocument({ data: bytes }).promise;

    if (document.numPages > MAX_PDF_PAGES) {
      throw new PdfExtractionError("too_many_pages", "Choose a PDF with 20 pages or fewer.");
    }

    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items
        .flatMap((item) => ("str" in item && typeof item.str === "string" ? [item.str] : []))
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (text) pages.push(text);
    }

    const result = pages.join("\n\n").slice(0, MAX_EXTRACTED_CHARACTERS).trim();
    if (!result) {
      throw new PdfExtractionError(
        "image_only",
        "This PDF does not contain selectable text. Scanned PDFs and OCR are not supported.",
      );
    }
    return result;
  } catch (error) {
    if (error instanceof PdfExtractionError) throw error;
    const message = error instanceof Error ? error.message : "The PDF could not be read.";
    if (/password|encrypted/i.test(message)) {
      throw new PdfExtractionError("encrypted", "Password-protected PDFs are not supported.");
    }
    throw new PdfExtractionError("invalid", "The PDF could not be read. Try pasting its text instead.");
  }
}
