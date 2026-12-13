// ---------------------------------------------------------------------------
// Kiss-cut export — cut outlines for a plotter (Cricut, Silhouette,
// Brother, LightBurn, …) as SVG + DXF, at true millimetre scale.
//
// ALIGNMENT IS THE WHOLE POINT: the slot positions here MUST match the
// printed PDF exactly, or the blade cuts the wrong place. So there is ONE
// slot-position formula — slotXYForPreset() below — and pdfExporter.ts
// calls it too (its old local slotXY closure was replaced, same numbers).
// The crop-tick geometry is likewise shared: labelCropTicks() is the
// single source for both the PDF's drawCropMarks() and the cut files.
// Registration marks (3 corner circles) are drawn by the PDF when crop
// marks are on, from the same registrationMarks() helper, so the printed
// sheet and the cut file carry identical reference geometry.
//
// Coordinate systems:
//  - SVG: millimetres, origin top-left, Y DOWN — same as the PDF.
//  - DXF: millimetres, origin bottom-left, Y UP (the DXF convention) —
//    every Y is mirrored as (pageHeight - y). Plotters import DXF Y-up;
//    mirroring keeps the cut on the same physical spot as the print.
//  - Calibration offsets are applied to the OUTLINES (exactly as the PDF
//    does) but NOT to the registration marks (exactly as the PDF does),
//    so the mark↔outline geometry is identical in both files.
//  - Cut path = the label edge (die-cut shape, effective radius). Bleed
//    extends artwork past the edge; the blade still cuts at the edge.
//  - Scope: the current sheet, page 1 only — the sheet the Studio shows.
//    Skipped slots (already peeled) get no outline. Multi-page batches
//    export one cut file per printed page via the PDF; this export covers
//    the sheet on screen.
// ---------------------------------------------------------------------------
import {
  effectiveCornerRadiusMm,
  type LabelData,
  type SheetPreset,
} from './sheetPresets';
import type { CalibrationOffset } from './pdfExporter';

export interface KissCutSlot {
  /** Slot index on the sheet (0 = top-left). */
  index: number;
  /** Top-left of the label on the sheet, mm (PDF coordinates). */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Effective corner radius, mm (die-cut override wins over preset). */
  radius: number;
}

export interface KissCutOptions {
  /** Slots already peeled/used on page 1 — no outline for these. */
  skippedSlots?: Set<number>;
  /** Printer calibration offset, mm (same values as the PDF export). */
  calibration?: CalibrationOffset;
  /** Exact label count (last page partial). Defaults to a full sheet. */
  exactQty?: number | null;
  /** Batch rows: one label per row, filled sequentially. Omit for the
   * single-label repeat. */
  batch?: LabelData[];
  /** Trim bleed, mm — only affects the crop-tick offset, never the cut. */
  bleedMm?: number;
}

const fmt = (v: number): string => String(Math.round(v * 1000) / 1000);

/**
 * THE slot-position formula — shared with pdfExporter.ts. Row-major,
 * left-to-right, top-to-bottom; calibration shifts the content exactly
 * as the PDF does. mirrorCol reverses the column (duplex back pages).
 */
export function slotXYForPreset(
  preset: SheetPreset,
  slot: number,
  calibration: CalibrationOffset | undefined,
  mirrorCol = false
): { x: number; y: number } {
  const row = Math.floor(slot / preset.cols);
  const col = mirrorCol ? preset.cols - 1 - (slot % preset.cols) : slot % preset.cols;
  return {
    x: preset.marginLeftMm + col * (preset.labelWidthMm + preset.gapXMm) + (calibration?.xMm ?? 0),
    y: preset.marginTopMm + row * (preset.labelHeightMm + preset.gapYMm) + (calibration?.yMm ?? 0),
  };
}

/** Cut outlines for every active label on page 1 — same set the PDF
 * prints on page 1 (same total-labels rule, same skipped slots). */
