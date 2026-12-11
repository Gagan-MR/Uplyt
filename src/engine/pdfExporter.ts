import { jsPDF } from 'jspdf';
import {
  LabelData,
  SheetPreset,
  computeBestBefore,
  formatDisplayDate,
} from './sheetPresets';
import {
  buildSmartQrPayload,
  generateBarcodeDataUrl,
  generateQrDataUrl,
} from './barcodeVector';

export interface CalibrationOffset {
  xMm: number;
  yMm: number;
}

export interface PdfExportOptions {
  /** Batch rows: one label per row, filled sequentially across pages. Omit for the single-label repeat. */
  batch?: LabelData[];
  /** Generate a horizontally-mirrored back page after every front page (Flip on Long Edge). */
  duplex?: boolean;
  /** Bleed around each label in mm (default 0). Crop marks are drawn when > 0 or cropMarks is set. */
  bleedMm?: number;
  cropMarks?: boolean;
}

async function codeImageForItem(item: LabelData, cache: Map<string, string>): Promise<string> {
  const ink = item.monochromeThermal ? '#000000' : item.textColor || '#111215';
  const key = `${item.codeType}|${item.codeValue}|${item.upiPayeeName}|${item.upiAmount}|${item.whatsappMessage}|${ink}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let img = '';
  if (item.codeType === 'code128') {
    img = generateBarcodeDataUrl(item.codeValue, 'CODE128', ink);
  } else if (item.codeType === 'ean13') {
    img = generateBarcodeDataUrl(item.codeValue, 'EAN13', ink);
  } else if (item.codeType.startsWith('qr-')) {
    img = await generateQrDataUrl(buildSmartQrPayload(item), ink);
  }
  cache.set(key, img);
  return img;
}

function drawCropMarks(doc: jsPDF, x: number, y: number, w: number, h: number, bleed: number): void {
  const t = 2;
  const b = Math.max(bleed, 0.5);
  doc.setDrawColor(120, 120, 120);
  doc.setLineWidth(0.15);
  // Four corner ticks, just outside the label rect.
  doc.line(x - b - t, y - b, x - b, y - b);
  doc.line(x - b, y - b - t, x - b, y - b);
  doc.line(x + w + b, y - b, x + w + b + t, y - b);
  doc.line(x + w + b, y - b - t, x + w + b, y - b);
  doc.line(x - b - t, y + h + b, x - b, y + h + b);
  doc.line(x - b, y + h + b, x - b, y + h + b + t);
  doc.line(x + w + b, y + h + b, x + w + b + t, y + h + b);
  doc.line(x + w + b, y + h + b, x + w + b, y + h + b + t);
}

function drawLabel(
  doc: jsPDF,
  preset: SheetPreset,
  item: LabelData,
  x: number,
  y: number,
  codeImg: string,
  showCutGuides: boolean,
  bleedMm: number,
  cropMarks: boolean
): void {
  const w = preset.labelWidthMm;
  const h = preset.labelHeightMm;
  const pad = Math.min(3, w * 0.05);
  const inkHex = item.monochromeThermal ? '#000000' : item.textColor || '#111215';
  const bestBefore = computeBestBefore(item.mfgDate, item.shelfLifeMonths);
  const mfgFormatted = formatDisplayDate(item.mfgDate);
  // --- Pinterest layout style (V1.1) — jsPDF built-in fonts only:
  // 'times' for serif/script, 'courier' for ruled-grid meta, 'helvetica' else.
  const layout = item.layoutStyle || 'standard';
  const titleFont = layout === 'script-rules' || layout === 'qr-script' || layout === 'centred-serif' ? 'times' : 'helvetica';
  const titleStyle = layout === 'script-rules' || layout === 'qr-script' ? 'italic' : 'bold';
  const centreAll = layout === 'centred-serif';
  const ruled = layout === 'ruled-grid' || layout === 'script-rules';
  const showStat = (layout === 'ruled-grid' || layout === 'stamp') && Boolean(item.statValue) && h >= 32;
  const accentHex = item.monochromeThermal ? '#000000' : item.accentColor || '#FF4D00';
  // Colour-block: accent band across the top holding brand + title.
  const bandH = layout === 'colour-block' ? pad + 10 : 0;
  const hairline = () => {
    if (!ruled) return;
    doc.setDrawColor(170, 170, 170);
    doc.setLineWidth(0.15);
  };
  if (bandH > 0) {
    doc.setFillColor(accentHex);
    doc.rect(x, y, w, bandH, 'F');
  }
  // Stamp: perforated dashed edge around the label.
  if (layout === 'stamp') {
    doc.setDrawColor(90, 90, 90);
    doc.setLineWidth(0.3);
    doc.setLineDashPattern([1.5, 1.5], 0);
    doc.rect(x + 0.5, y + 0.5, w - 1, h - 1);
    doc.setLineDashPattern([], 0);
  }

  if (showCutGuides) {
    doc.setDrawColor(210, 210, 210);
    doc.setLineWidth(0.15);
    doc.rect(x, y, w, h);
  }
  if (cropMarks || bleedMm > 0) drawCropMarks(doc, x, y, w, h, bleedMm);

  // 1. Brand Header
  doc.setTextColor(bandH > 0 ? '#FFFFFF' : inkHex);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(w < 60 ? 6.5 : 8);
  if (centreAll) {
    doc.text((item.brandName || '').toUpperCase(), x + w / 2, y + pad + 2.5, { align: 'center', maxWidth: w - pad * 2 - 6 });
  } else {
    doc.text((item.brandName || '').toUpperCase(), x + pad, y + pad + 2.5, {
      maxWidth: w - pad * 2 - 6,
    });
  }
  if (ruled) {
    hairline();
    doc.line(x + pad, y + pad + 4.5, x + w - pad, y + pad + 4.5);
  }
  // FRAGILE handling box (icon-shipping) — top-right, when no dietary mark.
  if (layout === 'icon-shipping' && item.dietaryMark === 'none') {
    doc.setFillColor('#111215');
    doc.rect(x + w - pad - 17, y + pad, 17, 5.5, 'F');
    doc.setTextColor('#FFFFFF');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.text('FRAGILE', x + w - pad - 8.5, y + pad + 3.8, { align: 'center' });
  }

  // 2. FSSAI Veg / Non-Veg Vector Symbol (Top-Right)
  if (item.dietaryMark !== 'none') {
    const boxSize = 3.6;
    const bx = x + w - pad - boxSize;
    const by = y + pad;
    const markColor = item.monochromeThermal
      ? '#000000'
      : item.dietaryMark === 'veg'
        ? '#15803D'
        : '#9A3412';
    doc.setDrawColor(markColor);
    doc.setFillColor(markColor);
    doc.setLineWidth(0.35);
    doc.rect(bx, by, boxSize, boxSize);
    if (item.dietaryMark === 'veg') {
      doc.circle(bx + boxSize / 2, by + boxSize / 2, 1.0, 'F');
    } else {
      doc.triangle(
        bx + boxSize / 2,
        by + 0.7,
        bx + 0.7,
        by + boxSize - 0.7,
        bx + boxSize - 0.7,
        by + boxSize - 0.7,
        'F'
      );
    }
  }

  // 3. Product Title
  doc.setTextColor(bandH > 0 ? '#FFFFFF' : inkHex);
  doc.setFont(titleFont, titleStyle);
  doc.setFontSize(w < 60 ? 8 : 10.5);
  const titleLines = doc.splitTextToSize(item.title || '', w - pad * 2 - (codeImg && item.codeType.startsWith('qr-') ? 16 : 0));
  if (centreAll) {
    doc.text(titleLines.slice(0, 2), x + w / 2, y + pad + 7, { align: 'center' });
  } else {
    doc.text(titleLines.slice(0, 2), x + pad, y + pad + 7);
  }
  if (ruled) {
    hairline();
    doc.line(x + pad, y + pad + 7 + titleLines.slice(0, 2).length * 4 + 0.5, x + w - pad, y + pad + 7 + titleLines.slice(0, 2).length * 4 + 0.5);
  }

  // 4. Subtitle / Net Wt / MRP
  let cursorY = bandH > 0 ? y + bandH + 4 : y + pad + 7 + titleLines.slice(0, 2).length * 4;
  const metaParts: string[] = [];
  if (item.subtitle) metaParts.push(item.subtitle);
  if (item.netWeight) metaParts.push(`Net: ${item.netWeight}`);
  if (item.mrp) metaParts.push(`MRP Rs. ${item.mrp}`);
  if (metaParts.length > 0) {
    doc.setTextColor(inkHex);
    doc.setFont(ruled ? 'courier' : 'helvetica', 'normal');
    doc.setFontSize(w < 60 ? 6 : 7.5);
    if (centreAll) {
      doc.text(metaParts.join(' · '), x + w / 2, cursorY, { align: 'center', maxWidth: w - pad * 2 });
    } else {
      doc.text(metaParts.join(' · '), x + pad, cursorY, {
        maxWidth: w - pad * 2 - (codeImg && item.codeType.startsWith('qr-') ? 16 : 0),
      });
    }
    cursorY += 4;
  }
  // Big display stat (ruled-grid / stamp): e.g. 89% SINGLE ORIGIN CACAO.
  if (showStat) {
    doc.setTextColor(accentHex);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text(item.statValue || '', x + pad, cursorY + 4);
    doc.setTextColor(inkHex);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.text((item.statLabel || '').toUpperCase(), x + pad + doc.getTextWidth(item.statValue || '') + 3, cursorY + 4);
    cursorY += 8;
    if (ruled) {
      hairline();
      doc.line(x + pad, cursorY, x + w - pad, cursorY);
    }
  }

  // 5. Body / Ingredients (only on larger labels)
  if (item.bodyText && h >= 32) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    const bodyLines = doc.splitTextToSize(
      item.bodyText.replace(/\n/g, ' '),
      w - pad * 2 - (codeImg && item.codeType.startsWith('qr-') ? 16 : 0)
    );
    doc.text(bodyLines.slice(0, 3), x + pad, cursorY);
  }

  // 6. Barcode or QR Placement
  if (codeImg) {
    if (item.codeType.startsWith('qr-')) {
      const qrSize = Math.min(14, h * 0.42);
      doc.addImage(codeImg, 'PNG', x + w - pad - qrSize, y + h - pad - qrSize - 2, qrSize, qrSize);
    } else {
      const bcW = Math.min(w - pad * 2, 46);
      const bcH = Math.min(11, h * 0.36);
      doc.addImage(codeImg, 'PNG', x + pad, y + h - pad - bcH - 2.5, bcW, bcH);
    }
  }

  // 7. Compliance & Footer Line
  const footerParts: string[] = [];
  if (mfgFormatted) footerParts.push(`Mfg: ${mfgFormatted}`);
  if (bestBefore) footerParts.push(`Exp: ${bestBefore}`);
  if (item.fssaiNumber) footerParts.push(`FSSAI: ${item.fssaiNumber}`);
  if (item.serialNumber) footerParts.push(`Serial: ${item.serialNumber}`);
  if (footerParts.length === 0 && item.footerNote) footerParts.push(item.footerNote);
  if (footerParts.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.text(footerParts.join(' · '), x + pad, y + h - pad, { maxWidth: w - pad * 2 });
  }
}

function drawBackLabel(
  doc: jsPDF,
  preset: SheetPreset,
  item: LabelData,
  x: number,
  y: number,
  showCutGuides: boolean,
  bleedMm: number,
  cropMarks: boolean
): void {
  const w = preset.labelWidthMm;
  const h = preset.labelHeightMm;
  const pad = Math.min(3, w * 0.05);
  const inkHex = item.monochromeThermal ? '#000000' : item.textColor || '#111215';
  if (showCutGuides) {
    doc.setDrawColor(210, 210, 210);
    doc.setLineWidth(0.15);
    doc.rect(x, y, w, h);
  }
  if (cropMarks || bleedMm > 0) drawCropMarks(doc, x, y, w, h, bleedMm);

  doc.setTextColor(inkHex);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(w < 60 ? 6.5 : 8);
  doc.text((item.brandName || '').toUpperCase(), x + pad, y + pad + 2.5, { maxWidth: w - pad * 2 - 6 });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(w < 60 ? 8 : 10.5);
  const titleLines = doc.splitTextToSize(item.title || '', w - pad * 2);
  doc.text(titleLines.slice(0, 2), x + pad, y + pad + 7);

  let cursorY = y + pad + 7 + titleLines.slice(0, 2).length * 4;
  const backText = (item.backText || '').trim() || item.bodyText || '';
  if (backText && h >= 32) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    const lines = doc.splitTextToSize(backText.replace(/\n/g, ' '), w - pad * 2);
    doc.text(lines.slice(0, 5), x + pad, cursorY);
    cursorY += lines.slice(0, 5).length * 3.5;
  } else if (backText) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.text(doc.splitTextToSize(backText.replace(/\n/g, ' '), w - pad * 2).slice(0, 2), x + pad, cursorY);
  }

  const footerParts: string[] = [];
  if (item.serialNumber) footerParts.push(`Serial: ${item.serialNumber}`);
  if (item.footerNote) footerParts.push(item.footerNote);
  if (footerParts.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.text(footerParts.join(' · '), x + pad, y + h - pad, { maxWidth: w - pad * 2 });
  }
}

export async function exportSheetToPdf(
  preset: SheetPreset,
  data: LabelData,
  skippedSlots: Set<number>,
  calibration: CalibrationOffset,
  showCutGuides = false,
  options: PdfExportOptions = {}
): Promise<void> {
  const orientation = preset.pageWidthMm > preset.pageHeightMm ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: [preset.pageWidthMm, preset.pageHeightMm],
    compress: true,
  });

  const batch = options.batch && options.batch.length > 0 ? options.batch : null;
  const slotsPerPage = preset.rows * preset.cols;
  const totalPages = batch ? Math.max(1, Math.ceil(batch.length / slotsPerPage)) : 1;
  const bleedMm = options.bleedMm ?? (options.duplex ? 2 : 0);
  const cropMarks = options.cropMarks ?? showCutGuides;
  const cache = new Map<string, string>();

  const slotXY = (slot: number, mirrorCol: boolean) => {
    const row = Math.floor(slot / preset.cols);
    const col = mirrorCol ? preset.cols - 1 - (slot % preset.cols) : slot % preset.cols;
    return {
      x: preset.marginLeftMm + col * (preset.labelWidthMm + preset.gapXMm) + calibration.xMm,
      y: preset.marginTopMm + row * (preset.labelHeightMm + preset.gapYMm) + calibration.yMm,
    };
  };

  for (let page = 0; page < totalPages; page++) {
    if (page > 0) doc.addPage();
    const pageItems: LabelData[] = batch
      ? batch.slice(page * slotsPerPage, (page + 1) * slotsPerPage)
      : Array.from({ length: slotsPerPage }, () => data);
    // Front page
    for (let slot = 0; slot < slotsPerPage; slot++) {
      if (page === 0 && skippedSlots.has(slot)) continue;
      const item = pageItems[slot];
      if (!item) continue;
      const { x, y } = slotXY(slot, false);
      const codeImg = await codeImageForItem(item, cache);
      drawLabel(doc, preset, item, x, y, codeImg, showCutGuides, bleedMm, cropMarks);
    }
    // Paired, horizontally-mirrored back page (Flip on Long Edge)
    if (options.duplex) {
      doc.addPage();
      for (let slot = 0; slot < slotsPerPage; slot++) {
        if (page === 0 && skippedSlots.has(slot)) continue;
        const item = pageItems[slot];
        if (!item) continue;
        const { x, y } = slotXY(slot, true);
        drawBackLabel(doc, preset, item, x, y, showCutGuides, bleedMm, cropMarks);
      }
    }
  }

  doc.save(`Uplyt-${preset.code}-${data.templateId}${options.duplex ? '-duplex' : ''}.pdf`);
}

/** Convenience wrapper: paired front + mirrored back pages, 2 mm bleed + crop marks. */
export async function exportDuplexPdf(
  preset: SheetPreset,
  data: LabelData,
  skippedSlots: Set<number>,
  calibration: CalibrationOffset,
  showCutGuides = false,
  batch?: LabelData[]
): Promise<void> {
  await exportSheetToPdf(preset, data, skippedSlots, calibration, showCutGuides, {
    batch,
    duplex: true,
    bleedMm: 2,
    cropMarks: true,
  });
}

export function exportCalibrationTestPdf(): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('UPLYT PRINTER CALIBRATION & 20MM RULER SHEET', 15, 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('1. Print at 100% Scale (Actual Size). Disable "Fit to Page".', 15, 28);
  doc.text('2. Measure the 20 mm verification bar below with a physical ruler.', 15, 33);
  doc.text('3. Measure crosshair distance from top-left paper edge (Expected: 20.0 mm X, 50.0 mm Y).', 15, 38);

  // 20mm Verification Bar
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.5);
  doc.line(15, 48, 35, 48);
  doc.line(15, 46, 15, 50);
  doc.line(35, 46, 35, 50);
  doc.text('20.0 mm exact', 15, 54);

  // Target Crosshair at (20mm, 75mm)
  const cx = 20;
  const cy = 75;
  doc.setDrawColor(255, 77, 0);
  doc.circle(cx, cy, 5);
  doc.line(cx - 8, cy, cx + 8, cy);
  doc.line(cx, cy - 8, cx, cy + 8);
  doc.text('Target Crosshair: X = 20.0 mm | Y = 75.0 mm', 32, 76);

  doc.save('Uplyt-Calibration-Test-A4.pdf');
}
