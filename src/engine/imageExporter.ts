import JSZip from 'jszip';
import {
  LabelData,
  SheetPreset,
  careSymbolsText,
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
import { RgbPixels, encodeGif, encodeTiff } from './formatEncoders';

export const DPI = 300;
/** Mini/Bluetooth thermal heads: 203 dpi = 8 dots per millimetre. */
export const MINI_THERMAL_DPI = 203;
export const MINI_THERMAL_DOTS_PER_MM = 8;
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

async function codeImageFor(data: LabelData, wideBarcode = false): Promise<string> {
  const ink = data.monochromeThermal || data.inkSaver ? '#000000' : data.textColor || '#111215';
  const value = effectiveCodeValue(data);
  const opts = { wide: wideBarcode && data.layoutStyle === 'barcode-bottom' };
  if (data.codeType === 'code128') return generateBarcodeDataUrl(value, 'CODE128', ink, opts);
  if (data.codeType === 'ean13') return generateBarcodeDataUrl(value, 'EAN13', ink, opts);
  if (data.codeType === 'upc-a') return generateBarcodeDataUrl(value, 'UPCA', ink, opts);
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

interface RenderLabelPngOptions {
  widthPx?: number;
  heightPx?: number;
  /** Force the thermal rendering: black ink on white, then threshold. */
  monochrome?: boolean;
  whiteBackground?: boolean;
  safePadPx?: number;
  pngDpi?: number;
}

function thresholdToBlackWhite(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  const image = ctx.getImageData(0, 0, w, h);
  const px = image.data;
  for (let i = 0; i < px.length; i += 4) {
    // Composite over white first: transparent pixels are paper, not ink.
    const a = px[i + 3] / 255;
    const r = px[i] * a + 255 * (1 - a);
    const g = px[i + 1] * a + 255 * (1 - a);
    const b = px[i + 2] * a + 255 * (1 - a);
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const v = luminance < 190 ? 0 : 255;
    px[i] = v;
    px[i + 1] = v;
    px[i + 2] = v;
    px[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Insert/replace the PNG pHYs chunk so printer apps that honour DPI
 * metadata place the image at 203 dpi instead of guessing 72/96. */
async function pngBlobWithDpi(blob: Blob, dpi: number): Promise<Blob> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 33 || signature.some((v, i) => bytes[i] !== v)) return blob;

  const chunks: Uint8Array[] = [bytes.slice(0, 8)];
  let offset = 8;
  let inserted = false;
  const ppm = Math.round(dpi / 0.0254);
  const physData = new Uint8Array(9);
  const physView = new DataView(physData.buffer);
  physView.setUint32(0, ppm);
  physView.setUint32(4, ppm);
  physData[8] = 1; // unit: metre
  const physType = new TextEncoder().encode('pHYs');
  const physChunk = new Uint8Array(21);
  const physChunkView = new DataView(physChunk.buffer);
  physChunkView.setUint32(0, 9);
  physChunk.set(physType, 4);
  physChunk.set(physData, 8);
  physChunkView.setUint32(17, crc32(physChunk.slice(4, 17)));

  while (offset + 12 <= bytes.length) {
    const length = new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0);
    const end = offset + 12 + length;
    if (end > bytes.length) return blob;
    const type = String.fromCharCode(...bytes.slice(offset + 4, offset + 8));
    if (type !== 'pHYs') chunks.push(bytes.slice(offset, end));
    if (type === 'IHDR' && !inserted) {
      chunks.push(physChunk);
      inserted = true;
    }
    offset = end;
    if (type === 'IEND') break;
  }
  if (!inserted) return blob;
  return new Blob(chunks as BlobPart[], { type: 'image/png' });
}

/**
 * Render the current single label to a canvas. The default size is the
 * 300 DPI export size; mini-thermal passes an exact dot size and
 * monochrome thresholding through this same renderer, so every image
 * format (PNG, JPEG, WebP, AVIF, GIF, TIFF, mini-thermal PNG) carries
 * the same brand/title/meta/body/footer/code layout instead of a
 * second, divergent drawing.
 */
export async function renderLabelCanvas(
  preset: SheetPreset,
  inputData: LabelData,
  options: RenderLabelPngOptions = {}
): Promise<HTMLCanvasElement> {
  const thermal = Boolean(options.monochrome);
  const data: LabelData = thermal
    ? {
        ...inputData,
        monochromeThermal: true,
        inkSaver: true,
        accentColor: '#000000',
        textColor: '#000000',
        bgColor: '#FFFFFF',
        pattern: undefined,
        watermark: undefined,
      }
    : inputData;
  const w = options.widthPx ?? mmToPx(preset.labelWidthMm);
  const h = options.heightPx ?? mmToPx(preset.labelHeightMm);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  ctx.imageSmoothingEnabled = !thermal;
  if (options.whiteBackground) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);
  }
  const inkSaver = data.monochromeThermal || data.inkSaver;
  const ink = inkSaver ? '#000000' : data.textColor || '#111215';
  const accent = inkSaver
    ? '#000000'
    : paletteColor(data.palette, data.paletteColor) || data.accentColor || '#FF4D00';
  const retailCompact = data.layoutStyle === 'barcode-bottom' && preset.labelHeightMm <= 32;
  const retailLegalFooter = Boolean(
    data.fssaiNumber || (data.dietaryMark && data.dietaryMark !== 'none')
  );
  const retailTopCode = retailCompact
    ? (data.serialNumber || (data.codeType.startsWith('qr-') ? '' : effectiveCodeValue(data))).trim()
    : '';
  const pad = options.safePadPx ?? Math.round(w * (retailCompact ? 0.07 : 0.06));
  const padY = options.safePadPx ?? Math.round(h * (retailCompact ? (retailLegalFooter ? 0.075 : 0.085) : 0.06));
  const bestBefore = computeBestBefore(data.mfgDate, data.shelfLifeMonths);
  const mfgFormatted = formatDisplayDate(data.mfgDate);
  // Wide retail geometry everywhere except mini-thermal, where the
  // standard 2px modules + half-step scaling keep bars on whole dots.
  const codeImg = await codeImageFor(data, !thermal);
  const codeImage = codeImg ? await loadImage(codeImg).catch(() => null) : null;
  const isQr = data.codeType.startsWith('qr-');
  const wideQr = Boolean(codeImg && isQr && w / h >= 1.25);
  // Match the screen renderer's alignment rule (LabelPreview centreAll).
  const centreAll =
    !retailCompact &&
    (data.alignment === 'center' ||
      (data.layoutStyle === 'centred-serif' && data.alignment !== 'left'));
  const titleFont =
    data.typography === 'dawning'
      ? "'Dawning of a New Day', cursive"
      : data.typography === 'great-vibes'
        ? "'Great Vibes', cursive"
        : data.typography === 'send-flowers'
          ? "'Send Flowers', cursive"
          : data.typography === 'mono'
            ? "'JetBrains Mono', monospace"
            : data.typography === 'editorial' || data.layoutStyle === 'centred-serif'
              ? "Georgia, 'Times New Roman', serif"
              : 'Inter, sans-serif';

  // Tall mini labels need bigger content, not just bigger gaps: scale
  // type with aspect ratio (capped by width below) so 40×60 / 50×80 /
  // continuous labels fill instead of pooling a blank middle.
  const typeScale = thermal ? Math.min(1.8, Math.max(1, Math.sqrt(h / w / 0.6))) : 1;
  const brandPx = retailCompact
    ? Math.round(w * ((data.brandName || '').length > 15 ? 0.045 : 0.053))
    : Math.min(Math.round(Math.min(h * 0.055, w * 0.05) * typeScale), Math.round(w * 0.07));
  const titlePx = retailCompact
    ? Math.round(w * (retailLegalFooter ? 0.078 : 0.082))
    : Math.min(Math.round(Math.min(h * 0.085, w * 0.075) * typeScale), Math.round(w * 0.11));
  const metaPx = retailCompact
    ? Math.round(w * (retailLegalFooter ? 0.048 : 0.051))
    : Math.min(Math.round(Math.min(h * 0.055, w * 0.045) * typeScale), Math.round(w * 0.055));
  const bodyPx = metaPx;
  const footerPx = retailCompact
    ? Math.round(w * (retailLegalFooter ? 0.035 : 0.042))
    : Math.min(Math.round(Math.min(h * 0.05, w * 0.04) * typeScale), Math.round(w * 0.045));

  let footer = '';
  if (retailCompact && !retailLegalFooter) {
    const note = (data.footerNote || '').trim();
    const withoutPrice = note.replace(/^MRP(?:\s+Rs\.?)?\s*[\d,.]+\s*(?:·|-)?\s*/i, '').trim();
    footer = withoutPrice || (data.mrp && note.includes(data.mrp) ? '' : note);
  } else {
    footer =
      [
        mfgFormatted ? `Mfg: ${mfgFormatted}` : '',
        bestBefore ? `Exp: ${bestBefore}` : '',
        data.fssaiNumber ? `FSSAI: ${data.fssaiNumber}` : '',
        retailCompact ? '' : data.serialNumber ? `Serial: ${data.serialNumber}` : '',
      ]
        .filter(Boolean)
        .join(' · ') || data.footerNote;
  }
  ctx.font = `${retailCompact ? 400 : 500} ${footerPx}px 'JetBrains Mono', monospace`;
  let footerLines = footer ? wrapLines(ctx, footer, w - pad * 2).slice(0, 2) : [];
  if (retailCompact && retailLegalFooter && footerLines.length > 1) {
    const dates = [
      mfgFormatted ? `Mfg: ${mfgFormatted}` : '',
      bestBefore ? `Exp: ${bestBefore}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const rest = data.fssaiNumber ? `FSSAI: ${data.fssaiNumber}` : '';
    footerLines = [dates, rest].filter(Boolean);
  }
  const footerLineH = Math.round(footerPx * 1.3);
  const footerH = footerLines.length * footerLineH;
  const footerY = h - padY - footerH;
  const codeGap = Math.max(6, Math.round(h * 0.025));
  const qrSize = codeImg && isQr ? Math.min(Math.round(h * 0.42), Math.round(w * (thermal ? 0.5 : 0.32))) : 0;
  // Thermal barcode: JsBarcode renders 2px modules. Scale only by
  // half-steps (0.5/1/1.5…) so every module lands on a whole number of
  // printer dots — arbitrary rescaling merges narrow bars and the
  // printed code stops decoding (verified: 5 of 6 sizes failed).
  const barcodeScale =
    thermal && codeImage
      ? Math.max(0.5, Math.floor(((w - pad * 2) / codeImage.naturalWidth) * 2) / 2)
      : 0;
  const barcodeW =
    codeImg && !isQr
      ? thermal && codeImage
        ? Math.round(codeImage.naturalWidth * barcodeScale)
        : retailCompact
          ? w - pad * 2
          : Math.min(w - pad * 2, Math.round(w * 0.62))
      : 0;
  const barcodeH = barcodeW
    ? thermal && codeImage
      ? Math.min(Math.round(h * 0.24), Math.round(codeImage.naturalHeight * barcodeScale * 1.8))
      : retailCompact
        ? Math.round(h * (retailLegalFooter ? 0.2 : 0.24))
        : Math.min(Math.round(h * 0.3), Math.round(barcodeW * 0.3))
    : 0;
  const codeH = isQr ? qrSize : barcodeH;
  const codeY = footerY - codeGap - codeH;
  const contentBottom = codeImg && !wideQr ? codeY - codeGap : footerY - codeGap;
  const textW = w - pad * 2 - (wideQr ? qrSize + codeGap : 0);
  // Tall mini labels: spread the slack between blocks (screen fill does
  // the same job) instead of pooling one blank middle above the code.
  const gapExtra = thermal ? Math.min(88, Math.max(0, Math.round((h / w - 1) * 64))) : 0;
  const textX = centreAll ? pad + textW / 2 : pad;

  let y = padY;

  if (retailCompact && !thermal) {
    ctx.strokeStyle = inkSaver ? '#000000' : 'rgba(17,18,21,0.72)';
    ctx.lineWidth = Math.max(2, Math.round(w * 0.004));
    const inset = ctx.lineWidth;
    const radius = Math.round(w * 0.035);
    ctx.beginPath();
    ctx.roundRect(inset, inset, w - inset * 2, h - inset * 2, radius);
    ctx.stroke();
  }

  // Handling strip (icon-shipping): solid band, reversed text. In thermal
  // mode it thresholds to a black band with white letters, as printed.
  if (data.layoutStyle === 'icon-shipping') {
    const stripH = Math.max(18, Math.round(h * 0.09));
    ctx.fillStyle = thermal ? '#000000' : '#B91C1C';
    ctx.fillRect(0, 0, w, stripH);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `600 ${Math.min(Math.round(stripH * 0.52), Math.round(w * 0.045))}px 'JetBrains Mono', monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((data.stripLabel || 'FRAGILE · THIS SIDE UP').toUpperCase(), w / 2, stripH / 2, w - pad);
    ctx.textAlign = 'left';
    y = stripH + Math.round(pad * 0.7);
  }

  // Uploaded logo (top-left, aspect-fit).
  let logoH = 0;
  if (data.logoDataUrl) {
    try {
      const img = await loadImage(data.logoDataUrl);
      const maxW = Math.round(textW * 0.4);
      const maxH = Math.round(h * (retailCompact ? 0.09 : 0.14));
      const s = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight);
      logoH = Math.round(img.naturalHeight * s);
      ctx.drawImage(img, pad, y, img.naturalWidth * s, logoH);
    } catch {
      /* logo unreadable — skip it, never fail the export */
    }
  }

  // Brand (leave room for the top code + FSSAI mark at top-right).
  const markSize =
    data.dietaryMark !== 'none'
      ? Math.round(retailCompact ? h * 0.075 : Math.min(h * 0.11, w * 0.09))
      : 0;
  const topCodePx = Math.round(w * (retailTopCode.length > 9 ? 0.037 : 0.043));
  ctx.font = `500 ${topCodePx}px 'JetBrains Mono', monospace`;
  const topCodeW = retailTopCode ? ctx.measureText(retailTopCode).width + codeGap : 0;
  ctx.fillStyle = retailCompact ? ink : accent;
  ctx.font =
    retailCompact && data.typography !== 'mono'
      ? `600 ${brandPx}px Inter, sans-serif`
      : `600 ${brandPx}px 'JetBrains Mono', monospace`;
  ctx.textBaseline = 'top';
  ctx.textAlign = centreAll ? 'center' : 'left';
  ctx.fillText(
    (data.brandName || '').toUpperCase(),
    centreAll ? w / 2 : pad,
    y + (logoH ? logoH + Math.round(h * 0.015) : 0),
    Math.max(
      40,
      (centreAll ? w - pad * 2 : textW) -
        (markSize ? markSize + codeGap : 0) -
        topCodeW
    )
  );
  if (retailTopCode) {
    ctx.fillStyle = thermal ? '#000000' : '#5C606B';
    ctx.font = `500 ${topCodePx}px 'JetBrains Mono', monospace`;
    ctx.textAlign = 'right';
    ctx.fillText(
      retailTopCode,
      w - pad - (markSize ? markSize + codeGap : 0),
      y + (logoH ? logoH + Math.round(h * 0.015) : 0)
    );
    ctx.textAlign = 'left';
  }

  // FSSAI mark (top-right, solid black in monochrome mode)
  if (data.dietaryMark !== 'none') {
    const s = markSize;
    const bx = w - pad - s;
    const by = padY;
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

  y += (logoH ? logoH + Math.round(h * 0.015) : 0) + Math.round(brandPx * 1.35);

  // Title
  ctx.fillStyle = ink;
  ctx.font = `${retailCompact ? 700 : 600} ${titlePx}px ${titleFont}`;
  ctx.textAlign = centreAll ? 'center' : 'left';
  const titleW = wideQr ? w - pad * 2 : textW;
  for (const line of wrapLines(ctx, data.title || '', titleW).slice(0, retailCompact ? 1 : 2)) {
    if (y + titlePx > contentBottom) break;
    ctx.fillText(line, centreAll ? w / 2 : pad, y, titleW);
    y += Math.round(titlePx * 1.16);
  }
  y += gapExtra;

  // Subtitle / Net / MRP (drop Net when the subtitle already states it,
  // matching the on-screen meta line).
  const genericNet = /^(1\s*(n|pc|pcs|piece|pair)|one)$/i.test((data.netWeight || '').trim());
  const netPart =
    data.netWeight &&
    !(retailCompact && genericNet) &&
    !(data.subtitle || '').includes(data.netWeight)
      ? `Net: ${data.netWeight}`
      : '';
  const meta = (
    retailCompact
      ? [data.mrp ? `MRP Rs. ${data.mrp}` : '', data.subtitle, netPart]
      : [data.subtitle, netPart, data.mrp ? `MRP Rs. ${data.mrp}` : '']
  )
    .filter(Boolean)
    .join(' · ');
  if (meta) {
    ctx.font = `${retailCompact ? 500 : 400} ${metaPx}px Inter, sans-serif`;
    ctx.fillStyle = thermal ? '#000000' : '#5C606B';
    ctx.textAlign = centreAll ? 'center' : 'left';
    for (const line of wrapLines(ctx, meta, textW).slice(0, retailCompact ? 1 : 2)) {
      if (y + metaPx > contentBottom) break;
      ctx.fillText(line, textX, y, textW);
      y += Math.round(metaPx * 1.3);
    }
    y += gapExtra;
  }

  // Big stat (ruled-grid / stamp layouts).
  if (!retailCompact && data.statValue && (data.layoutStyle === 'ruled-grid' || data.layoutStyle === 'stamp')) {
    const statPx = Math.min(Math.round(titlePx * 1.5), Math.round(w * 0.14));
    if (y + statPx <= contentBottom) {
      ctx.font = `700 ${statPx}px Inter, sans-serif`;
      ctx.fillStyle = accent;
      const statText = data.statLabel ? `${data.statValue}  ${data.statLabel}` : data.statValue;
      ctx.textAlign = centreAll ? 'center' : 'left';
      ctx.fillText(statText, textX, y, textW);
      y += Math.round(statPx * 1.2);
    }
  }

  // Body + care-symbol text, only as many lines as truly fit above the
  // code/footer — never paint over either.
  const bodyParts = retailCompact ? [] : [data.bodyText?.replace(/\n/g, ' '), careSymbolsText(data.careSymbols)].filter(Boolean);
  if (bodyParts.length > 0) {
    y += Math.round(h * 0.015);
    ctx.font = `${bodyPx}px Inter, sans-serif`;
    ctx.fillStyle = ink;
    const lineH = Math.round(bodyPx * 1.35);
    const maxLines = Math.max(0, Math.min(thermal ? 12 : 3, Math.floor((contentBottom - y) / lineH)));
    ctx.textAlign = centreAll ? 'center' : 'left';
    for (const line of wrapLines(ctx, bodyParts.join(' · '), textW).slice(0, maxLines)) {
      ctx.fillText(line, textX, y, textW);
      y += lineH;
    }
  }

  // Barcode / QR. Wide QR labels keep the code beside the text; tall
  // labels stack it above the footer. The footer strip is reserved, so
  // the code and footer can never overlap.
  if (codeImg && codeImage) {
    const img = codeImage;
    if (isQr) {
      const x = wideQr ? w - pad - qrSize : Math.round((w - qrSize) / 2);
      const qy = wideQr ? Math.min(codeY, footerY - codeGap - qrSize) : codeY;
      ctx.drawImage(img, x, Math.max(pad, qy), qrSize, qrSize);
    } else {
      ctx.drawImage(img, centreAll ? Math.round((w - barcodeW) / 2) : pad, codeY, barcodeW, barcodeH);
    }
  }

  // Footer line(s), pinned above the bottom safe inset.
  if (footerLines.length > 0) {
    ctx.font = `${retailCompact ? 400 : 500} ${footerPx}px 'JetBrains Mono', monospace`;
    ctx.fillStyle = thermal ? '#000000' : '#5C606B';
    ctx.textAlign = centreAll ? 'center' : 'left';
    footerLines.forEach((line, i) => {
      ctx.fillText(line, centreAll ? w / 2 : pad, footerY + i * footerLineH, w - pad * 2);
    });
  }

  if (thermal) thresholdToBlackWhite(ctx, w, h);
  return canvas;
}

export async function renderLabelPngBlob(
  preset: SheetPreset,
  inputData: LabelData,
  options: RenderLabelPngOptions = {}
): Promise<Blob> {
  const canvas = await renderLabelCanvas(preset, inputData, options);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG export failed.');
  return options.pngDpi ? pngBlobWithDpi(blob, options.pngDpi) : blob;
}

export async function exportLabelPng(preset: SheetPreset, data: LabelData): Promise<void> {
  const blob = await renderLabelPngBlob(preset, data);
  downloadBlob(blob, `Uplyt-${slug(data.title)}-${preset.code}-300dpi.png`);
}

/** Single-label image formats beyond PNG/SVG (see Export Files panel).
 * RAW is deliberately absent: it is camera sensor data, a rendered
 * label has none, and Uplyt never fabricates a file. TIFF (lossless,
 * uncompressed) is the archival equivalent offered instead. */
export type LabelImageFormat = 'jpeg' | 'webp' | 'avif' | 'gif' | 'tiff' | 'html';

export interface LabelFormatExportResult {
  format: LabelImageFormat;
  filename: string;
  width: number;
  height: number;
  bytes: number;
}

const FORMAT_META: Record<
  LabelImageFormat,
  { label: string; ext: string; mime: string; quality?: number }
> = {
  jpeg: { label: 'JPEG', ext: 'jpg', mime: 'image/jpeg', quality: 0.92 },
  webp: { label: 'WebP', ext: 'webp', mime: 'image/webp', quality: 0.92 },
  avif: { label: 'AVIF', ext: 'avif', mime: 'image/avif', quality: 0.85 },
  gif: { label: 'GIF', ext: 'gif', mime: 'image/gif' },
  tiff: { label: 'TIFF', ext: 'tiff', mime: 'image/tiff' },
  html: { label: 'HTML', ext: 'html', mime: 'text/html' },
};

/** Composite the rendered label over white paper. JPEG/GIF/TIFF here
 * carry no alpha channel, so transparent pixels must become paper,
 * not black (the canvas default when alpha is dropped). */
function whiteCompositedCanvas(source: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0);
  return canvas;
}