export function computeKissCutSlots(
  preset: SheetPreset,
  data: LabelData,
  options: KissCutOptions = {}
): KissCutSlot[] {
  const slotsPerPage = preset.rows * preset.cols;
  const batch = options.batch && options.batch.length > 0 ? options.batch : null;
  const totalLabels = batch ? batch.length : options.exactQty && options.exactQty > 0 ? options.exactQty : slotsPerPage;
  const out: KissCutSlot[] = [];
  for (let slot = 0; slot < slotsPerPage; slot++) {
    if (options.skippedSlots?.has(slot)) continue;
    if (slot >= totalLabels) continue;
    const item = batch ? batch[slot] : data;
    if (!item) continue;
    const { x, y } = slotXYForPreset(preset, slot, options.calibration);
    out.push({
      index: slot,
      x,
      y,
      w: preset.labelWidthMm,
      h: preset.labelHeightMm,
      radius: effectiveCornerRadiusMm(item, preset),
    });
  }
  return out;
}

/**
 * Outline path for one label, in the caller's coordinates (SVG, Y down).
 * One code path for all three die-cut shapes: 'sharp' is radius 0,
 * 'rounded' is the set radius, 'circle' is radius = half the short side
 * (effectiveCornerRadiusMm already returns that) — a stadium on a
 * non-square label, a true circle on a square one, exactly as the
 * on-screen renderer and the PDF draw it.
 */
export function labelOutlinePath(x: number, y: number, w: number, h: number, radius: number): string {
  const r = Math.max(0, Math.min(radius, Math.min(w, h) / 2));
  if (r <= 0.01) return `M ${fmt(x)} ${fmt(y)} H ${fmt(x + w)} V ${fmt(y + h)} H ${fmt(x)} Z`;
  return (
    `M ${fmt(x + r)} ${fmt(y)} ` +
    `H ${fmt(x + w - r)} ` +
    `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + w)} ${fmt(y + r)} ` +
    `V ${fmt(y + h - r)} ` +
    `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + w - r)} ${fmt(y + h)} ` +
    `H ${fmt(x + r)} ` +
    `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x)} ${fmt(y + h - r)} ` +
    `V ${fmt(y + r)} ` +
    `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + r)} ${fmt(y)} Z`
  );
}

/** Corner crop ticks for one label — the EXACT geometry of
 * pdfExporter.drawCropMarks(): 2 mm ticks, just outside the label rect,
 * offset b = max(bleed, 0.5) mm. Returns [x1, y1, x2, y2] line segments. */
export function labelCropTicks(
  x: number,
  y: number,
  w: number,
  h: number,
  bleed: number
): Array<[number, number, number, number]> {
  const t = 2;
  const b = Math.max(bleed, 0.5);
  return [
    [x - b - t, y - b, x - b, y - b],
    [x - b, y - b - t, x - b, y - b],
    [x + w + b, y - b, x + w + b + t, y - b],
    [x + w + b, y - b - t, x + w + b, y - b],
    [x - b - t, y + h + b, x - b, y + h + b],
    [x - b, y + h + b, x - b, y + h + b + t],
    [x + w + b, y + h + b, x + w + b + t, y + h + b],
    [x + w + b, y + h + b, x + w + b, y + h + b + t],
  ];
}

/**
 * Registration marks — 3 corner circles (top-left, top-right,
 * bottom-left), the standard print-then-cut set. Same positions in the
 * PDF (drawn when crop marks are on), the SVG and the DXF, so the
 * plotter can align the printed sheet to the cut file.
 */
export function registrationMarks(preset: SheetPreset): Array<{ cx: number; cy: number; r: number }> {
  const inset = 10;
  const r = 2.5;
  return [
    { cx: inset, cy: inset, r },
    { cx: preset.pageWidthMm - inset, cy: inset, r },
    { cx: inset, cy: preset.pageHeightMm - inset, r },
  ];
}

function effectiveBleed(data: LabelData, options: KissCutOptions): number {
  return options.bleedMm ?? data.bleedMm ?? 0;
}

function fileBase(preset: SheetPreset, data: LabelData): string {
  return `Uplyt-${preset.code}-${data.templateId}-kiss-cut`;
}

