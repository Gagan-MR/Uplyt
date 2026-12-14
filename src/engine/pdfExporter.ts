import { jsPDF } from 'jspdf';
import {
  LabelData,
  SheetPreset,
  careSymbolsText,
  computeBestBefore,
  effectiveCodeValue,
  effectiveCornerRadiusMm,
  formatDisplayDate,
} from './sheetPresets';
import {
  buildSmartQrPayload,
  generateBarcodeDataUrlWithSize,
  generateQrDataUrl,
} from './barcodeVector';
import {
  labelCropTicks,
  registrationMarks,
  slotXYForPreset,
} from './kissCutExport';
import {
  SAFETY_ICONS,
  SAFETY_ICON_MIN_HEIGHT_MM,
  languageDef,
  paletteColor,
} from './labelExtras';
import type { LabelLanguage } from './labelExtras';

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
  /** Draw the 3 plotter registration circles (kiss-cut alignment). Only
   * when kiss cut is on — crop marks alone must not add them. */
  registrationMarks?: boolean;
  /** Exact label count: the sheet + PDF contain exactly this many labels
   * (last page partial, remaining slots empty — never duplicates). */
  exactQty?: number;
  /** Print/export only the first row of labels (test-row print). */
  rowOnly?: boolean;
  /** Removed slots, keyed `${page}:${slot}` — no design prints there on any page. */
  removedSlots?: Set<string>;
  /** Slots filled with the current design, keyed `${page}:${slot}` (batch pages that ran out of rows). */
  addedSlots?: Set<string>;
  /** Total sheet pages in the Studio (base sheet + batch pages + added sheets) — the PDF prints at least this many pages. */
  pageCount?: number;
}

interface CodeImage {
  img: string;
  /** Natural pixel size of the image (barcode aspect) — QR is 240×240. */
  width: number;
  height: number;
}

// ---------------------------------------------------------------- Indic fonts
// jsPDF's built-ins (Helvetica/Times/Courier) CANNOT render Devanagari,
// Tamil, Bengali, Gujarati or Kannada — they come out as boxes. The OFL
// Noto Sans TTFs are stored in public/fonts/ as base64 text (.ttf.b64)
// and embedded at export time, lazy, only the font(s) the label's language
// needs — never in the main bundle. Base64 text (not raw .ttf) because the
// repo is pushed through a UTF-8-only connector: binary files cannot go
// through it, and a CDN fetch would break offline export. Same-origin fetch
// keeps the local-first promise. Honest limit: jsPDF renders the font's
// glyphs but has no shaping engine, so Indic conjuncts/matras may not join
// as perfectly as in the browser.
const fontBase64Cache = new Map<string, string>();

async function fetchFontBase64(file: string): Promise<string | null> {
  const hit = fontBase64Cache.get(file);
  if (hit) return hit;
  try {
    const res = await fetch(`/fonts/${file}.b64`);
    if (!res.ok) return null;
    const b64 = (await res.text()).trim();
    if (!b64) return null;
    fontBase64Cache.set(file, b64);
    return b64;
  } catch {
    return null;
  }
}

/** Register the Noto font for a language on this doc; returns the jsPDF
 * font name ('' when English or the font could not be loaded). */
export async function ensureIndicFont(doc: jsPDF, language: LabelLanguage | undefined): Promise<string> {
  const def = languageDef(language);
  if (!def.pdfFontFile) return '';
  const base = def.pdfFontFile.replace('-Regular.ttf', '');
  const reg = await fetchFontBase64(def.pdfFontFile);
  if (!reg) return '';
  try {
    doc.addFileToVFS(def.pdfFontFile, reg);
    doc.addFont(def.pdfFontFile, def.pdfFontName, 'normal');
    const boldFile = `${base}-Bold.ttf`;
    const bold = await fetchFontBase64(boldFile);
    if (bold) {
      doc.addFileToVFS(boldFile, bold);
      doc.addFont(boldFile, def.pdfFontName, 'bold');
    }
    return def.pdfFontName;
  } catch {
    return '';
  }
}

// ------------------------------------------------------- script display fonts
// The three Google script fonts (OFL) for the Dawning / Great Vibes / Send
// Flowers typography options — all three are 400-only, so there is no bold
// file. Stored as base64 .ttf.b64 in public/fonts/ (same UTF-8-only reason
// as the Noto fonts) and embedded lazily, only when the label's typography
// picks one. Returns the jsPDF font name ('' on failure — the caller falls
// back to the built-in title font, never a broken PDF).
const SCRIPT_FONT_DEFS = {
  dawning: { file: 'DawningofaNewDay-Regular.ttf', name: 'DawningofaNewDay' },
  'great-vibes': { file: 'GreatVibes-Regular.ttf', name: 'GreatVibes' },
  'send-flowers': { file: 'SendFlowers-Regular.ttf', name: 'SendFlowers' },
} as const;