function canvasPixels(canvas: HTMLCanvasElement): RgbPixels {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { width: canvas.width, height: canvas.height, data: image.data };
}

/**
 * Download the current label in one of the extra formats, rendered
 * through the shared canvas renderer at 300 DPI (HTML is vector: the
 * standalone SVG artwork at true millimetre size).
 *
 * JPEG/WebP/AVIF go through canvas.toBlob — but browsers silently
 * fall back to PNG for types they cannot encode, so the returned
 * blob's type is checked and an unsupported format fails loudly
 * instead of handing over a PNG named .avif.
 */
export async function exportLabelFormat(
  preset: SheetPreset,
  data: LabelData,
  format: LabelImageFormat
): Promise<LabelFormatExportResult> {
  const meta = FORMAT_META[format];
  const filename = `Uplyt-${slug(data.title)}-${preset.code}-300dpi.${meta.ext}`;
  let blob: Blob;
  let width = mmToPx(preset.labelWidthMm);
  let height = mmToPx(preset.labelHeightMm);

  if (format === 'html') {
    blob = new Blob([await buildLabelHtml(preset, data)], { type: 'text/html' });
  } else {
    const rendered = await renderLabelCanvas(preset, data);
    width = rendered.width;
    height = rendered.height;
    if (format === 'gif' || format === 'tiff') {
      const pixels = canvasPixels(whiteCompositedCanvas(rendered));
      blob = format === 'gif' ? encodeGif(pixels) : encodeTiff(pixels, DPI);
    } else {
      // JPEG has no alpha; WebP/AVIF keep the PNG export's transparency.
      const canvas = format === 'jpeg' ? whiteCompositedCanvas(rendered) : rendered;
      const encoded = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, meta.mime, meta.quality)
      );
      if (!encoded || encoded.type !== meta.mime) {
        throw new Error(
          `${meta.label} export is not supported in this browser — it cannot encode ${meta.label}. Try PNG, JPEG or WebP instead.`
        );
      }
      blob = encoded;
    }
  }
  downloadBlob(blob, filename);
  return { format, filename, width, height, bytes: blob.size };
}

