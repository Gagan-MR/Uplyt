/**
 * cropper — Marketplace Label Cropper engine (100% browser-local).
 * pdf-lib (MIT) embeds cropped source pages as vector Form XObjects
 * (CropBox/MediaBox clipping) — never rasterised, so barcodes stay sharp
 * at printer DPI. pdfjs-dist (Apache-2.0) renders page previews and
 * provides text-position heuristics for auto-detecting the label region.
 */
import { PDFDocument, degrees, rgb, pushGraphicsState, popGraphicsState, clip, endPath, rectangle } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';

export type CropperMarketplace = 'meesho' | 'flipkart' | 'amazon' | 'glowroad' | 'custom';

export interface CropBox {
  top: number; // % cut from top
  bottom: number; // % cut from bottom
  left: number; // % cut from left
  right: number; // % cut from right
}

export const MARKETPLACE_CROPS: Record<
  CropperMarketplace,
  { label: string; note: string; box: CropBox; measured: boolean }
> = {
  meesho: {
    label: 'Meesho',
    note: '1 shipping label on the top 42% of the page, tax invoice below.',
    box: { top: 2, bottom: 56, left: 2.5, right: 2.5 },
    measured: true,
  },
  flipkart: {
    label: 'Flipkart',
    note: 'Shipping label on top, invoice below. Default is an estimate — adjust the crop box if the label looks wrong.',
    box: { top: 2, bottom: 54, left: 2.5, right: 2.5 },
    measured: false,
  },
  amazon: {
    label: 'Amazon',
    note: 'Shipping label on top, packing slip below. Default is an estimate — adjust the crop box if the label looks wrong.',
    box: { top: 2, bottom: 55, left: 2.5, right: 2.5 },
    measured: false,
  },
  glowroad: {
    label: 'GlowRoad',
    note: 'Shipping label on top, invoice below. Default is an estimate — adjust the crop box if the label looks wrong.',
    box: { top: 2, bottom: 55, left: 2.5, right: 2.5 },
    measured: false,
  },
  custom: {
    label: 'Custom',
    note: 'Set the crop box yourself — drag the kept region or type the percentages.',
    box: { top: 2, bottom: 50, left: 2.5, right: 2.5 },
    measured: false,
  },
};

export type CropperOutput =
  | { kind: 'thermal-4x6' }
  | { kind: '4up-a4' }
  | { kind: '2up-a4' }
  | { kind: 'tight' };

export const OUTPUT_OPTIONS: { id: CropperOutput['kind']; name: string; blurb: string }[] = [
  { id: 'thermal-4x6', name: '4×6" Thermal Roll', blurb: '101.6 × 152.4 mm — TVS / TSC / Zebra / Rollo' },
  { id: '4up-a4', name: '4-Up A4 Sheet', blurb: '2 × 2 grid, Oddy ST-4 — saves 75% paper' },
  { id: '2up-a4', name: '2-Up Half-Sheet A4', blurb: '1 × 2 grid, Oddy ST-2' },
  { id: 'tight', name: 'Tight Cropped Size', blurb: 'Exact label bounds, no extra whitespace' },
];

/** Kept label box in mm on an A4 page (210 × 297 mm). */
export function keptBoxMm(box: CropBox): { w: number; h: number } {
  return {
    w: Math.round(210 * (1 - (box.left + box.right) / 100) * 10) / 10,
    h: Math.round(297 * (1 - (box.top + box.bottom) / 100) * 10) / 10,
  };
}

/**
 * Auto-detect the label region on one page: find the text block containing
 * an AWB / tracking / barcode reference and the address block, then take
 * the union of the top-most such lines. Returns the crop box as % of the
 * page height (top kept from 2%, bottom = end of the detected block +
 * margin). Falls back to the marketplace default when nothing is found.
 */