/** Register the script font for a typography option on this doc. */
export async function ensureScriptFont(doc: jsPDF, typography: LabelData['typography']): Promise<string> {
  if (!typography || !(typography in SCRIPT_FONT_DEFS)) return '';
  const def = SCRIPT_FONT_DEFS[typography as keyof typeof SCRIPT_FONT_DEFS];
  const b64 = await fetchFontBase64(def.file);
  if (!b64) return '';
  try {
    doc.addFileToVFS(def.file, b64);
    doc.addFont(def.file, def.name, 'normal');
    return def.name;
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------- emblems
/** Draw a studio vector emblem as jsPDF vector shapes (never rasterised). */
export function drawEmblem(
  doc: jsPDF,
  id: string,
  cx: number,
  cy: number,
  size: number,
  color: string
): void {
  doc.setDrawColor(color);
  doc.setTextColor(color);
  doc.setLineWidth(0.4);
  const r = size / 2;
  if (id === 'botanical') {
    // Sprout: stem with two leaves.
    doc.line(cx, cy + r, cx, cy - r * 0.4);
    doc.ellipse(cx - r * 0.45, cy - r * 0.3, r * 0.45, r * 0.25);
    doc.ellipse(cx + r * 0.45, cy - r * 0.5, r * 0.4, r * 0.22);
  } else if (id === 'candle-glow') {
    // Flame: teardrop outline (pointed tip, round base) + inner flame dot.
    doc.line(cx, cy - r, cx - r * 0.55, cy + r * 0.35);
    doc.line(cx, cy - r, cx + r * 0.55, cy + r * 0.35);
    doc.ellipse(cx, cy + r * 0.35, r * 0.55, r * 0.4);
    doc.circle(cx, cy + r * 0.15, r * 0.22, 'F');
  } else if (id === 'wax-crest') {
    // Stamp: handle on top, flat base below.
    doc.rect(cx - r * 0.22, cy - r, r * 0.44, r * 0.55);
    doc.line(cx - r * 0.45, cy - r * 0.45, cx + r * 0.45, cy - r * 0.45);
    doc.rect(cx - r * 0.85, cy + r * 0.15, r * 1.7, r * 0.7);
    doc.line(cx - r * 0.45, cy + r * 0.5, cx + r * 0.45, cy + r * 0.5);
  } else if (id === 'atelier-mark') {
    // PenTool: pen nib — pointed tip, side edges, centre hole.
    doc.line(cx, cy + r, cx - r * 0.6, cy - r * 0.1);
    doc.line(cx, cy + r, cx + r * 0.6, cy - r * 0.1);
    doc.line(cx - r * 0.6, cy - r * 0.1, cx - r * 0.35, cy - r * 0.7);
    doc.line(cx + r * 0.6, cy - r * 0.1, cx + r * 0.35, cy - r * 0.7);
    doc.line(cx - r * 0.35, cy - r * 0.7, cx + r * 0.35, cy - r * 0.7);
    doc.circle(cx, cy - r * 0.15, r * 0.18, 'D');
  }
}

// ---------------------------------------------------------------- safety icons
/** Which safety icons are drawn as true PDF vectors vs text badges.
 * Every icon now has a vector drawing matching its Lucide concept
 * (scissors, flame, clock, droplets, flask, square, ban, alert
 * triangle, heart, leaf, badge-check, recycle) — the text badge below
 * remains only as the fallback for an unknown id. Veg / Non-Veg keep
 * the hand-drawn FSSAI mark geometry. */
export const SAFETY_ICON_PDF_MODE: Record<string, 'vector' | 'badge'> = {
  veg: 'vector',
  'non-veg': 'vector',
  trim: 'vector',
  'flame-safe': 'vector',
  'max-4h': 'vector',
  'hand-wash': 'vector',
  'no-bleach': 'vector',
  'dry-flat': 'vector',
  'no-dryer': 'vector',
  allergen: 'vector',
  handmade: 'vector',
  plant: 'vector',
  'cruelty-free': 'vector',
  recycle: 'vector',
};

/** Draw one safety icon (vector shape or small text badge) at (x, yTop),
 * size mm. Returns the width used. */
function drawSafetyIcon(doc: jsPDF, id: string, x: number, yTop: number, size: number, color: string): number {
  const def = SAFETY_ICONS.find((i) => i.id === id);
  const short = def?.short || id.toUpperCase();
  doc.setDrawColor(color);
  doc.setTextColor(color);
  doc.setLineWidth(0.3);
  const cx = x + size / 2;
  const cy = yTop + size / 2;
  if (SAFETY_ICON_PDF_MODE[id] === 'vector') {
    switch (id) {
      case 'veg':
        doc.rect(x, yTop, size, size);
        doc.circle(cx, cy, size * 0.28, 'F');
        break;
      case 'non-veg':
        doc.rect(x, yTop, size, size);
        doc.triangle(cx, yTop + size * 0.18, x + size * 0.78, yTop + size * 0.82, x + size * 0.22, yTop + size * 0.82, 'F');
        break;
      case 'trim':
        // Scissors: two finger rings + crossing blades.
        doc.circle(x + size * 0.22, yTop + size * 0.22, size * 0.13, 'D');
        doc.circle(x + size * 0.22, yTop + size * 0.78, size * 0.13, 'D');
        doc.line(x + size * 0.32, yTop + size * 0.3, x + size * 0.9, yTop + size * 0.85);
        doc.line(x + size * 0.32, yTop + size * 0.7, x + size * 0.9, yTop + size * 0.15);
        break;
      case 'flame-safe':
        // Flame: teardrop outline (pointed tip, round base).
        doc.line(cx, yTop + size * 0.08, x + size * 0.18, yTop + size * 0.65);
        doc.line(cx, yTop + size * 0.08, x + size * 0.82, yTop + size * 0.65);
        doc.ellipse(cx, yTop + size * 0.65, size * 0.32, size * 0.22);
        break;
      case 'hand-wash':
        // Droplets: two teardrops side by side.
        doc.circle(x + size * 0.3, yTop + size * 0.62, size * 0.17, 'D');
        doc.line(x + size * 0.3, yTop + size * 0.18, x + size * 0.15, yTop + size * 0.55);
        doc.line(x + size * 0.3, yTop + size * 0.18, x + size * 0.45, yTop + size * 0.55);
        doc.circle(x + size * 0.72, yTop + size * 0.62, size * 0.17, 'D');
        doc.line(x + size * 0.72, yTop + size * 0.18, x + size * 0.57, yTop + size * 0.55);
        doc.line(x + size * 0.72, yTop + size * 0.18, x + size * 0.87, yTop + size * 0.55);
        break;
      case 'max-4h':
        doc.circle(cx, cy, size * 0.45, 'D');
        doc.line(cx, cy, cx, yTop + size * 0.2);
        doc.line(cx, cy, cx + size * 0.25, cy + size * 0.15);
        break;
      case 'no-bleach':
        // FlaskConical: conical flask — neck, sloping sides, flat base.
        doc.line(cx - size * 0.14, yTop + size * 0.12, cx - size * 0.14, yTop + size * 0.35);
        doc.line(cx + size * 0.14, yTop + size * 0.12, cx + size * 0.14, yTop + size * 0.35);
        doc.line(cx - size * 0.14, yTop + size * 0.35, x + size * 0.12, yTop + size * 0.88);
        doc.line(cx + size * 0.14, yTop + size * 0.35, x + size * 0.88, yTop + size * 0.88);
        doc.line(x + size * 0.12, yTop + size * 0.88, x + size * 0.88, yTop + size * 0.88);
        doc.line(x + size * 0.2, yTop + size * 0.62, x + size * 0.8, yTop + size * 0.62);
        break;
      case 'dry-flat':
        // Square: plain square outline (Lucide Square).
        doc.rect(x, yTop, size, size);
        break;
      case 'no-dryer':
        // Ban: circle with a diagonal slash.
        doc.circle(cx, cy, size * 0.45, 'D');
        doc.line(x + size * 0.18, yTop + size * 0.18, x + size * 0.82, yTop + size * 0.82);
        break;
      case 'handmade':
        // Heart: two lobes + point at the bottom.
        doc.circle(x + size * 0.32, yTop + size * 0.36, size * 0.19, 'D');
        doc.circle(x + size * 0.68, yTop + size * 0.36, size * 0.19, 'D');
        doc.line(x + size * 0.15, yTop + size * 0.45, cx, yTop + size * 0.9);
        doc.line(x + size * 0.85, yTop + size * 0.45, cx, yTop + size * 0.9);
        break;
      case 'plant':
        // Leaf: pointed oval + stem.
        doc.ellipse(cx, cy - size * 0.05, size * 0.3, size * 0.2);
        doc.line(cx, cy + size * 0.15, cx, yTop + size * 0.9);
        doc.line(cx, cy + size * 0.05, x + size * 0.82, yTop + size * 0.3);
        break;
      case 'allergen':
        doc.triangle(cx, yTop + size * 0.1, x + size * 0.9, yTop + size * 0.9, x + size * 0.1, yTop + size * 0.9, 'D');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6);
        doc.text('!', cx - 0.4, cy + size * 0.25);
        break;
      case 'cruelty-free':
        doc.circle(cx, cy, size * 0.45, 'D');
        doc.line(x + size * 0.25, cy, cx - size * 0.05, cy + size * 0.2);
        doc.line(cx - size * 0.05, cy + size * 0.2, x + size * 0.8, yTop + size * 0.2);
        break;
      case 'recycle':
        // Recycle: three chasing arrows around a triangle.
        doc.line(cx, yTop + size * 0.12, x + size * 0.82, yTop + size * 0.78);
        doc.line(x + size * 0.82, yTop + size * 0.78, x + size * 0.68, yTop + size * 0.72);
        doc.line(x + size * 0.82, yTop + size * 0.78, x + size * 0.82, yTop + size * 0.62);
        doc.line(x + size * 0.78, yTop + size * 0.88, x + size * 0.22, yTop + size * 0.88);
        doc.line(x + size * 0.22, yTop + size * 0.88, x + size * 0.32, yTop + size * 0.74);
        doc.line(x + size * 0.22, yTop + size * 0.88, x + size * 0.38, yTop + size * 0.88);
        doc.line(x + size * 0.18, yTop + size * 0.78, cx, yTop + size * 0.12);
        doc.line(cx, yTop + size * 0.12, x + size * 0.14, yTop + size * 0.22);
        doc.line(cx, yTop + size * 0.12, cx + size * 0.14, yTop + size * 0.22);
        break;
      default:
        break;
    }
    return size;
  }
  // Text badge: short label in a thin box.
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(4.5);
  const tw = doc.getTextWidth(short) + 1.6;
  doc.setLineDashPattern([], 0);
  doc.rect(x, yTop + 0.6, tw, size - 1.2);
  doc.text(short, x + 0.8, yTop + size * 0.62);
  return tw;
}

async function codeImageForItem(item: LabelData, cache: Map<string, CodeImage>): Promise<CodeImage> {
  const ink = item.monochromeThermal || item.inkSaver ? '#000000' : item.textColor || '#111215';
  const value = effectiveCodeValue(item);
  const key = `${item.codeType}|${value}|${item.qrAction || ''}|${item.upiPayeeName}|${item.upiAmount}|${item.whatsappMessage}|${item.whatsappNumber || ''}|${item.instagramHandle || ''}|${item.wifiSsid || ''}|${item.wifiPassword || ''}|${item.wifiAuth || ''}|${ink}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  let out: CodeImage = { img: '', width: 0, height: 0 };
  if (item.codeType === 'code128' || item.codeType === 'ean13' || item.codeType === 'upc-a') {
    const sized = generateBarcodeDataUrlWithSize(
      value,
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

/** Natural size of an uploaded logo (PNG/JPEG data URL) for aspect-fit drawing. */
async function logoImageForItem(item: LabelData): Promise<CodeImage> {
  const url = item.logoDataUrl;
  if (!url) return { img: '', width: 0, height: 0 };
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ img: url, width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({ img: '', width: 0, height: 0 });
    img.src = url;
  });
}

function drawCropMarks(doc: jsPDF, x: number, y: number, w: number, h: number, bleed: number): void {
  // Geometry lives in kissCutExport.labelCropTicks() — the single source
  // for the PDF, the kiss-cut SVG and the DXF, so the printed ticks and
  // the cut file's ticks are the same lines.
  doc.setDrawColor(120, 120, 120);
  doc.setLineWidth(0.15);
  // Four corner ticks, just outside the label rect.
  for (const [x1, y1, x2, y2] of labelCropTicks(x, y, w, h, bleed)) doc.line(x1, y1, x2, y2);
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
  cropMarks: boolean,
  logo?: CodeImage,
  indicFont?: string,
  scriptFont?: string
): void {
  const w = preset.labelWidthMm;
  const h = preset.labelHeightMm;
  const pad = Math.min(4, w * 0.08); // 8% inset, 4mm cap — tracks the screen 10% padding (was 5%/3mm, print read tighter than screen)
  // Effective ink / accent: Ink-Saver forces pure black; a palette
  // override wins over the category accent.
  const inkSaver = item.inkSaver || item.monochromeThermal;
  const inkHex = inkSaver ? '#000000' : item.textColor || '#111215';
  const bestBefore = computeBestBefore(item.mfgDate, item.shelfLifeMonths);
  const mfgFormatted = formatDisplayDate(item.mfgDate);
  // --- Pinterest layout style (V1.1) — jsPDF built-in fonts only:
  // 'times' for serif/script, 'courier' for ruled-grid meta, 'helvetica' else.
  // Typography: Editorial → Times, Mono → Courier, Modern → Helvetica.
  // A script typography (Dawning / Great Vibes / Send Flowers) wins over the
  // layout default so print matches the screen; an embedded Indic font
  // (non-English language) wins for title/body. Script fonts are 400-only,
  // so their style is always 'normal' — never bold/italic (jsPDF has no
  // such variant registered for them).
  const layout = item.layoutStyle || 'standard';
  const titleFont = indicFont
    ? indicFont
    : scriptFont
      ? scriptFont
      : item.typography === 'editorial' || layout === 'script-rules' || layout === 'qr-script' || layout === 'centred-serif'
        ? 'times'
        : item.typography === 'mono'
          ? 'courier'
          : 'helvetica';
  const bodyFont = indicFont ? indicFont : item.typography === 'mono' ? 'courier' : item.typography === 'editorial' ? 'times' : 'helvetica';
  const titleStyle = scriptFont ? 'normal' : layout === 'script-rules' || layout === 'qr-script' ? 'italic' : 'bold';
  const centreAll = item.alignment === 'center' || (layout === 'centred-serif' && item.alignment !== 'left');
  const ruled = layout === 'ruled-grid' || layout === 'script-rules';
  const showStat = (layout === 'ruled-grid' || layout === 'stamp') && Boolean(item.statValue) && h >= 32;
  const accentHex = inkSaver
    ? '#000000'
    : paletteColor(item.palette, item.paletteColor) || item.accentColor || '#FF4D00';
  // Text scale 80–130% (fit loop still prevents overflow).
  const textScale = Math.min(1.3, Math.max(0.8, item.textScale || 1));
  const isQr = item.codeType.startsWith('qr-');
  const isBarcode = item.codeType === 'code128' || item.codeType === 'ean13' || item.codeType === 'upc-a';
  const aspect = w / h;
  // Colour-block: accent band across the top holding brand + title.
  const bandH = layout === 'colour-block' ? pad + 10 : 0;
  const foodLabel =
    item.dietaryMark !== 'none' &&
    (layout === 'ruled-grid' || layout === 'standard' || layout === 'script-rules');
  const availW = w - pad * 2;
  // The icon-shipping strip (red band, 5.5mm + 1mm gap) sits at the top
  // of the label; the stack starts below it. The old code started the
  // stack at the same y as the strip, so the brand printed ON the red
  // band (the FSSAI mark already had this +6.5 offset; the stack never
  // did). The fill made the collision unmissable on tall labels.
  const stripH = layout === 'icon-shipping' ? 6.5 : 0;
  const top = y + bandH + pad + stripH;
  const bottom = y + h - pad;
  const availH = bottom - top;

  // Trim bleed: extend the label background by the bleed (white base;
  // the colour-block band below is extended the same way).
  if (bleedMm > 0) {
    doc.setFillColor('#FFFFFF');
    doc.rect(x - bleedMm, y - bleedMm, w + bleedMm * 2, h + bleedMm * 2, 'F');
  }
  if (bandH > 0) {
    doc.setFillColor(accentHex);
    doc.rect(x - (bleedMm > 0 ? bleedMm : 0), y - (bleedMm > 0 ? bleedMm : 0), w + (bleedMm > 0 ? bleedMm * 2 : 0), bandH, 'F');
  }
  // Full-bleed pattern (Finish): light dots / grid / diagonal / corners,
  // drawn first so text and codes sit on top, never obscured.
  if (item.pattern && item.pattern !== 'none') {
    doc.setDrawColor(225, 225, 225);
    doc.setFillColor(225, 225, 225);
    doc.setLineWidth(0.15);
    if (item.pattern === 'dots') {
      for (let gx = x + 3; gx < x + w - 2; gx += 4) {
        for (let gy = y + 3; gy < y + h - 2; gy += 4) doc.circle(gx, gy, 0.18, 'F');
      }
    } else if (item.pattern === 'grid') {
      for (let gx = x + 4; gx < x + w; gx += 4) doc.line(gx, y, gx, y + h);
      for (let gy = y + 4; gy < y + h; gy += 4) doc.line(x, gy, x + w, gy);
    } else if (item.pattern === 'diagonal') {
      for (let d = -h; d < w; d += 5) doc.line(x + d, y + h, x + d + h, y);
    } else if (item.pattern === 'corners') {
      const cs = [[x + 2.5, y + 2.5], [x + w - 2.5, y + 2.5], [x + 2.5, y + h - 2.5], [x + w - 2.5, y + h - 2.5]];
      cs.forEach(([cx, cy]) => doc.circle(cx, cy, 1.6, 'D'));
    }
  }
  // Diagonal text watermark (Finish): low opacity, across the label.
  if (item.watermark) {
    try {
      doc.setGState(new (doc as unknown as { GState: new (o: object) => unknown }).GState({ opacity: 0.09 }));
    } catch {
      doc.setTextColor(200, 200, 200);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(Math.max(10, w * 0.16));
    doc.text(item.watermark.toUpperCase(), x + w / 2, y + h / 2, { align: 'center', angle: -24 });
    try {
      doc.setGState(new (doc as unknown as { GState: new (o: object) => unknown }).GState({ opacity: 1 }));
    } catch {
      /* no-op */
    }
    doc.setTextColor(inkHex);
  }
  // Border style (Finish): overrides the stamp dashed edge when set.
  // Die-cut shape: rounded/circle labels get roundedRect borders so
  // the PDF outline matches the on-screen die-cut shape.
  const effRadiusMm = effectiveCornerRadiusMm(item, preset);
  const borderRect = (bx: number, by: number, bw: number, bh: number) => {
    if (effRadiusMm > 0.01) doc.roundedRect(bx, by, bw, bh, Math.min(effRadiusMm, Math.min(bw, bh) / 2), Math.min(effRadiusMm, Math.min(bw, bh) / 2));
    else doc.rect(bx, by, bw, bh);
  };
  if (item.borderStyle === 'thin') {
    doc.setDrawColor(accentHex);
    doc.setLineWidth(0.4);
    borderRect(x + 0.4, y + 0.4, w - 0.8, h - 0.8);
  } else if (item.borderStyle === 'double') {
    doc.setDrawColor(accentHex);
    doc.setLineWidth(0.4);
    borderRect(x + 0.4, y + 0.4, w - 0.8, h - 0.8);
    borderRect(x + 1.4, y + 1.4, w - 2.8, h - 2.8);
  } else if (item.borderStyle === 'dashed') {
    doc.setDrawColor(accentHex);
    doc.setLineWidth(0.4);
    doc.setLineDashPattern([1.5, 1.5], 0);
    borderRect(x + 0.5, y + 0.5, w - 1, h - 1);
    doc.setLineDashPattern([], 0);
  } else if (layout === 'stamp') {
    // Stamp: perforated dashed edge in the label's accent.
    doc.setDrawColor(accentHex);
    doc.setLineWidth(0.3);
    doc.setLineDashPattern([1.5, 1.5], 0);
    borderRect(x + 0.5, y + 0.5, w - 1, h - 1);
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
  // Fill scale (see the fill block before the fit loop): type + code
  // sizes are `let` so applyFill can grow them on tall labels and
  // re-measure. At fill 1 these are exactly the old base sizes.
  let fillScale = 1;
  const FILL_MAX = 2.5;
  let qrSize = isQr ? Math.min(aspect >= 1.8 ? 20 : 16, h * 0.45) : 0;
  const qrWide = isQr && aspect >= 1.8;
  let textW = qrWide ? availW - qrSize - 3 : availW;
  let brandSize = (w < 60 ? 6.5 : 8) * textScale;
  let brandLines = measure(
    (item.brandName || '').toUpperCase(),
    brandSize,
    'helvetica',
    'bold',
    textW - (item.dietaryMark !== 'none' ? 6 : 0)
  ).slice(0, 2);
  let titleSize = (w < 60 ? 8 : 10.5) * textScale;
  let titleLines = measure(item.title || '', titleSize, titleFont, titleStyle, textW).slice(0, 2);
  // Colour-block: brand + title live INSIDE the accent band (white text),
  // so they are not part of the distributed stack below it. The band
  // holds brand (1 line) + title (1–2 lines, clamped to fit the band).
  let bandTitleLines =
    bandH > 0
      ? measure(item.title || '', titleSize, titleFont, titleStyle, w - pad * 2).slice(
          0,
          lh(brandSize) + 2 * lh(titleSize) > 10 ? 1 : 2
        )
      : [];
  let bandBrandLines = bandH > 0 ? brandLines.slice(0, 1) : [];
  const metaParts: string[] = [];
  if (item.subtitle) metaParts.push(item.subtitle);
  // Never print the weight twice ("250g · … · Net: 250g").
  if (item.netWeight && !(item.subtitle || '').includes(item.netWeight)) metaParts.push(`Net: ${item.netWeight}`);
  if (item.mrp) metaParts.push(`MRP Rs. ${item.mrp}`);
  let metaSize = (w < 60 ? 6 : 7.5) * textScale;
  let metaLines =
    metaParts.length > 0
      ? measure(metaParts.join(' · '), metaSize, ruled ? 'courier' : bodyFont, 'normal', textW).slice(0, 2)
      : [];
  let bodySize = 6.5 * textScale;
  let bodyLines =
    item.bodyText && h >= 32
      ? measure(item.bodyText.replace(/\n/g, ' '), bodySize, bodyFont, 'normal', textW).slice(0, 3)
      : [];
  // Care symbols row (apparel text picker) — measured like any other block.
  const careText = careSymbolsText(item.careSymbols);
  let careSize = 6 * textScale;
  let careLines = careText ? measure(careText, careSize, bodyFont, 'normal', textW).slice(0, 2) : [];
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
  let footerSize = 5.8 * textScale;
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
    // Logo artwork / studio emblem: drawn at the top of the stack.
    // Fill scales the artwork like the screen does (logo height,
    // emblem size); at fill 1 these are the old fixed caps.
    if (logo && logo.img && logo.width > 0) {
      const maxW = Math.min(20 * fillScale, availW * 0.6);
      const maxH = 6 * fillScale;
      const s = Math.min(maxW / logo.width, maxH / logo.height);
      const lw = logo.width * s;
      const lhgt = logo.height * s;
      blocks.push({
        h: lhgt,
        draw: (yTop) => {
          const fmt = logo.img.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
          doc.addImage(logo.img, fmt, centreAll ? x + (w - lw) / 2 : x + pad, yTop, lw, lhgt);
        },
      });
    } else if (item.emblem) {
      blocks.push({
        h: 7 * fillScale,
        draw: (yTop) => drawEmblem(doc, item.emblem || '', centreAll ? x + w / 2 : x + pad + 3, yTop + 3.5 * fillScale, 6 * fillScale, accentHex),
      });
    }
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
          /* Meta was MEASURED with bodyFont but DRAWN with helvetica — for
             an Indic language the subtitle (घर का बना · 250 ग्राम) came
             out as Latin garbage. Draw with the same font it was
             measured with; the ruled courier face is English-only, so
             Indic always uses bodyFont. */
          drawLines(metaLines, metaSize, indicFont ? bodyFont : ruled ? 'courier' : 'helvetica', 'normal', inkHex, yTop, centreAll),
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
        h: bodyLines.length * lh(bodySize),
        /* Same measure/draw font mismatch as meta: body was measured
           with bodyFont (the Indic font) but drawn with helvetica, so
           Hindi body text came out as Latin garbage. bodyFont is
           helvetica for English Modern anyway, so this is identical
           there and correct for Indic. bodySize also carries the fill
           scale (and the textScale the measure always used — the old
           draw hardcoded 6.5 while the measure used 6.5*textScale). */
        draw: (yTop) => drawLines(bodyLines, bodySize, bodyFont, 'normal', inkHex, yTop, centreAll),
      });
    }
    if (careLines.length > 0) {
      blocks.push({
        h: careLines.length * lh(careSize),
        draw: (yTop) => drawLines(careLines, careSize, bodyFont, 'normal', inkHex, yTop, centreAll),
      });
    }
    // Safety icons (≥38 mm tall only — the same rule as on screen):
    // vector shapes matching the Lucide concepts (text badge only as
    // the fallback for an unknown id).
    const safetyIds = (item.safetyIcons || []).filter((id) => SAFETY_ICONS.some((s) => s.id === id)).slice(0, 4);
    if (h >= SAFETY_ICON_MIN_HEIGHT_MM && safetyIds.length > 0) {
      const iconSize = 4.5;
      blocks.push({
        h: iconSize + 1,
        draw: (yTop) => {
          let ix = centreAll ? x + w / 2 - (safetyIds.length * (iconSize + 1.5)) / 2 : x + pad;
          safetyIds.forEach((id) => {
            ix += drawSafetyIcon(doc, id, ix, yTop + 0.5, iconSize, accentHex) + 1.5;
          });
        },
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
      const qrCaption =
        item.qrCaption ||
        (item.qrAction === 'upi' ? 'Scan to pay via UPI' : item.qrAction === 'whatsapp' ? 'WhatsApp to reorder' : item.qrAction === 'instagram' ? 'Follow on Instagram' : '');
      blocks.push({
        h: qrSize + (qrCaption ? lh(5) : 0),
        draw: (yTop) => {
          const qx = x + (w - qrSize) / 2;
          if (qrForwardFrame()) {
            doc.setDrawColor(qrFrameColor());
            doc.setLineWidth(0.4);
            doc.rect(qx - 1, yTop - 1, qrSize + 2, qrSize + 2);
          }
          doc.addImage(code.img, 'PNG', qx, yTop, qrSize, qrSize);
          if (qrCaption) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(5);
            doc.setTextColor(accentHex);
            doc.text(qrCaption.toUpperCase(), x + w / 2, yTop + qrSize + 2.2, { align: 'center', maxWidth: w - pad * 2 });
          }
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

  // --- Dynamic fill: grow type + codes on tall labels so the stack
  // fills the label instead of pooling all slack above the footer.
  // Same model as the screen --lp-fill (LabelPreview fillCheck):
  // same 2.5 cap, same 0.1 steps, same target — stack + G x 6%-cap
  // gaps = availH. Short labels have no slack, so fill stays 1 and
  // they are byte-identical to before. The band's brand/title are NOT
  // scaled (the band height is fixed); the FRAGILE strip, chip,
  // safety icons and watermark are not scaled either, matching the
  // screen. Growing the font can wrap lines, so the candidate fill is
  // re-measured and backed off 0.1 at a time until the stack + max
  // gaps fits; the fit loop below stays as the safety net.
  const GAP_CAP_MM = h * 0.06;
  {
    const stackOf = (bs: PdfBlock[]): number => bs.reduce((s, b) => s + b.h, 0);
    const blocks0 = buildBlocks();
    const total0 = stackOf(blocks0);
    const gaps0 = Math.max(0, blocks0.length - 1);
    if (total0 + gaps0 * GAP_CAP_MM < availH) {
      // Target fill if the stack grew linearly: the fill where the
      // grown stack + max gaps exactly equals availH. (The screen's
      // availH/(natural+G*cap) form undershoots here because the PDF
      // stack grows superlinearly — wrapping adds lines and the
      // barcode widens — so that form stops at ~1.8 and leaves a
      // ~29mm pooled void. The back-off below re-measures and steps
      // down until the real stack fits, so this is a safe ceiling.)
      const target = (availH - gaps0 * GAP_CAP_MM) / total0;
      let f = Math.min(FILL_MAX, Math.floor(target * 10) / 10);
      const applyFill = (ff: number): void => {
        fillScale = ff;
        // Band text stays at fill 1 (fixed band height).
        const bandF = bandH > 0 ? 1 : ff;
        brandSize = (w < 60 ? 6.5 : 8) * textScale * bandF;
        titleSize = (w < 60 ? 8 : 10.5) * textScale * bandF;
        metaSize = (w < 60 ? 6 : 7.5) * textScale * ff;
        bodySize = 6.5 * textScale * ff;
        careSize = 6 * textScale * ff;
        footerSize = 5.8 * textScale * ff;
        statSize = 15 * ff;
        qrSize = isQr ? Math.min(aspect >= 1.8 ? 20 : 16, h * 0.45) * ff : 0;
        if (qrSize > h * 0.45) qrSize = h * 0.45;
        textW = qrWide ? availW - qrSize - 3 : availW;
        if (isBarcode && code.img && code.width > 0) {
          bcW = layout === 'barcode-bottom' ? availW : Math.min(availW, 46 * ff);
          bcH = bcW * (code.height / code.width);
        }
        brandLines = measure(
          (item.brandName || '').toUpperCase(),
          brandSize,
          'helvetica',
          'bold',
          textW - (item.dietaryMark !== 'none' ? 6 : 0)
        ).slice(0, 2);
        titleLines = measure(item.title || '', titleSize, titleFont, titleStyle, textW).slice(0, 2);
        bandTitleLines =
          bandH > 0
            ? measure(item.title || '', titleSize, titleFont, titleStyle, w - pad * 2).slice(
                0,
                lh(brandSize) + 2 * lh(titleSize) > 10 ? 1 : 2
              )
            : [];
        bandBrandLines = bandH > 0 ? brandLines.slice(0, 1) : [];
        metaLines =
          metaParts.length > 0
            ? measure(metaParts.join(' · '), metaSize, ruled ? 'courier' : bodyFont, 'normal', textW).slice(0, 2)
            : [];
        bodyLines =
          item.bodyText && h >= 32
            ? measure(item.bodyText.replace(/\n/g, ' '), bodySize, bodyFont, 'normal', textW).slice(0, 3)
            : [];
        careLines = careText ? measure(careText, careSize, bodyFont, 'normal', textW).slice(0, 2) : [];
        footerLines = measure(footerParts.join(' · '), footerSize, 'helvetica', 'bold', availW).slice(0, 2);
      };
      let settled = false;
      while (f > 1) {
        applyFill(f);
        const b = buildBlocks();
        if (stackOf(b) + Math.max(0, b.length - 1) * GAP_CAP_MM <= availH) {
          settled = true;
          break;
        }
        f = Math.round((f - 0.1) * 10) / 10;
      }
      if (!settled) applyFill(1);
    }
  }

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

  // --- Distribute: even gaps capped at 6% of the label height, footer
  // pinned at the bottom. The uncapped gap stretched to ~20mm on tall
  // labels and the blocks read as scattered (same defect as the screen
  // space-evenly); leftover slack now pools once above the footer —
  // the same model as the screen .lp-gap spacers. When the slack is
  // small the cap never binds, so short labels are unchanged.
  const total = stackH();
  const gap = blocks.length > 1 ? Math.min(GAP_CAP_MM, Math.max(0.5, (availH - total) / (blocks.length - 1))) : 0;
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
    // The footer is the last block whenever footerLines exist
    // (buildBlocks pushes it last); pin it at the bottom so the pooled
    // slack sits above it instead of floating it mid-label.
    const hasFooter = footerLines.length > 0;
    const lastIdx = blocks.length - 1;
    for (let i = 0; i < blocks.length; i++) {
      if (hasFooter && i === lastIdx) blocks[i].draw(top + availH - blocks[i].h);
      else {
        blocks[i].draw(cy);
        cy += blocks[i].h + gap;
      }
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
  cropMarks: boolean,
  indicFont?: string
): void {
  const w = preset.labelWidthMm;
  const h = preset.labelHeightMm;
  const pad = Math.min(4, w * 0.08); // 8% inset, 4mm cap — tracks the screen 10% padding (was 5%/3mm, print read tighter than screen)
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
    // Indic back text (title/body) must measure AND draw in the embedded
    // font — helvetica turns Devanagari into Latin garbage (same bug as
    // the front meta/body). Noto Sans Indic fonts include Latin glyphs,
    // so brand/footer stay correct under the same font.
    doc.setFont(indicFont || 'helvetica', style);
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
        doc.setFont(indicFont || 'helvetica', 'bold');
        doc.setFontSize(brandSize);
        doc.text(brandLines, x + pad, yTop + brandSize * 0.3528);
      },
    },
    {
      h: titleLines.length * lh(titleSize),
      draw: (yTop) => {
        doc.setTextColor(inkHex);
        doc.setFont(indicFont || 'helvetica', 'bold');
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
        doc.setFont(indicFont || 'helvetica', 'normal');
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
        doc.setFont(indicFont || 'helvetica', 'bold');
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
  // Same 6%-of-height gap cap as the front (see above); footer pinned
  // at the bottom so leftover slack pools above it.
  const gap = blocks.length > 1 ? Math.min(h * 0.06, Math.max(0.5, (availH - total) / (blocks.length - 1))) : 0;
  let cy = top;
  const hasFooter = footerLines.length > 0;
  const lastIdx = blocks.length - 1;
  for (let i = 0; i < blocks.length; i++) {
    if (hasFooter && i === lastIdx) blocks[i].draw(top + availH - blocks[i].h);
    else {
      blocks[i].draw(cy);
      cy += blocks[i].h + gap;
    }
  }
}

export async function exportSheetToPdf(
  preset: SheetPreset,
  data: LabelData,
  skippedSlots: Set<string>,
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
  const exactQty = options.exactQty && options.exactQty > 0 ? options.exactQty : null;
  const rowOnly = Boolean(options.rowOnly);
  // Exact qty: total labels capped at exactQty (last page partial).
  const totalLabels = rowOnly ? preset.cols : batch ? batch.length : exactQty || slotsPerPage;
  const batchPages = batch ? Math.ceil(batch.length / slotsPerPage) : 0;
  const basePages = rowOnly ? 1 : Math.max(1, Math.ceil(totalLabels / slotsPerPage));
  // Exact qty is a hard cap on labels: it governs the page count, so an
  // added sheet never prints blank pages under a qty cap.
  const totalPages = rowOnly ? 1 : exactQty && !batch ? Math.ceil(exactQty / slotsPerPage) : Math.max(basePages, options.pageCount ?? 1);
  // Stop drawing once the requested label count is reached (exact qty /
  // test row). A batch's own length needs no cap — resolveItem below
  // returns null past the last row.
  const cap = rowOnly ? preset.cols : !batch ? exactQty : null;
  // Per-slot resolution — the SAME rule as the Studio's itemForSlot, so
  // what prints matches the screen: batch rows on batch pages, the
  // current design on manually added sheets, nothing on removed slots.
  const resolveItem = (page: number, slot: number): LabelData | null => {
    const key = `${page}:${slot}`;
    if (options.removedSlots?.has(key)) return null;
    if (options.addedSlots?.has(key)) return data;
    if (batch) {
      const g = page * slotsPerPage + slot;
      if (g < batch.length) return batch[g];
      if (page < batchPages) return null;
      return data; // manually added sheet: filled with the current design
    }
    return data;
  };
  const bleedMm = options.bleedMm ?? data.bleedMm ?? (options.duplex ? 2 : 0);
  const cropMarks = options.cropMarks ?? data.cropMarks ?? showCutGuides;
  const cache = new Map<string, CodeImage>();
  // Indic font: lazy-load once per export (only the label's language).
  const indicFont = await ensureIndicFont(doc, data.language);
  // Script display font: lazy-load once per export (only when the label's
  // typography picks one). '' when unset or unloadable — drawLabel falls
  // back to the built-in title font.
  const scriptFont = await ensureScriptFont(doc, data.typography);
  const logo = await logoImageForItem(data);

  // THE slot formula, shared with the kiss-cut SVG/DXF (kissCutExport).
  // One formula, one truth — the blade must cut where the ink is.
  const slotXY = (slot: number, mirrorCol: boolean) => slotXYForPreset(preset, slot, calibration, mirrorCol);

  for (let page = 0; page < totalPages; page++) {
    if (page > 0) doc.addPage();
    // Front page
    for (let slot = 0; slot < slotsPerPage; slot++) {
      if (skippedSlots.has(`${page}:${slot}`)) continue;
      // Exact qty / test row: stop after the requested labels.
      if (cap && page * slotsPerPage + slot >= cap) continue;
      const item = resolveItem(page, slot);
      if (!item) continue;
      const { x, y } = slotXY(slot, false);
      const code = await codeImageForItem(item, cache);
      const itemLogo = item === data ? logo : await logoImageForItem(item);
      const itemFont = item.language && item.language !== data.language ? await ensureIndicFont(doc, item.language) : indicFont;
      const itemScriptFont = item.typography && item.typography !== data.typography ? await ensureScriptFont(doc, item.typography) : scriptFont;
      drawLabel(doc, preset, item, x, y, code, showCutGuides, bleedMm, cropMarks, itemLogo, itemFont, itemScriptFont);
    }
    // Plotter registration marks (3 corner circles) — the SAME positions
    // as the kiss-cut SVG/DXF (kissCutExport.registrationMarks), so the
    // printed sheet aligns to the cut file. Only when kiss cut is on
    // (options.registrationMarks) — crop marks alone must not add them,
    // front pages only (a duplex back is a separate printed side).
    if (options.registrationMarks) {
      doc.setDrawColor(120, 120, 120);
      doc.setLineWidth(0.3);
      for (const m of registrationMarks(preset)) doc.circle(m.cx, m.cy, m.r, 'D');
    }
    // Paired, horizontally-mirrored back page (Flip on Long Edge)
    if (options.duplex) {
      doc.addPage();
      for (let slot = 0; slot < slotsPerPage; slot++) {
        if (skippedSlots.has(`${page}:${slot}`)) continue;
        if (cap && page * slotsPerPage + slot >= cap) continue;
        const item = resolveItem(page, slot);
        if (!item) continue;
        const { x, y } = slotXY(slot, true);
        const itemFont = item.language && item.language !== data.language ? await ensureIndicFont(doc, item.language) : indicFont;
        drawBackLabel(doc, preset, item, x, y, showCutGuides, bleedMm, cropMarks, itemFont);
      }
    }
  }

  doc.save(`Uplyt-${preset.code}-${data.templateId}${options.duplex ? '-duplex' : ''}${rowOnly ? '-test-row' : ''}.pdf`);
}

/** Print only the first row of labels (test-row export). */
export async function exportTestRowPdf(
  preset: SheetPreset,
  data: LabelData,
  skippedSlots: Set<string>,
  calibration: CalibrationOffset,
  showCutGuides = false,
  batch?: LabelData[]
): Promise<void> {
  await exportSheetToPdf(preset, data, skippedSlots, calibration, showCutGuides, { batch, rowOnly: true });
}

/**
 * Low-Ink Alignment Test Grid — 1-page PDF: light grid + crosshairs +
 * 20mm ruler + corner marks, minimal ink, for printer alignment.
 */
export function exportAlignmentTestPdf(preset: SheetPreset): void {
  const orientation = preset.pageWidthMm > preset.pageHeightMm ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: [preset.pageWidthMm, preset.pageHeightMm] });
  const pw = preset.pageWidthMm;
  const ph = preset.pageHeightMm;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('UPLYT ALIGNMENT TEST GRID — LOW INK', 10, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`${preset.name} · Print at 100% / Actual Size · Hold over your sticker sheet against a window.`, 10, 17);
  // Light 10mm grid.
  doc.setDrawColor(220, 220, 220);
  doc.setLineWidth(0.15);
  for (let gx = 10; gx < pw; gx += 10) doc.line(gx, 20, gx, ph - 5);
  for (let gy = 20; gy < ph - 5; gy += 10) doc.line(10, gy, pw - 10, gy);
  // Crosshairs at the label-slot origins.
  doc.setDrawColor(255, 77, 0);
  doc.setLineWidth(0.3);
  for (let r = 0; r < preset.rows; r++) {
    for (let c = 0; c < preset.cols; c++) {
      const cx = preset.marginLeftMm + c * (preset.labelWidthMm + preset.gapXMm);
      const cy = preset.marginTopMm + r * (preset.labelHeightMm + preset.gapYMm);
      doc.line(cx - 3, cy, cx + 3, cy);
      doc.line(cx, cy - 3, cx, cy + 3);
    }
  }
  // 20mm ruler (bottom-left).
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.4);
  doc.line(10, ph - 12, 30, ph - 12);
  doc.line(10, ph - 13.5, 10, ph - 10.5);
  doc.line(30, ph - 13.5, 30, ph - 10.5);
  doc.setFontSize(7);
  doc.text('20.0 mm', 10, ph - 15);
  // Corner marks.
  doc.setDrawColor(120, 120, 120);
  doc.setLineWidth(0.3);
  const cm = 5;
  doc.line(5, 5, 5 + cm, 5);
  doc.line(5, 5, 5, 5 + cm);
  doc.line(pw - 5, 5, pw - 5 - cm, 5);
  doc.line(pw - 5, 5, pw - 5, 5 + cm);
  doc.line(5, ph - 5, 5 + cm, ph - 5);
  doc.line(5, ph - 5, 5, ph - 5 - cm);
  doc.line(pw - 5, ph - 5, pw - 5 - cm, ph - 5);
  doc.line(pw - 5, ph - 5, pw - 5, ph - 5 - cm);
  doc.save(`Uplyt-Alignment-Grid-${preset.code}.pdf`);
}

/** Convenience wrapper: paired front + mirrored back pages, 2 mm bleed + crop marks. */
export async function exportDuplexPdf(
  preset: SheetPreset,
  data: LabelData,
  skippedSlots: Set<string>,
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