export interface MiniThermalPng {
  blob: Blob;
  width: number;
  height: number;
  filename: string;
}

export type MiniThermalExportStatus = 'shared' | 'downloaded' | 'cancelled';

export interface MiniThermalExportResult extends MiniThermalPng {
  status: MiniThermalExportStatus;
}

/** Exact native-dot dimensions for a mini-thermal preset. */
export function miniThermalDotSize(preset: SheetPreset): { width: number; height: number } {
  const dots = preset.thermalDotsPerMm || MINI_THERMAL_DOTS_PER_MM;
  return {
    width: Math.round(preset.labelWidthMm * dots),
    height: Math.round(preset.labelHeightMm * dots),
  };
}

/**
 * Render one label for a mini/Bluetooth thermal printer app: exact
 * 203-dpi dot size (50×30mm → 400×240px), white paper, pure black ink,
 * thresholded so there is no grey for the thermal head to dither. The
 * 16-dot (2mm) safe inset keeps content inside the ~48mm print width
 * of 50mm stock and clear of the die-cut edge / gap sensor.
 */
export async function renderMiniThermalPng(
  preset: SheetPreset,
  data: LabelData
): Promise<MiniThermalPng> {
  if (!preset.miniThermal) {
    throw new Error('Choose a Mini Thermal size first (Sheet tab → Thermal).');
  }
  const { width, height } = miniThermalDotSize(preset);
  const blob = await renderLabelPngBlob(preset, data, {
    widthPx: width,
    heightPx: height,
    monochrome: true,
    whiteBackground: true,
    safePadPx: 16,
    pngDpi: MINI_THERMAL_DPI,
  });
  return {
    blob,
    width,
    height,
    filename: `Uplyt-${slug(data.title)}-${preset.code}-${width}x${height}-203dpi.png`,
  };
}