/** Full SVG document: one stroke-only outline per label + registration
 * geometry, true mm scale (width/height in mm, viewBox in mm). The CUT
 * group holds only cut paths; the REGISTRATION group holds reference
 * geometry (crop ticks + corner circles) that the plotter must NOT cut
 * as outlines — most cutter software imports each group separately. */
export function buildKissCutSvg(
  preset: SheetPreset,
  data: LabelData,
  options: KissCutOptions = {}
): string {
  const slots = computeKissCutSlots(preset, data, options);
  const bleed = effectiveBleed(data, options);
  const reg = registrationMarks(preset);
  const outlines = slots
    .map((s) => `  <path d="${labelOutlinePath(s.x, s.y, s.w, s.h, s.radius)}"/>`)
    .join('\n');
  const ticks = slots
    .flatMap((s) => labelCropTicks(s.x, s.y, s.w, s.h, bleed))
    .map(([x1, y1, x2, y2]) => `  <line x1="${fmt(x1)}" y1="${fmt(y1)}" x2="${fmt(x2)}" y2="${fmt(y2)}"/>`)
    .join('\n');
  const circles = reg
    .map((m) => `  <circle cx="${fmt(m.cx)}" cy="${fmt(m.cy)}" r="${fmt(m.r)}"/>`)
    .join('\n');
  const cal = options.calibration;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!-- Uplyt kiss-cut layout — ${preset.name} — ${slots.length} label(s) -->
<!-- True millimetre scale: 1 SVG unit = 1 mm, origin top-left (same as the printed PDF). -->
<!-- Calibration offset applied to outlines: X ${cal?.xMm ?? 0} mm, Y ${cal?.yMm ?? 0} mm. -->
<!-- Cut only the CUT group. The REGISTRATION group is reference geometry for plotter alignment — do not cut it. -->
<svg xmlns="http://www.w3.org/2000/svg" width="${fmt(preset.pageWidthMm)}mm" height="${fmt(preset.pageHeightMm)}mm" viewBox="0 0 ${fmt(preset.pageWidthMm)} ${fmt(preset.pageHeightMm)}">
  <g id="cut" fill="none" stroke="#FF0000" stroke-width="0.25">
${outlines}
  </g>
  <g id="registration" fill="none" stroke="#00A000" stroke-width="0.3">
${ticks}
${circles}
  </g>
</svg>
`;
}

// ---------------------------------------------------------------- DXF
// Minimal valid DXF (AC1009 / R11-R12): HEADER ($ACADVER, $INSUNITS=4
// mm, $MEASUREMENT=1 metric) + TABLES (Continuous linetype, CUT + REG
// layers) + ENTITIES. No new dependency — plain text generation.
// Arcs are approximated as polylines (8 segments per 90° corner):
// chord error is 0.019 × radius (0.06 mm at r = 3 mm) and every plotter
// reads plain LWPOLYLINE vertices, where bulge arcs are hit-or-miss.

/** Rounded-rect outline as polyline points (SVG coords, Y down).
 * Corner arcs run 8 segments each; sharp corners are 4 points. */
export function roundedRectPoints(
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): Array<[number, number]> {
  const r = Math.max(0, Math.min(radius, Math.min(w, h) / 2));
  if (r <= 0.01) return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const seg = 8;
  const corners = [
    { cx: x + w - r, cy: y + r, a0: -90 },
    { cx: x + w - r, cy: y + h - r, a0: 0 },
    { cx: x + r, cy: y + h - r, a0: 90 },
    { cx: x + r, cy: y + r, a0: 180 },
  ];
  const pts: Array<[number, number]> = [];
  for (const c of corners) {
    for (let i = 0; i <= seg; i++) {
      const a = ((c.a0 + (90 * i) / seg) * Math.PI) / 180;
      pts.push([c.cx + r * Math.cos(a), c.cy + r * Math.sin(a)]);
    }
  }
  return pts;
}

function dxfPair(code: number, value: string): string {
  return `${String(code).padStart(3, ' ')}\n${value}\n`;
}

export function buildKissCutDxf(
  preset: SheetPreset,
  data: LabelData,
  options: KissCutOptions = {}
): string {
  const slots = computeKissCutSlots(preset, data, options);
  const bleed = effectiveBleed(data, options);
  const reg = registrationMarks(preset);
  const ph = preset.pageHeightMm;
  // DXF Y is up: mirror every Y as (pageHeight - y).
  const my = (y: number): number => ph - y;
  let s = '';
  s += dxfPair(0, 'SECTION') + dxfPair(2, 'HEADER');
  s += dxfPair(9, '$ACADVER') + dxfPair(1, 'AC1009');
  s += dxfPair(9, '$INSUNITS') + dxfPair(70, '4');
  s += dxfPair(9, '$MEASUREMENT') + dxfPair(70, '1');
  s += dxfPair(0, 'ENDSEC');
  s += dxfPair(0, 'SECTION') + dxfPair(2, 'TABLES');
  s += dxfPair(0, 'TABLE') + dxfPair(2, 'LTYPE') + dxfPair(70, '1');
  s += dxfPair(0, 'LTYPE') + dxfPair(2, 'Continuous') + dxfPair(70, '0') + dxfPair(3, 'Solid line') + dxfPair(72, '65') + dxfPair(73, '65') + dxfPair(40, '0.0');
  s += dxfPair(0, 'ENDTAB');
  s += dxfPair(0, 'TABLE') + dxfPair(2, 'LAYER') + dxfPair(70, '2');
  s += dxfPair(0, 'LAYER') + dxfPair(2, 'CUT') + dxfPair(70, '0') + dxfPair(62, '1') + dxfPair(6, 'Continuous');
  s += dxfPair(0, 'LAYER') + dxfPair(2, 'REG') + dxfPair(70, '0') + dxfPair(62, '3') + dxfPair(6, 'Continuous');
  s += dxfPair(0, 'ENDTAB');
  s += dxfPair(0, 'ENDSEC');
  s += dxfPair(0, 'SECTION') + dxfPair(2, 'ENTITIES');
  for (const slot of slots) {
    const pts = roundedRectPoints(slot.x, slot.y, slot.w, slot.h, slot.radius);
    s += dxfPair(0, 'LWPOLYLINE') + dxfPair(8, 'CUT') + dxfPair(90, String(pts.length)) + dxfPair(70, '1');
    for (const [px, py] of pts) s += dxfPair(10, fmt(px)) + dxfPair(20, fmt(my(py)));
  }
  for (const slot of slots) {
    for (const [x1, y1, x2, y2] of labelCropTicks(slot.x, slot.y, slot.w, slot.h, bleed)) {
      s += dxfPair(0, 'LINE') + dxfPair(8, 'REG');
      s += dxfPair(10, fmt(x1)) + dxfPair(20, fmt(my(y1)));
      s += dxfPair(11, fmt(x2)) + dxfPair(21, fmt(my(y2)));
    }
  }
  for (const m of reg) {
    s += dxfPair(0, 'CIRCLE') + dxfPair(8, 'REG');
    s += dxfPair(10, fmt(m.cx)) + dxfPair(20, fmt(my(m.cy))) + dxfPair(40, fmt(m.r));
  }
  s += dxfPair(0, 'ENDSEC') + dxfPair(0, 'EOF');
  return s;
}

function downloadTextFile(filename: string, text: string, mime: string): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Build + download the kiss-cut SVG. Returns the outline count. */
export function exportKissCutSvg(
  preset: SheetPreset,
  data: LabelData,
  options: KissCutOptions = {}
): number {
  const slots = computeKissCutSlots(preset, data, options);
  downloadTextFile(`${fileBase(preset, data)}.svg`, buildKissCutSvg(preset, data, options), 'image/svg+xml');
  return slots.length;
}

/** Build + download the kiss-cut DXF. Returns the outline count. */
export function exportKissCutDxf(
  preset: SheetPreset,
  data: LabelData,
  options: KissCutOptions = {}
): number {
  const slots = computeKissCutSlots(preset, data, options);
  downloadTextFile(`${fileBase(preset, data)}.dxf`, buildKissCutDxf(preset, data, options), 'application/dxf');
  return slots.length;
}
