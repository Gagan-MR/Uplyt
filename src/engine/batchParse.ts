/**
 * batchParse — free-text order parsing + Mix & Match + sample datasets for
 * the CSV Batch Mail-Merge modal. All client-side. The parser accepts
 * arbitrary user text; built-in sample data comes only from Uplyt's own
 * seeded random-sample pools (never any other site's example copy).
 */
import type { LabelData } from './sheetPresets';
import { randomSampleForTemplate } from './randomSamples';

export interface BatchTableRow {
  title: string;
  subtitle: string;
  notes: string;
  warning: string;
  barcode: string;
  qrUrl: string;
  copies: number;
  /**
   * Full parsed row (CSV import only). The table edits only the visible
   * columns; the rest (mrp, net weight, FSSAI, dates, code type, …)
   * rides along here so Apply keeps it instead of dropping it.
   */
  data?: LabelData;
}

export function emptyBatchRow(): BatchTableRow {
  return { title: '', subtitle: '', notes: '', warning: '', barcode: '', qrUrl: '', copies: 1 };
}

/**
 * Free-text order parser. Accepts lines like:
 *   "2x Lemon Pickle Rs 299"      → title "Lemon Pickle", copies 2, MRP 299
 *   "3 · Cotton Shirt · 899"      → title "Cotton Shirt", copies 3, MRP 899
 *   "5x Golden Honey"             → title "Golden Honey", copies 5
 *   "Plain Title"                 → title "Plain Title", copies 1
 * Lines that cannot be parsed into a title are returned as `unparsed`
 * (never silently dropped).
 */
export function parseFreeTextOrders(text: string): {
  rows: BatchTableRow[];
  unparsed: string[];
} {
  const rows: BatchTableRow[] = [];
  const unparsed: string[] = [];
  text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .forEach((line) => {
      // Quantity: leading "2x", "2 x", "3 ·", "3 -", "3x"
      let copies = 1;
      let rest = line;
      const qty = rest.match(/^(\d+)\s*(?:x|×|·|-)\s*/i);
      if (qty) {
        copies = Math.max(1, parseInt(qty[1], 10));
        rest = rest.slice(qty[0].length).trim();
      }
      // MRP: trailing "Rs 299", "₹299", "Rs. 299", "· 899", "- 899"
      let mrp = '';
      const price = rest.match(/(?:Rs\.?|₹)\s*([\d,]+(?:\.\d{1,2})?)\s*$|[\s·\-–]\s*(\d+(?:\.\d{1,2})?)\s*$/);
      if (price) {
        mrp = price[1] || price[2] || '';
        rest = rest.slice(0, price.index ?? rest.length).replace(/[\s·\-–]+$/, '').trim();
      }
      const title = rest.replace(/^(?:Rs\.?|₹)\s*/, '').trim();
      /* A line with no quantity, no price and no separator is not an
         order — it is a stray note. It used to become a title-only row
         ("just some random words…" → a product), so nothing was ever
         shown as unparsed. Require at least one signal (qty, price, or
         a · / - / x separator) before a line becomes a row. */
      const hasSignal = Boolean(qty) || Boolean(price) || /[·\-–×x]/.test(line);
      if (!title || title.length < 2 || /^\d+$/.test(title) || !hasSignal) {
        unparsed.push(line);
        return;
      }
      rows.push({
        title: title.replace(/\s+/g, ' '),
        subtitle: mrp ? `MRP ₹${mrp}` : '',
        notes: '',
        warning: '',
        barcode: '',
        qrUrl: '',
        copies,
      });
    });
  return { rows, unparsed };
}

/** Paste from Excel/Sheets: tab-separated rows, first row may be a header. */
export function parseTsvBatch(text: string): BatchTableRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\r$/, ''))
    .filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  const headerish = /title|product|name/i.test(lines[0]) && /\t/.test(lines[0]);
  const body = headerish ? lines.slice(1) : lines;
  return body.map((line) => {
    const cols = line.split('\t').map((c) => c.trim());
    const copies = Math.max(1, parseInt(cols[6] || '1', 10) || 1);
    return {
      title: cols[0] || '',
      subtitle: cols[1] || '',
      notes: cols[2] || '',
      warning: cols[3] || '',
      barcode: cols[4] || '',
      qrUrl: cols[5] || '',
      copies,
    };
  });
}