export async function detectLabelBox(
  page: pdfjsLib.PDFPageProxy,
  fallback: CropBox
): Promise<{ box: CropBox; detected: boolean; hint: string }> {
  try {
    const text = await page.getTextContent();
    const items = text.items as { str: string; transform: number[] }[];
    const h = page.getViewport({ scale: 1 }).height;
    // PDF y is bottom-up; convert to top-down fraction.
    const rows = items
      .filter((it) => it.str.trim().length > 0)
      .map((it) => ({ str: it.str, yTop: 1 - it.transform[5] / h }));
    const isLabelLine = (s: string) =>
      /AWB|TRACKING|CONSIGNEE|SHIP\s*TO|DELIVER|ORDER\s*ID|COURIER|BARCODE/i.test(s) ||
      /* A bare 12–13 digit number line is almost always the barcode
         number under the shipping label's bars — without this the kept
         box ended just below the address and cut the barcode off. */
      /^\d{12,13}$/.test(s.trim());
    const labelRows = rows.filter((r) => isLabelLine(r.str));
    const invoiceRows = rows.filter((r) => /TAX\s*INVOICE|GST\s*INVOICE|INVOICE\s*NO/i.test(r.str));
    if (labelRows.length === 0) {
      return { box: fallback, detected: false, hint: 'No AWB / address block found — using the marketplace default.' };
    }
    const lastLabel = Math.max(...labelRows.map((r) => r.yTop));
    const firstInvoice = invoiceRows.length > 0 ? Math.min(...invoiceRows.map((r) => r.yTop)) : 1;
    /* +3% safety inset on the bottom cut so the kept box ends clearly
       ABOVE the invoice header: pdf.js reports the header's BASELINE,
       and the glyph cap-height (~9pt) reaches above it — with only
       +1% the top sliver of "TAX INVOICE" still showed through. */
    const bottomCut = Math.max(4, Math.min(90, Math.round((1 - Math.min(firstInvoice, lastLabel + 0.06)) * 100) + 3));
    return {
      box: { top: 2, bottom: bottomCut, left: fallback.left, right: fallback.right },
      detected: true,
      hint: `Found AWB / address block; invoice starts around ${Math.round(firstInvoice * 100)}% down the page.`,
    };
  } catch {
    return { box: fallback, detected: false, hint: 'Detection failed — using the marketplace default.' };
  }
}

/** Render one page to a PNG data URL for the source-page preview. */
export async function renderPagePreview(
  page: pdfjsLib.PDFPageProxy,
  scale = 1.4
): Promise<string> {
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  /* pdfjs-dist 4.x render params take canvasContext only (the `canvas`
     shorthand arrived in v5); the 2d context above is the same canvas. */
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas.toDataURL('image/png');
}

export interface CropperJob {
  fileName: string;
  pages: number;
  boxes: CropBox[];
  detected: boolean[];
}

/**
 * Build the output PDF. Each kept label is embedded as a vector Form
 * XObject (pdf-lib embedPdf → drawPage with a clipped MediaBox) — the
 * source content (including barcodes) is never rasterised.
 */