/**
 * One tap for the printer app: Web Share with the PNG file where the
 * device supports it (the user picks NIIMBOT/Phomemo/etc. in the share
 * sheet), otherwise a plain download. The returned status is exact —
 * 'downloaded' never claims the image was sent anywhere, and a cancelled
 * share sheet does not silently download instead.
 */
export async function exportMiniThermalPng(
  preset: SheetPreset,
  data: LabelData
): Promise<MiniThermalExportResult> {
  const png = await renderMiniThermalPng(preset, data);
  const file = new File([png.blob], png.filename, { type: 'image/png' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: 'Uplyt mini thermal label',
        text: `${data.title || 'Uplyt label'} — ${preset.labelWidthMm}×${preset.labelHeightMm}mm at 203 dpi (${png.width}×${png.height}px).`,
      });
      return { ...png, status: 'shared' };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { ...png, status: 'cancelled' };
      }
      // Share failed for a non-cancel reason — fall through to download.
    }
  }
  downloadBlob(png.blob, png.filename);
  return { ...png, status: 'downloaded' };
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
 * Build a standalone vector SVG for the single label. Text is real
 * <text> (not outlines); barcode / QR is embedded as a data-URL <image>.
 * Shared by the SVG download and the standalone HTML download, so both
 * carry identical artwork.
 */