/**
 * Mix & Match: pick 2–6 flavours/sizes from the template's sample pool and
 * mix them across one sheet with quantities (evenly, remainder to the
 * first flavours).
 */
export function mixAndMatchRows(
  templateId: string,
  count: number,
  flavours: { title: string; subtitle: string }[]
): BatchTableRow[] {
  if (flavours.length < 2) return [];
  const per = Math.floor(count / flavours.length);
  const remainder = count - per * flavours.length;
  return flavours.map((f, i) => ({
    title: f.title,
    subtitle: f.subtitle,
    notes: '',
    warning: '',
    barcode: '',
    qrUrl: '',
    copies: per + (i < remainder ? 1 : 0),
  }));
}

/** Sample datasets — generic rows from Uplyt's own pools (valid codes). */
export function sampleDatasetRows(
  kind: 'bakery' | 'candle' | 'retail',
  templateId: string,
  base: LabelData
): BatchTableRow[] {
  const pool: BatchTableRow[] = [];
  const mk = (seed: string, title: string, subtitle: string, notes: string, warning: string) => {
    const s = randomSampleForTemplate(
      { id: `${templateId}-${seed}`, defaultData: base } as unknown as Parameters<typeof randomSampleForTemplate>[0],
      undefined,
      base.language
    );
    pool.push({
      title,
      subtitle,
      notes,
      warning,
      barcode: s.codeValue || '',
      qrUrl: '',
      copies: 1,
    });
  };
  if (kind === 'bakery') {
    mk('b1', 'Lemon Pickle', 'MRP ₹149 · 250 g', 'Lemon, mustard oil, spices', 'Contains mustard');
    mk('b2', 'Garam Masala', 'MRP ₹99 · 100 g', 'Coriander, cumin, pepper', 'May contain traces of nuts');
    mk('b3', 'Golden Honey', 'MRP ₹249 · 500 g', '100% pure honey', 'Not for infants under 12 months');
    mk('b4', 'Mixed Berry Jam', 'MRP ₹129 · 300 g', 'Mixed berries, sugar, pectin', 'Refrigerate after opening');
    mk('b5', 'Herbal Green Tea', 'MRP ₹199 · 100 g', 'Green tea, lemongrass', 'Store in a cool dry place');
  } else if (kind === 'candle') {
    mk('c1', 'Scented Candle', 'MRP ₹349 · 200 g', 'Soy wax, cotton wick', 'Never leave burning unattended');
    mk('c2', 'Lavender Candle', 'MRP ₹299 · 150 g', 'Soy wax, lavender oil', 'Keep away from children');
    mk('c3', 'Sandalwood Candle', 'MRP ₹399 · 250 g', 'Soy wax, sandalwood oil', 'Trim wick to 5 mm before lighting');
    mk('c4', 'Citrus Candle', 'MRP ₹279 · 150 g', 'Soy wax, citrus blend', 'Burn on a heat-safe surface');
  } else {
    mk('r1', 'Everyday Cotton Shirt', 'MRP ₹899 · Size M', '100% cotton', 'Machine wash cold');
    mk('r2', 'Handwoven Scarf', 'MRP ₹499 · 180 cm', 'Handloom cotton', 'Hand wash only');
    mk('r3', 'Ceramic Mug', 'MRP ₹449 · 350 ml', 'Stoneware ceramic', 'Fragile — handle with care');
    mk('r4', 'Jute Tote Bag', 'MRP ₹599 · 40 × 35 cm', 'Natural jute', 'Do not machine wash');
    mk('r5', 'Wooden Coaster Set', 'MRP ₹349 · Set of 4', 'Mango wood', 'Wipe clean with a dry cloth');
  }
  return pool;
}

/** Blank CSV template headers for the current template. */
export const BATCH_CSV_HEADERS =
  'title,subtitle,brandName,codeValue,mrp,netWeight,mfgDate,shelfLifeMonths,fssaiNumber,dietaryMark,codeType,notes,warning,qrUrl,copies';
