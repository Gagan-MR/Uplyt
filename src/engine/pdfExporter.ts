import { jsPDF } from 'jspdf';
import {
  LabelData,
  SheetPreset,
  careSymbolsText,
  computeBestBefore,
  formatDisplayDate,
} from './sheetPresets';
import {
  buildSmartQrPayload,
  generateBarcodeDataUrlWithSize,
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

interface CodeImage {
  img: string;
  /** Natural pixel size of the image (barcode aspect) — QR is 240×240. */
  width: number;
  height: number;
}

async function codeImageForItem(item: LabelData, cache: Map<string, CodeImage>): Promise<CodeImage> {
  const ink = item.monochromeThermal ? '#000000' : item.textColor || '#111215';
  const key = `${item.codeType}|${item.codeValue}|${item.upiPayeeName}|${item.upiAmount}|${item.whatsappMessage}|${item.wifiSsid || ''}|${item.wifiPassword || ''}|${item.wifiAuth || ''}|${ink}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let out: CodeImage = { img: '', width: 0, height: 0 };
  if (item.codeType === 'code128' || item.codeType === 'ean13' || item.codeType === 'upc-a') {
    const sized = generateBarcodeDataUrlWithSize(
      item.codeValue,
      item.codeType === 'ean13' ? 'EAN13' : item.codeType === 'upc-a' ? 'UPCA' : 'CODE128',
      ink
    );
    out = { img: sized.url, width: sized.width, height: sized.height };
  } else if (item.codeType.startsWith('qr-')) {
    out = { img: await generateQrDataUrl(buildSmartQrPayload(item), ink), width: 240, height: 240 };
  }
  cache.set(key, out);
  return out;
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

/** Line height in mm for a jsPDF point size (jsPDF advances wrapped lines
 * by ~1.15x the font size). */
const lh = (pt: number): number => pt * 1.15 * 0.3528;

interface PdfBlock {
  h: number;
  draw: (yTop: number) => void;
}

/**
 * drawLabel — BLOCK LAYOUT (fixed Dec 2026: the old version advanced
 * cursorY by a fixed 4mm after every wrapping doc.text call, so a meta
 * that wrapped to 2 lines collided with the body, and top-anchored text
 * + bottom-anchored barcode left a huge empty middle).
 *
 * Every text block is measured FIRST with splitTextToSize; the blocks
 * are then distributed top-to-bottom with even gaps, so nothing can
 * overlap and no band is left empty. If the stack does not fit, the
 * fit loop sheds body lines, then meta lines, then the CTA/chip, then
 * squashes the barcode height — never by overlapping text.
 */
function drawLabel(
  doc: jsPDF,
  preset: SheetPreset,
  item: LabelData,
  x: number,
  y: number,
  code: CodeImage,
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
  const isQr = item.codeType.startsWith('qr-');
  const isBarcode = item.codeType === 'code128' || item.codeType === 'ean13' || item.codeType === 'upc-a';
  const aspect = w / h;
  // Colour-block: accent band across the top holding brand + title.
  const bandH = layout === 'colour-block' ? pad + 10 : 0;
  const foodLabel =
    item.dietaryMark !== 'none' &&
    (layout === 'ruled-grid' || layout === 'standard' || layout === 'script-rules');
  const availW = w - pad * 2;
  const top = y + bandH + pad;
  const bottom = y + h - pad;
  const availH = bottom - top;

  if (bandH > 0) {
    doc.setFillColor(accentHex);
    doc.rect(x, y, w, bandH, 'F');
  }
  // Stamp: perforated dashed edge in the label's accent.
  if (layout === 'stamp') {
    doc.setDrawColor(accentHex);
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

  // FRAGILE handling strip (icon-shipping) — red, top, full width.
  if (layout === 'icon-shipping') {
    const stripText = (item.stripLabel || 'FRAGILE · THIS SIDE UP').toUpperCase();
    doc.setFillColor('#B91C1C');
    doc.rect(x + pad, y + pad, w - pad * 2, 5.5, 'F');
    doc.setTextColor('#FFFFFF');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.text(stripText, x + w / 2, y + pad + 3.8, { align: 'center', maxWidth: w - pad * 2 - 2 });
  }
  // FSSAI Veg / Non-Veg mark (top-right, prominent on food labels).
  if (item.dietaryMark !== 'none') {
    const boxSize = foodLabel ? 4.4 : 3.6;
    const bx = x + w - pad - boxSize;
    const by = y + pad + (layout === 'icon-shipping' ? 6.5 : 0);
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
      doc.circle(bx + boxSize / 2, by + boxSize / 2, boxSize * 0.28, 'F');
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

  // --- Measure blocks -------------------------------------------------------
  // splitTextToSize measures with the CURRENTLY SET font — the old code
  // never set it first, so label 1 measured with jsPDF's default font
  // (brand wrapped to 2 lines, meta/footer lost their tail: "MRP Rs.
  // 299" and "FSSAI/Serial" were sliced off) while later labels measured
  // with the previous label's leftover footer font. Set font+size before
  // EVERY measurement so measure and draw always agree.
  const measure = (text: string, size: number, font: string, style: string, maxW: number): string[] => {
    doc.setFont(font, style);
    doc.setFontSize(size);
    return doc.splitTextToSize(text, maxW);
  };

  // Wide + QR: text in a left column, QR beside it (like the screen
  // layout). Everything else stacks full-width.
  const qrSize = isQr ? Math.min(aspect >= 1.8 ? 20 : 16, h * 0.45) : 0;
  const qrWide = isQr && aspect >= 1.8;
  const textW = qrWide ? availW - qrSize - 3 : availW;
  const brandSize = w < 60 ? 6.5 : 8;
  const brandLines = measure(
    (item.brandName || '').toUpperCase(),
    brandSize,
    'helvetica',
    'bold',
    textW - (item.dietaryMark !== 'none' ? 6 : 0)
  ).slice(0, 2);
  const titleSize = w < 60 ? 8 : 10.5;
  const titleLines = measure(item.title || '', titleSize, titleFont, titleStyle, textW).slice(0, 2);
  // Colour-block: brand + title live INSIDE the accent band (white text),
  // so they are not part of the distributed stack below it. The band
  // holds brand (1 line) + title (1–2 lines, clamped to fit the band).
  const bandTitleLines =
    bandH > 0
      ? measure(item.title || '', titleSize, titleFont, titleStyle, w - pad * 2).slice(
          0,
          lh(brandSize) + 2 * lh(titleSize) > 10 ? 1 : 2
        )
      : [];
  const bandBrandLines = bandH > 0 ? brandLines.slice(0, 1) : [];
  const metaParts: string[] = [];
  if (item.subtitle) metaParts.push(item.subtitle);
  // Never print the weight twice ("250g · … · Net: 250g").
  if (item.netWeight && !(item.subtitle || '').includes(item.netWeight)) metaParts.push(`Net: ${item.netWeight}`);
  if (item.mrp) metaParts.push(`MRP Rs. ${item.mrp}`);
  const metaSize = w < 60 ? 6 : 7.5;
  let metaLines =
    metaParts.length > 0
      ? measure(metaParts.join(' · '), metaSize, ruled ? 'courier' : 'helvetica', 'normal', textW).slice(0, 2)
      : [];
  let bodyLines =
    item.bodyText && h >= 32
      ? measure(item.bodyText.replace(/\n/g, ' '), 6.5, 'helvetica', 'normal', textW).slice(0, 3)
      : [];
  // Care symbols row (apparel text picker) — measured like any other block.
  const careText = careSymbolsText(item.careSymbols);
  let careLines = careText ? measure(careText, 6, 'helvetica', 'normal', textW).slice(0, 2) : [];
  // Stat block size is a fit-loop variable: short labels shed it last.
  let statSize = 15;
  let statHidden = false;
  // Expiry stamp chip (food labels): Best-Before as a dashed green chip
  // instead of "Exp:" inside the footer line.
  const chipText = foodLabel && bestBefore ? `BEST BEFORE ${bestBefore}` : '';
  let showChip = Boolean(chipText);
  const footerParts: string[] = [];
  if (mfgFormatted) footerParts.push(`Mfg: ${mfgFormatted}`);
  if (!showChip && bestBefore) footerParts.push(`Exp: ${bestBefore}`);
  if (item.fssaiNumber) footerParts.push(`FSSAI: ${item.fssaiNumber}`);
  if (item.serialNumber) footerParts.push(`Serial: ${item.serialNumber}`);
  if (footerParts.length === 0 && item.footerNote) footerParts.push(item.footerNote);
  const footerSize = 5.8;
  let footerLines = measure(footerParts.join(' · '), footerSize, 'helvetica', 'bold', availW).slice(0, 2);
  // Reorder / pay CTA line (qr-script + centred-serif care cards).
  let ctaText =
    (layout === 'qr-script' || layout === 'centred-serif') && item.footerNote && footerParts.length > 0
      ? item.footerNote
      : '';
  // Barcode geometry at its NATURAL aspect (the old code squashed the
  // image to a fixed 46×11mm, shrinking the number text).
  let bcW = 0;
  let bcH = 0;
  if (isBarcode && code.img && code.width > 0) {
    bcW = layout === 'barcode-bottom' ? availW : Math.min(availW, 46);
    bcH = bcW * (code.height / code.width);
  }

  const textX = (alignCenter: boolean, lineWidth: number): number =>
    alignCenter ? x + w / 2 : x + pad;
  const drawLines = (
    lines: string[],
    size: number,
    font: string,
    style: string,
    color: string,
    yTop: number,
    alignCenter: boolean,
    maxW?: number
  ): void => {
    if (lines.length === 0) return;
    doc.setTextColor(color);
    doc.setFont(font, style);
    doc.setFontSize(size);
    // First baseline sits ~one cap-height below the block top.
    doc.text(lines, textX(alignCenter, 0), yTop + size * 0.3528, {
      align: alignCenter ? 'center' : 'left',
      ...(maxW ? { maxWidth: maxW } : {}),
    });
  };
  const hairlineAt = (yy: number): void => {
    if (!ruled) return;
    doc.setDrawColor(170, 170, 170);
    doc.setLineWidth(0.15);
    doc.line(x + pad, yy, x + w - pad, yy);
  };

  // Build the block list (rebuilt by the fit loop as lines are shed).
  // Colour-block: brand/title are drawn inside the band (see below),
  // so they are skipped here.
  const buildBlocks = (): PdfBlock[] => {
    const blocks: PdfBlock[] = [];
    if (bandH === 0) {
      blocks.push({
        h: brandLines.length * lh(brandSize),
        draw: (yTop) => {
          drawLines(brandLines, brandSize, 'helvetica', 'bold', accentHex, yTop, centreAll);
          if (ruled) hairlineAt(yTop + brandLines.length * lh(brandSize) + 0.8);
        },
      });
      blocks.push({
        h: titleLines.length * lh(titleSize),
        draw: (yTop) => drawLines(titleLines, titleSize, titleFont, titleStyle, inkHex, yTop, centreAll),
      });
    }
    if (metaLines.length > 0) {
      blocks.push({
        h: metaLines.length * lh(metaSize),
        draw: (yTop) =>
          drawLines(metaLines, metaSize, ruled ? 'courier' : 'helvetica', 'normal', inkHex, yTop, centreAll),
      });
    }
    if (showStat && !statHidden) {
      blocks.push({
        h: lh(statSize) + 1,
        draw: (yTop) => {
          doc.setTextColor(accentHex);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(statSize);
          const sx = centreAll ? x + w / 2 - doc.getTextWidth(item.statValue || '') / 2 - 6 : x + pad;
          doc.text(item.statValue || '', sx, yTop + statSize * 0.3528);
          doc.setTextColor(inkHex);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6);
          doc.text(
            (item.statLabel || '').toUpperCase(),
            sx + doc.getTextWidth(item.statValue || '') + 3,
            yTop + statSize * 0.3528
          );
        },
      });
    }
    if (bodyLines.length > 0) {
      blocks.push({
        h: bodyLines.length * lh(6.5),
        draw: (yTop) => drawLines(bodyLines, 6.5, 'helvetica', 'normal', inkHex, yTop, centreAll),
      });
    }
    if (careLines.length > 0) {
      blocks.push({
        h: careLines.length * lh(6),
        draw: (yTop) => drawLines(careLines, 6, 'helvetica', 'normal', inkHex, yTop, centreAll),
      });
    }
    if (ctaText) {
      blocks.push({
        h: lh(6.5) + 1,
        draw: (yTop) => drawLines([ctaText.toUpperCase()], 6.5, 'helvetica', 'bold', accentHex, yTop, true),
      });
    }
    if (showChip) {
      blocks.push({
        h: 4.5,
        draw: (yTop) => {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6);
          const tw = doc.getTextWidth(chipText);
          const cx = centreAll ? x + w / 2 - tw / 2 - 2 : x + pad;
          doc.setDrawColor('#15803D');
          doc.setLineWidth(0.3);
          doc.setLineDashPattern([1, 1], 0);
          doc.rect(cx - 1, yTop + 0.5, tw + 2, 3.5);
          doc.setLineDashPattern([], 0);
          doc.setTextColor('#15803D');
          doc.text(chipText, cx, yTop + 3.1);
        },
      });
    }
    if (code.img && isBarcode) {
      blocks.push({
        h: bcH,
        draw: (yTop) => {
          const bx = layout === 'barcode-bottom' ? x + pad : x + (w - bcW) / 2;
          doc.addImage(code.img, 'PNG', bx, yTop, bcW, bcH);
        },
      });
    }
    if (code.img && isQr && !qrWide) {
      blocks.push({
        h: qrSize,
        draw: (yTop) => {
          const qx = x + (w - qrSize) / 2;
          if (qrForwardFrame()) {
            doc.setDrawColor(qrFrameColor());
            doc.setLineWidth(0.4);
            doc.rect(qx - 1, yTop - 1, qrSize + 2, qrSize + 2);
          }
          doc.addImage(code.img, 'PNG', qx, yTop, qrSize, qrSize);
        },
      });
    }
    if (footerLines.length > 0) {
      blocks.push({
        h: footerLines.length * lh(footerSize),
        draw: (yTop) => drawLines(footerLines, footerSize, 'helvetica', 'bold', inkHex, yTop, centreAll),
      });
    }
    return blocks;
  };

  const qrForwardFrame = (): boolean => layout === 'qr-script';
  const qrFrameColor = (): string => (item.codeType === 'qr-upi' ? '#15803D' : accentHex);

  // --- Fit loop: shed lines until the stack fits, never overlap --------
  let blocks = buildBlocks();
  const stackH = (): number => blocks.reduce((s, b) => s + b.h, 0);
  let guard = 0;
  while (stackH() + (blocks.length - 1) * 1 > availH && guard < 8) {
    guard++;
    if (bodyLines.length > 1) {
      bodyLines = bodyLines.slice(0, bodyLines.length - 1);
    } else if (bodyLines.length === 1) {
      bodyLines = [];
    } else if (metaLines.length > 1) {
      metaLines = metaLines.slice(0, 1);
    } else if (ctaText) {
      ctaText = '';
    } else if (showChip) {
      showChip = false;
      if (bestBefore && !footerParts.includes(`Exp: ${bestBefore}`)) {
        footerParts.splice(1, 0, `Exp: ${bestBefore}`);
        footerLines = measure(footerParts.join(' · '), footerSize, 'helvetica', 'bold', availW).slice(0, 2);
      }
    } else if (careLines.length > 0) {
      // Care row is redundant with the body text on apparel labels — shed
      // it before touching the stat or the barcode.
      careLines = [];
    } else if (statSize > 10) {
      statSize = 10;
    } else if (showStat && !statHidden) {
      statHidden = true;
    } else if (bcH > availH * 0.2) {
      // Two-stage squash: first to 30% of the label height, then to 20%
      // if the stack still does not fit — the footer must never clip.
      bcH = bcH > availH * 0.3 ? availH * 0.3 : availH * 0.2;
    } else if (titleLines.length > 1 && h < 25) {
      titleLines.splice(1, 1);
    } else {
      break;
    }
    blocks = buildBlocks();
  }

  // --- Distribute: even gaps, no empty middle, footer lands at the bottom
  const total = stackH();
  const gap = blocks.length > 1 ? Math.max(0.5, (availH - total) / (blocks.length - 1)) : 0;
  // Colour-block band: brand + title in white, inside the band.
  if (bandH > 0) {
    doc.setTextColor('#FFFFFF');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(brandSize);
    doc.text(bandBrandLines, x + pad, y + pad + brandSize * 0.3528);
    doc.setFont(titleFont, titleStyle);
    doc.setFontSize(titleSize);
    doc.text(bandTitleLines, x + pad, y + pad + bandBrandLines.length * lh(brandSize) + titleSize * 0.3528);
  }
  let cy = top;
  // Wide + QR: the text group (all blocks except footer) sits in the left
  // column; the QR centres vertically against it.
  const textBlocks = qrWide ? blocks.slice(0, -1) : blocks;
  const footerBlock = qrWide ? blocks[blocks.length - 1] : null;
  if (qrWide) {
    const groupH = textBlocks.reduce((s, b) => s + b.h, 0) + (textBlocks.length - 1) * gap;
    const footerH = footerBlock ? footerBlock.h : 0;
    const groupTop = top + Math.max(0, (availH - groupH - gap - footerH) / 2);
    let ty = groupTop;
    for (const b of textBlocks) {
      b.draw(ty);
      ty += b.h + gap;
    }
    if (code.img) {
      const qx = x + w - pad - qrSize;
      const qy = groupTop + (groupH - qrSize) / 2;
      if (qrForwardFrame()) {
        doc.setDrawColor(qrFrameColor());
        doc.setLineWidth(0.4);
        doc.rect(qx - 1, qy - 1, qrSize + 2, qrSize + 2);
      }
      doc.addImage(code.img, 'PNG', qx, qy, qrSize, qrSize);
    }
    if (footerBlock) footerBlock.draw(top + availH - footerH);
  } else {
    for (const b of blocks) {
      b.draw(cy);
      cy += b.h + gap;
    }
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

  // Measured blocks, distributed like the front — the old version put
  // the footer at a fixed bottom line and let wrapped back-text run
  // into it on narrow labels.
  const brandSize = w < 60 ? 6.5 : 8;
  const measureBack = (text: string, size: number, style: string, maxW: number): string[] => {
    doc.setFont('helvetica', style);
    doc.setFontSize(size);
    return doc.splitTextToSize(text, maxW);
  };
  const brandLines = measureBack((item.brandName || '').toUpperCase(), brandSize, 'bold', w - pad * 2 - 6).slice(0, 2);
  const titleSize = w < 60 ? 8 : 10.5;
  const titleLines = measureBack(item.title || '', titleSize, 'bold', w - pad * 2).slice(0, 2);
  const backText = (item.backText || '').trim() || item.bodyText || '';
  let backLines =
    backText && h >= 32
      ? measureBack(backText.replace(/\n/g, ' '), 6.5, 'normal', w - pad * 2).slice(0, 5)
      : backText
        ? measureBack(backText.replace(/\n/g, ' '), 6.5, 'normal', w - pad * 2).slice(0, 2)
        : [];
  const footerParts: string[] = [];
  if (item.serialNumber) footerParts.push(`Serial: ${item.serialNumber}`);
  if (item.footerNote) footerParts.push(item.footerNote);
  const footerLines = measureBack(footerParts.join(' · '), 5.8, 'bold', w - pad * 2).slice(0, 2);

  const top = y + pad;
  const bottom = y + h - pad;
  const availH = bottom - top;
  const blocks: PdfBlock[] = [
    {
      h: brandLines.length * lh(brandSize),
      draw: (yTop) => {
        doc.setTextColor(inkHex);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(brandSize);
        doc.text(brandLines, x + pad, yTop + brandSize * 0.3528);
      },
    },
    {
      h: titleLines.length * lh(titleSize),
      draw: (yTop) => {
        doc.setTextColor(inkHex);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(titleSize);
        doc.text(titleLines, x + pad, yTop + titleSize * 0.3528);
      },
    },
  ];
  if (backLines.length > 0) {
    blocks.push({
      h: backLines.length * lh(6.5),
      draw: (yTop) => {
        doc.setTextColor(inkHex);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        doc.text(backLines, x + pad, yTop + 6.5 * 0.3528);
      },
    });
  }
  if (footerLines.length > 0) {
    blocks.push({
      h: footerLines.length * lh(5.8),
      draw: (yTop) => {
        doc.setTextColor(inkHex);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.8);
        doc.text(footerLines, x + pad, yTop + 5.8 * 0.3528);
      },
    });
  }
  let guard = 0;
  let total = blocks.reduce((s, b) => s + b.h, 0);
  while (total + (blocks.length - 1) * 1 > availH && guard < 6) {
    guard++;
    if (backLines.length > 1) backLines = backLines.slice(0, backLines.length - 1);
    else break;
    const backBlock = blocks[2];
    if (backBlock) backBlock.h = backLines.length * lh(6.5);
    total = blocks.reduce((s, b) => s + b.h, 0);
  }
  const gap = blocks.length > 1 ? Math.max(0.5, (availH - total) / (blocks.length - 1)) : 0;
  let cy = top;
  for (const b of blocks) {
    b.draw(cy);
    cy += b.h + gap;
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
  const cache = new Map<string, CodeImage>();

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
      const code = await codeImageForItem(item, cache);
      drawLabel(doc, preset, item, x, y, code, showCutGuides, bleedMm, cropMarks);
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