export async function buildLabelSvg(preset: SheetPreset, data: LabelData): Promise<string> {
  const w = preset.labelWidthMm;
  const h = preset.labelHeightMm;
  const inkSaver = data.monochromeThermal || data.inkSaver;
  const ink = inkSaver ? '#000000' : data.textColor || '#111215';
  const accent = inkSaver ? '#000000' : paletteColor(data.palette, data.paletteColor) || data.accentColor || '#FF4D00';
  const secondary = inkSaver ? ink : '#5C606B';
  const retailCompact = data.layoutStyle === 'barcode-bottom' && h <= 32;
  const retailLegalFooter = Boolean(
    data.fssaiNumber || (data.dietaryMark && data.dietaryMark !== 'none')
  );
  const retailTopCode = retailCompact
    ? (data.serialNumber || (data.codeType.startsWith('qr-') ? '' : effectiveCodeValue(data))).trim()
    : '';
  const pad = retailCompact ? w * 0.07 : Math.min(3, w * 0.06);
  const padY = retailCompact ? h * (retailLegalFooter ? 0.075 : 0.085) : pad;
  const bestBefore = computeBestBefore(data.mfgDate, data.shelfLifeMonths);
  const mfgFormatted = formatDisplayDate(data.mfgDate);
  const codeImg = await codeImageFor(data, true);
  const genericNet = /^(1\s*(n|pc|pcs|piece|pair)|one)$/i.test((data.netWeight || '').trim());
  const netPart =
    data.netWeight &&
    !(retailCompact && genericNet) &&
    !(data.subtitle || '').includes(data.netWeight)
      ? `Net: ${data.netWeight}`
      : '';
  const meta = (
    retailCompact
      ? [data.mrp ? `MRP Rs. ${data.mrp}` : '', data.subtitle, netPart]
      : [data.subtitle, netPart, data.mrp ? `MRP Rs. ${data.mrp}` : '']
  )
    .filter(Boolean)
    .join(' · ');
  let footerLines: string[] = [];
  if (retailCompact && !retailLegalFooter) {
    const note = (data.footerNote || '').trim();
    const withoutPrice = note.replace(/^MRP(?:\s+Rs\.?)?\s*[\d,.]+\s*(?:·|-)?\s*/i, '').trim();
    const retailNote = withoutPrice || (data.mrp && note.includes(data.mrp) ? '' : note);
    if (retailNote) footerLines = [retailNote];
  } else if (retailCompact && retailLegalFooter) {
    const dates = [
      mfgFormatted ? `Mfg: ${mfgFormatted}` : '',
      bestBefore ? `Exp: ${bestBefore}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const rest = data.fssaiNumber ? `FSSAI: ${data.fssaiNumber}` : '';
    footerLines = [dates, rest].filter(Boolean);
    if (footerLines.length === 0 && data.footerNote) footerLines = [data.footerNote];
  } else {
    const footer =
      [
        mfgFormatted ? `Mfg: ${mfgFormatted}` : '',
        bestBefore ? `Exp: ${bestBefore}` : '',
        data.fssaiNumber ? `FSSAI: ${data.fssaiNumber}` : '',
        data.serialNumber ? `Serial: ${data.serialNumber}` : '',
      ]
        .filter(Boolean)
        .join(' · ') || data.footerNote;
    if (footer) footerLines = [footer];
  }

  // Font sizes are in viewBox units = millimetres. (The old values
  // were point sizes — 6.5/8/10.5 — which rendered as 6.5–10.5mm
  // type and overflowed small labels.)
  const brandSize = retailCompact
    ? w * ((data.brandName || '').length > 15 ? 0.045 : 0.053)
    : Math.min(2.6, w * 0.04);
  const titleSize = retailCompact
    ? w * (retailLegalFooter ? 0.078 : 0.082)
    : Math.min(3.8, w * 0.058);
  const metaSize = retailCompact
    ? w * (retailLegalFooter ? 0.048 : 0.051)
    : Math.min(2.5, w * 0.038);
  const footerSize = retailCompact
    ? w * (retailLegalFooter ? 0.035 : 0.042)
    : Math.min(2.1, w * 0.032);
  const topCodeSize = w * (retailTopCode.length > 9 ? 0.037 : 0.043);
  const markSize = retailCompact ? h * 0.075 : 3.6;

  let fssai = '';
  if (data.dietaryMark !== 'none') {
    const s = markSize;
    const bx = w - pad - s;
    const colour = inkSaver ? '#000000' : data.dietaryMark === 'veg' ? '#15803D' : '#9A3412';
    const inner =
      data.dietaryMark === 'veg'
        ? `<circle cx="${bx + s / 2}" cy="${padY + s / 2}" r="${s * 0.28}" fill="${colour}"/>`
        : `<polygon points="${bx + s / 2},${padY + s * 0.18} ${bx + s * 0.82},${padY + s * 0.82} ${bx + s * 0.18},${padY + s * 0.82}" fill="${colour}"/>`;
    fssai = `<rect x="${bx}" y="${padY}" width="${s}" height="${s}" fill="none" stroke="${colour}" stroke-width="0.3"/>${inner}`;
  }

  const footerH = footerLines.length * footerSize * 1.3;
  const footerTop = h - padY - footerH;
  const codeGap = h * 0.025;
  let codeEl = '';
  if (codeImg && data.codeType.startsWith('qr-')) {
    const qs = Math.min(14, h * 0.42);
    codeEl = `<image href="${codeImg}" x="${w - pad - qs}" y="${footerTop - codeGap - qs}" width="${qs}" height="${qs}"/>`;
  } else if (codeImg) {
    const bcW = retailCompact ? w - pad * 2 : Math.min(w - pad * 2, 46);
    const bcH = retailCompact ? h * (retailLegalFooter ? 0.2 : 0.24) : Math.min(11, h * 0.36);
    codeEl = `<image href="${codeImg}" x="${pad}" y="${footerTop - codeGap - bcH}" width="${bcW}" height="${bcH}" preserveAspectRatio="none"/>`;
  }

  const brandY = padY + brandSize;
  const titleY = brandY + h * 0.035 + titleSize;
  const metaY = titleY + h * 0.025 + metaSize;
  const borderEl = retailCompact
    ? `<rect x="0.18" y="0.18" width="${w - 0.36}" height="${h - 0.36}" rx="${w * 0.035}" fill="none" stroke="${inkSaver ? '#000000' : '#3A3D45'}" stroke-width="0.35"/>`
    : `<rect x="0" y="0" width="${w}" height="${h}" fill="none"/>`;
  const topCodeEl = retailTopCode
    ? `<text x="${w - pad - (data.dietaryMark !== 'none' ? markSize + 1 : 0)}" y="${brandY}" text-anchor="end" font-family="'JetBrains Mono', monospace" font-size="${topCodeSize}" font-weight="500" fill="${secondary}">${escapeXml(retailTopCode)}</text>`
    : '';
  const footerEl = footerLines
    .map(
      (line, i) =>
        `<text x="${pad}" y="${footerTop + footerSize + i * footerSize * 1.3}" font-family="'JetBrains Mono', monospace" font-size="${footerSize}" font-weight="${retailCompact ? 400 : 500}" fill="${secondary}">${escapeXml(line)}</text>`
    )
    .join('\n');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" font-family="Inter, sans-serif">
${borderEl}
<text x="${pad}" y="${brandY}" font-family="${retailCompact && data.typography !== 'mono' ? 'Inter, sans-serif' : "'JetBrains Mono', monospace"}" font-size="${brandSize}" font-weight="600" fill="${retailCompact ? ink : accent}">${escapeXml((data.brandName || '').toUpperCase())}</text>
${topCodeEl}
${fssai}
<text x="${pad}" y="${titleY}" font-size="${titleSize}" font-weight="700" fill="${ink}">${escapeXml(data.title || '')}</text>
${meta ? `<text x="${pad}" y="${metaY}" font-size="${metaSize}" font-weight="${retailCompact ? 500 : 400}" fill="${secondary}">${escapeXml(meta)}</text>` : ''}
${!retailCompact && data.bodyText && h >= 32 ? `<text x="${pad}" y="${metaY + metaSize * 1.5}" font-size="${metaSize}" fill="${ink}">${escapeXml(data.bodyText.replace(/\n/g, ' ').slice(0, 120))}</text>` : ''}
${codeEl}
${footerEl}
</svg>`;
  return svg;
}

export async function exportLabelSvg(preset: SheetPreset, data: LabelData): Promise<void> {
  const svg = await buildLabelSvg(preset, data);
  downloadBlob(new Blob([svg], { type: 'image/svg+xml' }), `Uplyt-${slug(data.title)}-${preset.code}.svg`);
}

/**
 * Standalone HTML label: the same SVG artwork inline, sized in true
 * millimetres with print CSS (@page exactly the label size, no
 * margins), zero external requests — it opens and prints offline in
 * any browser. The xmlns is dropped for the inline copy (the HTML
 * parser supplies the SVG namespace), so the file contains no URLs
 * at all besides any the user typed into the label text itself.
 */
export async function buildLabelHtml(preset: SheetPreset, data: LabelData): Promise<string> {
  const w = preset.labelWidthMm;
  const h = preset.labelHeightMm;
  const svg = (await buildLabelSvg(preset, data)).replace(' xmlns="http://www.w3.org/2000/svg"', '');
  const title = escapeXml(data.title || 'Uplyt label');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} — ${w}×${h}mm label</title>
<style>
  @page { size: ${w}mm ${h}mm; margin: 0; }
  html, body { margin: 0; padding: 0; background: #ffffff; }
  .label { width: ${w}mm; height: ${h}mm; overflow: hidden; background: #ffffff; }
  .label svg { display: block; width: 100%; height: 100%; }
  @media screen {
    body { display: grid; place-items: center; min-height: 100vh; background: #f6f7f9; }
    .label { box-shadow: 0 8px 32px rgba(17, 18, 21, 0.16); }
  }
</style>
</head>
<body>
<div class="label">
${svg}
</div>
</body>
</html>
`;
}
