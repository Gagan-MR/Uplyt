import JSZip from 'jszip';
import {
  LabelData,
  SheetPreset,
  computeBestBefore,
  effectiveCodeValue,
  formatDisplayDate,
} from './sheetPresets';
import {
  buildSmartQrPayload,
  generateBarcodeDataUrl,
  generateQrDataUrl,
} from './barcodeVector';
import { paletteColor } from './labelExtras';

export const DPI = 300;
const MM_PER_INCH = 25.4;

function mmToPx(mm: number): number {
  return Math.round((mm * DPI) / MM_PER_INCH);
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function codeImageFor(data: LabelData): Promise<string> {
  const ink = data.monochromeThermal || data.inkSaver ? '#000000' : data.textColor || '#111215';
  const value = effectiveCodeValue(data);
  if (data.codeType === 'code128') return generateBarcodeDataUrl(value, 'CODE128', ink);
  if (data.codeType === 'ean13') return generateBarcodeDataUrl(value, 'EAN13', ink);
  if (data.codeType === 'upc-a') return generateBarcodeDataUrl(value, 'UPCA', ink);
  if (data.codeType.startsWith('qr-')) {
    return generateQrDataUrl(buildSmartQrPayload(data), ink);
  }
  return '';
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load barcode / QR image'));
    img.src = src;
  });
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = '';
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > maxWidth && line) {
        out.push(line);
        line = w;
      } else {
        line = test;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'label';
}

/**
 * Render the current single label to a transparent 300 DPI PNG and download it.
 * Canvas is sized label mm × 300/25.4 px; nothing is painted behind the label,
 * so the PNG stays transparent (Cricut / Silhouette friendly).
 */