export async function buildCroppedPdf(opts: {
  sources: { bytes: Uint8Array; boxes: CropBox[]; pages: 'all' | 'odd' | 'even' }[];
  output: CropperOutput;
  autoRotate: boolean;
  groupByCourier: boolean;
  prependPicklist: boolean;
  skipSlotsPage1: number; // already-used slots on page 1 (4-up / 2-up)
  picklistLines?: string[];
}): Promise<{ bytes: Uint8Array; outputPages: number; labelCount: number }> {
  const out = await PDFDocument.create();
  const A4_W = 595.28;
  const A4_H = 841.89;
  const TH_W = 288; // 4" at 72dpi
  const TH_H = 432; // 6"
  const mm = (v: number) => (v / 25.4) * 72;

  // Flatten labels (in source order).
  const labels: { doc: PDFDocument; pageIndex: number; box: CropBox }[] = [];
  for (const src of opts.sources) {
    const doc = await PDFDocument.load(src.bytes);
    const n = doc.getPageCount();
    for (let i = 0; i < n; i++) {
      if (src.pages === 'odd' && i % 2 === 1) continue;
      if (src.pages === 'even' && i % 2 === 0) continue;
      labels.push({ doc, pageIndex: i, box: src.boxes[i] || src.boxes[0] });
    }
  }

  const drawLabelOn = async (
    page: ReturnType<PDFDocument['addPage']>,
    label: { doc: PDFDocument; pageIndex: number; box: CropBox },
    x: number,
    y: number,
    w: number,
    h: number,
    rotate: boolean
  ) => {
    const [embedded] = await out.embedPdf(label.doc, [label.pageIndex]);
    const srcPage = label.doc.getPage(label.pageIndex);
    const { width: pw, height: ph } = srcPage.getSize();
    const b = label.box;
    // Kept region in source-page points (top-down % → bottom-up points).
    const kx = (b.left / 100) * pw;
    const kw = pw * (1 - (b.left + b.right) / 100);
    const kh = ph * (1 - (b.top + b.bottom) / 100);
    const ky = (b.bottom / 100) * ph;
    // embedPdf keeps the full page. The old code drew the page shifted so
    // the kept region landed in the slot and relied on the PAGE edge to
    // clip the rest — but when the kept region is wider than the slot
    // (a wide Meesho label on a portrait 4×6 page) the scale is
    // width-limited and the tax invoice below the kept region stayed
    // inside the page bounds and printed. Clip to the SLOT rectangle
    // (the kept region's drawn box) so nothing outside it can show.
    // Rotation (auto-rotate on 4-up/2-up): pdf-lib rotates 90° CCW
    // around the draw origin, so the kept region must be placed with
    // the swapped scale and the origin solved from the slot centre —
    // the unrotated formula put the content off-page (blank 4-up).
    const scale = rotate ? Math.min(w / kh, h / kw) : Math.min(w / kw, h / kh);
    const dw = pw * scale;
    const dh = ph * scale;
    const slotX = x + (w - (rotate ? kh : kw) * scale) / 2;
    const slotY = y + (h - (rotate ? kw : kh) * scale) / 2;
    const slotW = (rotate ? kh : kw) * scale;
    const slotH = (rotate ? kw : kh) * scale;
    const drawX = rotate ? slotX + (ky + kh) * scale : slotX - kx * scale;
    const drawY = rotate ? slotY - kx * scale : slotY - ky * scale;
    page.pushOperators(pushGraphicsState(), rectangle(slotX, slotY, slotW, slotH), clip(), endPath());
    page.drawPage(embedded, {
      x: drawX,
      y: drawY,
      width: dw,
      height: dh,
      rotate: rotate ? degrees(90) : undefined,
    });
    page.pushOperators(popGraphicsState());
  };

  const picklist = opts.prependPicklist && opts.picklistLines?.length;
  if (picklist) {
    const p = out.addPage([A4_W, A4_H]);
    p.drawText('SKU Packing Picklist', { x: 40, y: A4_H - 50, size: 16 });
    (opts.picklistLines || []).forEach((line, i) => {
      p.drawText(line, { x: 40, y: A4_H - 80 - i * 16, size: 10, color: rgb(0.1, 0.1, 0.1) });
    });
  }

  let outputPages = picklist ? 1 : 0;
  if (opts.output.kind === 'thermal-4x6') {
    for (const label of labels) {
      const page = out.addPage([TH_W, TH_H]);
      await drawLabelOn(page, label, 0, 0, TH_W, TH_H, false);
      outputPages++;
    }
  } else if (opts.output.kind === 'tight') {
    for (const label of labels) {
      const srcPage = label.doc.getPage(label.pageIndex);
      const { width: pw, height: ph } = srcPage.getSize();
      const b = label.box;
      const kw = pw * (1 - (b.left + b.right) / 100);
      const kh = ph * (1 - (b.top + b.bottom) / 100);
      const page = out.addPage([kw, kh]);
      await drawLabelOn(page, label, 0, 0, kw, kh, false);
      outputPages++;
    }
  } else {
    // 4-up (2×2) or 2-up (1×2) on A4, Oddy ST-4 / ST-2 geometry.
    const cols = opts.output.kind === '4up-a4' ? 2 : 1;
    const rows = 2;
    const perPage = cols * rows;
    const margin = mm(4);
    const gap = mm(2);
    const slotW = (A4_W - margin * 2 - gap * (cols - 1)) / cols;
    const slotH = (A4_H - margin * 2 - gap * (rows - 1)) / rows;
    let page = out.addPage([A4_W, A4_H]);
    outputPages++;
    let slot = opts.skipSlotsPage1;
    for (const label of labels) {
      if (slot >= perPage) {
        page = out.addPage([A4_W, A4_H]);
        outputPages++;
        slot = 0;
      }
      const col = slot % cols;
      const row = Math.floor(slot / cols);
      const x = margin + col * (slotW + gap);
      const y = A4_H - margin - (row + 1) * slotH - row * gap;
      await drawLabelOn(page, label, x, y, slotW, slotH, opts.autoRotate);
      slot++;
    }
  }

  return { bytes: await out.save(), outputPages, labelCount: labels.length };
}

