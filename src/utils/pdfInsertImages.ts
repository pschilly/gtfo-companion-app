import { PDFDocument } from 'pdf-lib';

export interface InsertPngPagesOptions {
  pdfBytes: Uint8Array;
  pngPages: Uint8Array[];
  /** 1-based page number of the first airfield chart page. Pages are inserted directly before it. */
  insertBeforePageNum?: number | null;
}

/**
 * Inserts PNG kneeboard pages into an existing PDF document right before any airfield chart pages
 * (or at the end of the document if no chart pages are present).
 */
export async function insertPngPagesIntoPdf(
  options: InsertPngPagesOptions
): Promise<{ bytes: Uint8Array; totalPages: number }> {
  const { pdfBytes, pngPages, insertBeforePageNum = null } = options;
  if (!pngPages || pngPages.length === 0) {
    return { bytes: pdfBytes, totalPages: 0 };
  }

  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  const existingCount = pdfDoc.getPageCount();

  // Match the first existing page dimensions (defaults to A4 portrait: 595.28 x 841.89 pt)
  let pageWidth = 595.28;
  let pageHeight = 841.89;
  if (existingCount > 0) {
    const firstSize = pdfDoc.getPage(0).getSize();
    if (firstSize.width > 0 && firstSize.height > 0) {
      pageWidth = firstSize.width;
      pageHeight = firstSize.height;
    }
  }

  let insertIndex = existingCount;
  if (
    insertBeforePageNum != null &&
    Number.isInteger(insertBeforePageNum) &&
    insertBeforePageNum >= 1 &&
    insertBeforePageNum <= existingCount
  ) {
    insertIndex = insertBeforePageNum - 1;
  }

  for (let i = 0; i < pngPages.length; i++) {
    const embedded = await pdfDoc.embedPng(pngPages[i]);
    const page = pdfDoc.insertPage(insertIndex + i, [pageWidth, pageHeight]);

    // Fit image cleanly inside the PDF page while preserving exact aspect ratio
    const scale = Math.min(pageWidth / embedded.width, pageHeight / embedded.height);
    const drawW = embedded.width * scale;
    const drawH = embedded.height * scale;
    const x = (pageWidth - drawW) / 2;
    const y = (pageHeight - drawH) / 2;

    page.drawImage(embedded, { x, y, width: drawW, height: drawH });
  }

  const merged = await pdfDoc.save();
  return {
    bytes: new Uint8Array(merged),
    totalPages: pdfDoc.getPageCount(),
  };
}