export async function renderLabelPngBlob(preset: SheetPreset, data: LabelData): Promise<Blob> {
  const w = mmToPx(preset.labelWidthMm);
  const h = mmToPx(preset.labelHeightMm);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  const inkSaver = data.monochromeThermal || data.inkSaver;
  const ink = inkSaver ? '#000000' : data.textColor || '#111215';
  const accent = inkSaver
    ? '#000000'
    : paletteColor(data.palette, data.paletteColor) || data.accentColor || '#FF4D00';
  const pad = Math.round(w * 0.06);
  const bestBefore = computeBestBefore(data.mfgDate, data.shelfLifeMonths);
  const mfgFormatted = formatDisplayDate(data.mfgDate);

  // Uploaded logo (top-left, aspect-fit) or studio emblem.
  if (data.logoDataUrl) {
    try {
      const img = await loadImage(data.logoDataUrl);
      const maxW = Math.round(w * 0.4);
      const maxH = Math.round(h * 0.14);
      const s = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
      ctx.drawImage(img, pad, pad, img.naturalWidth * s, img.naturalHeight * s);
    } catch {
      /* logo unreadable — skip it, never fail the export */
    }
  }

  // Brand
  ctx.fillStyle = accent;
  ctx.font = `600 ${Math.round(h * 0.055)}px 'JetBrains Mono', monospace`;
  ctx.textBaseline = 'top';
  ctx.fillText((data.brandName || '').toUpperCase(), pad, pad + (data.logoDataUrl ? Math.round(h * 0.14) : 0), w - pad * 2);

  // FSSAI mark (top-right, solid black in monochrome mode)
  if (data.dietaryMark !== 'none') {
    const s = Math.round(h * 0.11);
    const bx = w - pad - s;
    const by = pad;
    const colour = inkSaver ? '#000000' : data.dietaryMark === 'veg' ? '#15803D' : '#9A3412';
    ctx.strokeStyle = colour;
    ctx.lineWidth = Math.max(2, s * 0.08);
    ctx.strokeRect(bx, by, s, s);
    ctx.fillStyle = colour;
    if (data.dietaryMark === 'veg') {
      ctx.beginPath();
      ctx.arc(bx + s / 2, by + s / 2, s * 0.28, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(bx + s / 2, by + s * 0.18);
      ctx.lineTo(bx + s * 0.82, by + s * 0.82);
      ctx.lineTo(bx + s * 0.18, by + s * 0.82);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Title
  let y = pad + Math.round(h * 0.11);
  ctx.fillStyle = ink;
  ctx.font = `600 ${Math.round(h * 0.085)}px Inter, sans-serif`;
  for (const line of wrapLines(ctx, data.title || '', w - pad * 2).slice(0, 2)) {
    ctx.fillText(line, pad, y, w - pad * 2);
    y += Math.round(h * 0.095);
  }

  // Subtitle / Net / MRP
  const meta = [data.subtitle, data.netWeight ? `Net: ${data.netWeight}` : '', data.mrp ? `MRP Rs. ${data.mrp}` : '']
    .filter(Boolean)
    .join(' · ');
  if (meta) {
    ctx.font = `${Math.round(h * 0.055)}px Inter, sans-serif`;
    ctx.fillStyle = '#5C606B';
    for (const line of wrapLines(ctx, meta, w - pad * 2).slice(0, 2)) {
      ctx.fillText(line, pad, y, w - pad * 2);
      y += Math.round(h * 0.065);
    }
  }

  // Body
  if (data.bodyText) {
    y += Math.round(h * 0.02);
    ctx.font = `${Math.round(h * 0.055)}px Inter, sans-serif`;
    ctx.fillStyle = ink;
    for (const line of wrapLines(ctx, data.bodyText.replace(/\n/g, ' '), w - pad * 2).slice(0, 3)) {
      ctx.fillText(line, pad, y, w - pad * 2);
      y += Math.round(h * 0.065);
    }
  }

  // Barcode / QR (bottom-right for QR, bottom-left for barcode)
  const codeImg = await codeImageFor(data);
  if (codeImg) {
    const img = await loadImage(codeImg);
    if (data.codeType.startsWith('qr-')) {
      const s = Math.min(Math.round(h * 0.42), Math.round(w * 0.32));
      ctx.drawImage(img, w - pad - s, h - pad - s, s, s);
    } else {
      const bw = Math.min(w - pad * 2, Math.round(w * 0.62));
      const bh = Math.min(Math.round(h * 0.3), Math.round(bw * 0.28));
      ctx.drawImage(img, pad, h - pad - bh, bw, bh);
    }
  }

  // Footer line
  const footer = [
    mfgFormatted ? `Mfg: ${mfgFormatted}` : '',
    bestBefore ? `Exp: ${bestBefore}` : '',
    data.fssaiNumber ? `FSSAI: ${data.fssaiNumber}` : '',
    data.serialNumber ? `Serial: ${data.serialNumber}` : '',
  ]
    .filter(Boolean)
    .join(' · ') || data.footerNote;
  if (footer) {
    ctx.font = `600 ${Math.round(h * 0.05)}px 'JetBrains Mono', monospace`;
    ctx.fillStyle = ink;
    ctx.fillText(footer, pad, h - pad - Math.round(h * 0.05), w - pad * 2);
  }

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG export failed.');
  return blob;
}

export async function exportLabelPng(preset: SheetPreset, data: LabelData): Promise<void> {
  const blob = await renderLabelPngBlob(preset, data);
  downloadBlob(blob, `Uplyt-${slug(data.title)}-${preset.code}-300dpi.png`);
}

/**
 * ZIP export: every label on the sheet as a 300 DPI PNG in one .zip
 * (jszip, MIT). This is what makes the stats-strip "Batch ZIP" claim true.
 */
export async function exportLabelsToZip(
  preset: SheetPreset,
  items: LabelData[],
  baseName: string
): Promise<number> {
  const zip = new JSZip();
  let n = 0;
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    try {
      const blob = await renderLabelPngBlob(preset, item);
      const name = `${String(i + 1).padStart(3, '0')}-${slug(item.title || item.serialNumber || 'label')}.png`;
      zip.file(name, blob);
      n++;
    } catch {
      /* skip a single failed label, never fail the whole ZIP */
    }
  }
  const out = await zip.generateAsync({ type: 'blob' });
  downloadBlob(out, `Uplyt-${slug(baseName)}-${preset.code}-labels.zip`);
  return n;
}

/**
 * Build a standalone vector SVG for the single label and download it.
 * Text is real <text> (not outlines); barcode / QR is embedded as a data-URL <image>.
 */
export async function exportLabelSvg(preset: SheetPreset, data: LabelData): Promise<void> {
  const w = preset.labelWidthMm;
  const h = preset.labelHeightMm;
  const ink = data.monochromeThermal ? '#000000' : data.textColor || '#111215';
  const accent = data.monochromeThermal ? '#000000' : data.accentColor || '#FF4D00';
  const pad = Math.min(3, w * 0.06);
  const bestBefore = computeBestBefore(data.mfgDate, data.shelfLifeMonths);
  const mfgFormatted = formatDisplayDate(data.mfgDate);
  const codeImg = await codeImageFor(data);
  const meta = [data.subtitle, data.netWeight ? `Net: ${data.netWeight}` : '', data.mrp ? `MRP Rs. ${data.mrp}` : '']
    .filter(Boolean)
    .join(' · ');
  const footer = [
    mfgFormatted ? `Mfg: ${mfgFormatted}` : '',
    bestBefore ? `Exp: ${bestBefore}` : '',
    data.fssaiNumber ? `FSSAI: ${data.fssaiNumber}` : '',
    data.serialNumber ? `Serial: ${data.serialNumber}` : '',
  ]
    .filter(Boolean)
    .join(' · ') || data.footerNote;

  let fssai = '';
  if (data.dietaryMark !== 'none') {
    const s = 3.6;
    const bx = w - pad - s;
    const colour = data.monochromeThermal ? '#000000' : data.dietaryMark === 'veg' ? '#15803D' : '#9A3412';
    const inner =
      data.dietaryMark === 'veg'
        ? `<circle cx="${bx + s / 2}" cy="${pad + s / 2}" r="1" fill="${colour}"/>`
        : `<polygon points="${bx + s / 2},${pad + 0.7} ${bx + s - 0.7},${pad + s - 0.7} ${bx + 0.7},${pad + s - 0.7}" fill="${colour}"/>`;
    fssai = `<rect x="${bx}" y="${pad}" width="${s}" height="${s}" fill="none" stroke="${colour}" stroke-width="0.35"/>${inner}`;
  }

  const codeEl = codeImg
    ? data.codeType.startsWith('qr-')
      ? `<image href="${codeImg}" x="${w - pad - Math.min(14, h * 0.42)}" y="${h - pad - Math.min(14, h * 0.42) - 2}" width="${Math.min(14, h * 0.42)}" height="${Math.min(14, h * 0.42)}"/>`
      : `<image href="${codeImg}" x="${pad}" y="${h - pad - Math.min(11, h * 0.36) - 2.5}" width="${Math.min(w - pad * 2, 46)}" height="${Math.min(11, h * 0.36)}"/>`
    : '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" font-family="Inter, sans-serif">
<rect x="0" y="0" width="${w}" height="${h}" fill="none"/>
<text x="${pad}" y="${pad + 2.5}" font-family="'JetBrains Mono', monospace" font-size="${w < 60 ? 6.5 : 8}" font-weight="600" fill="${accent}">${escapeXml((data.brandName || '').toUpperCase())}</text>
${fssai}
<text x="${pad}" y="${pad + 7}" font-size="${w < 60 ? 8 : 10.5}" font-weight="600" fill="${ink}">${escapeXml(data.title || '')}</text>
${meta ? `<text x="${pad}" y="${pad + 11}" font-size="${w < 60 ? 6 : 7.5}" fill="#5C606B">${escapeXml(meta)}</text>` : ''}
${data.bodyText && h >= 32 ? `<text x="${pad}" y="${pad + 15}" font-size="6.5" fill="${ink}">${escapeXml(data.bodyText.replace(/\n/g, ' ').slice(0, 120))}</text>` : ''}
${codeEl}
${footer ? `<text x="${pad}" y="${h - pad}" font-family="'JetBrains Mono', monospace" font-size="5.8" font-weight="600" fill="${ink}">${escapeXml(footer)}</text>` : ''}
</svg>`;
  downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `Uplyt-${slug(data.title)}-${preset.code}.svg`);
}