/**
 * Build a small realistic sample PDF (4 orders) for "Try Sample PDF".
 * Label on the top ~42% (AWB + address + barcode-ish bars drawn as vector
 * rects), tax invoice below. Built with pdf-lib, so it is a true PDF.
 */
export async function buildSampleShippingPdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const A4_W = 595.28;
  const A4_H = 841.89;
  const couriers = ['Valmo', 'Delhivery', 'Ekart', 'Valmo'];
  const names = ['Aarav S.', 'Meera K.', 'Rohan P.', 'Ananya R.'];
  for (let i = 0; i < 4; i++) {
    const p = doc.addPage([A4_W, A4_H]);
    p.drawText(`SHIPPING LABEL — ${couriers[i]}`, { x: 24, y: A4_H - 30, size: 13 });
    p.drawText(`AWB ${1000000000 + i * 137}`, { x: 24, y: A4_H - 52, size: 11 });
    p.drawText(`Order #ORD-2601${i + 1}`, { x: 24, y: A4_H - 70, size: 11 });
    p.drawText('SHIP TO:', { x: 24, y: A4_H - 96, size: 10 });
    p.drawText(names[i], { x: 24, y: A4_H - 112, size: 11 });
    p.drawText('12, 3rd Cross, Indiranagar, Bengaluru 560038', { x: 24, y: A4_H - 128, size: 10 });
    p.drawText('SKU: NW-JAR-08OZ × 1 · COD Rs. 0', { x: 24, y: A4_H - 150, size: 10 });
    // Vector barcode bars (never raster).
    let x = 24;
    const bars = [2, 1, 3, 1, 2, 4, 1, 2, 1, 3, 2, 1, 4, 1, 2, 3, 1, 2];
    bars.forEach((w) => {
      p.drawRectangle({ x, y: A4_H - 200, width: w * 2, height: 34, color: rgb(0, 0, 0) });
      x += w * 2 + 3;
    });
    p.drawText('8901234560013', { x: 24, y: A4_H - 212, size: 9 });
    // Invoice below (the part that gets removed).
    p.drawText('TAX INVOICE', { x: 24, y: A4_H - 260, size: 13 });
    p.drawText('Invoice No: INV-2601' + (i + 1), { x: 24, y: A4_H - 282, size: 10 });
    p.drawText('Seller: Generic Goods Co. · GSTIN 29ABCDE1234F1Z5', { x: 24, y: A4_H - 300, size: 10 });
    p.drawText('Item: Mixed Pickle 250g · Rs. 149 · Qty 1 · Total Rs. 149', { x: 24, y: A4_H - 320, size: 10 });
    p.drawText('IGST 5% · Rs. 7.45 · Grand Total Rs. 156.45', { x: 24, y: A4_H - 340, size: 10 });
  }
  return doc.save();
}

/** Group labels by courier (from the picklist lines) — best effort. */
export function groupByCourierLabel(lines: string[]): Map<string, number> {
  const map = new Map<string, number>();
  lines.forEach((l) => {
    const m = l.match(/Valmo|Delhivery|Ekart/i);
    if (m) map.set(m[0], (map.get(m[0]) || 0) + 1);
  });
  return map;
}
