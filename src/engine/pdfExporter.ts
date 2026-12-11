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

export async function exportSheetToPdf(
  preset: SheetPreset,
  data: LabelData,
  skippedSlots: Set<number>,
  calibration: CalibrationOffset,
  showCutGuides = false
): Promise<void> {
  const orientation = preset.pageWidthMm > preset.pageHeightMm ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: [preset.pageWidthMm, preset.pageHeightMm],
    compress: true,
  });

  // Pre-generate barcode or QR graphic once for crisp vector-like embedding
  const inkHex = data.monochromeThermal ? '#000000' : data.textColor || '#111215';
  let codeImg = '';
  if (data.codeType === 'code128') {
    codeImg = generateBarcodeDataUrl(data.codeValue, 'CODE128', inkHex);
  } else if (data.codeType === 'ean13') {
    codeImg = generateBarcodeDataUrl(data.codeValue, 'EAN13', inkHex);
  } else if (data.codeType.startsWith('qr-')) {
    const payload = buildSmartQrPayload(data);
    codeImg = await generateQrDataUrl(payload, inkHex);
  }

  const bestBefore = computeBestBefore(data.mfgDate, data.shelfLifeMonths);
  const mfgFormatted = formatDisplayDate(data.mfgDate);

  let slotIndex = 0;
  for (let row = 0; row < preset.rows; row++) {
    for (let col = 0; col < preset.cols; col++) {
      const currentSlot = slotIndex++;
      if (skippedSlots.has(currentSlot)) continue;

      const x =
        preset.marginLeftMm +
        col * (preset.labelWidthMm + preset.gapXMm) +
        calibration.xMm;
      const y =
        preset.marginTopMm +
        row * (preset.labelHeightMm + preset.gapYMm) +
        calibration.yMm;

      const w = preset.labelWidthMm;
      const h = preset.labelHeightMm;
      const pad = Math.min(3, w * 0.05);

      // Optional faint cut border
      if (showCutGuides) {
        doc.setDrawColor(210, 210, 210);
        doc.setLineWidth(0.15);
        doc.rect(x, y, w, h);
      }

      // 1. Brand Header
      doc.setTextColor(inkHex);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(w < 60 ? 6.5 : 8);
      doc.text((data.brandName || '').toUpperCase(), x + pad, y + pad + 2.5, {
        maxWidth: w - pad * 2 - 6,
      });

      // 2. FSSAI Veg / Non-Veg Vector Symbol (Top-Right)
      if (data.dietaryMark !== 'none') {
        const boxSize = 3.6;
        const bx = x + w - pad - boxSize;
        const by = y + pad;
        const markColor = data.monochromeThermal
          ? '#000000'
          : data.dietaryMark === 'veg'
          ? '#15803D'
          : '#9A3412';

        doc.setDrawColor(markColor);
        doc.setFillColor(markColor);
        doc.setLineWidth(0.35);
        doc.rect(bx, by, boxSize, boxSize);

        if (data.dietaryMark === 'veg') {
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
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(w < 60 ? 8 : 10.5);
      const titleLines = doc.splitTextToSize(data.title || '', w - pad * 2 - (codeImg && data.codeType.startsWith('qr-') ? 16 : 0));
      doc.text(titleLines.slice(0, 2), x + pad, y + pad + 7);

      // 4. Subtitle / Net Wt / MRP
      let cursorY = y + pad + 7 + titleLines.slice(0, 2).length * 4;
      const metaParts: string[] = [];
      if (data.subtitle) metaParts.push(data.subtitle);
      if (data.netWeight) metaParts.push(`Net: ${data.netWeight}`);
      if (data.mrp) metaParts.push(`MRP Rs. ${data.mrp}`);

      if (metaParts.length > 0) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(w < 60 ? 6 : 7.5);
        doc.text(metaParts.join(' · '), x + pad, cursorY, {
          maxWidth: w - pad * 2 - (codeImg && data.codeType.startsWith('qr-') ? 16 : 0),
        });
        cursorY += 4;
      }

      // 5. Body / Ingredients (only on larger labels)
      if (data.bodyText && h >= 32) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.5);
        const bodyLines = doc.splitTextToSize(
          data.bodyText.replace(/\n/g, ' '),
          w - pad * 2 - (codeImg && data.codeType.startsWith('qr-') ? 16 : 0)
        );
        doc.text(bodyLines.slice(0, 3), x + pad, cursorY);
      }

      // 6. Barcode or QR Placement
      if (codeImg) {
        if (data.codeType.startsWith('qr-')) {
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
      if (data.fssaiNumber) footerParts.push(`FSSAI: ${data.fssaiNumber}`);
      if (footerParts.length === 0 && data.footerNote) footerParts.push(data.footerNote);

      if (footerParts.length > 0) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(5.8);
        doc.text(footerParts.join(' · '), x + pad, y + h - pad);
      }
    }
  }

  doc.save(`Uplyt-${preset.code}-${data.templateId}.pdf`);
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