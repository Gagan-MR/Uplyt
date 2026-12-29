import { LabelData, StarterTemplate } from './sheetPresets';
import { randomSampleForTemplate } from './randomSamples';

/** Split CSV text into rows of cells, honouring quoted fields and CRLF. */
export function parseCsvRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;
  const pushCell = () => {
    row.push(cell);
    cell = '';
  };
  const pushRow = () => {
    pushCell();
    // Skip fully-empty trailing rows.
    if (row.some((c) => c.trim() !== '')) rows.push(row);
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      pushCell();
    } else if (ch === '\n') {
      pushRow();
    } else if (ch === '\r') {
      // Ignore; \n handles the break.
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length > 0) pushRow();
  return rows;
}

const HEADER_ALIASES: Record<string, keyof LabelData> = {
  title: 'title',
  name: 'title',
  product: 'title',
  productname: 'title',
  subtitle: 'subtitle',
  variant: 'subtitle',
  brand: 'brandName',
  brandname: 'brandName',
  store: 'brandName',
  shop: 'brandName',
  body: 'bodyText',
  bodytext: 'bodyText',
  ingredients: 'bodyText',
  care: 'bodyText',
  backtext: 'backText',
  back: 'backText',
  netweight: 'netWeight',
  net: 'netWeight',
  weight: 'netWeight',
  mrp: 'mrp',
  price: 'mrp',
  mfgdate: 'mfgDate',
  mfg: 'mfgDate',
  manufactureddate: 'mfgDate',
  shelflife: 'shelfLifeMonths',
  shelflifemonths: 'shelfLifeMonths',
  shelflife_months: 'shelfLifeMonths',
  fssai: 'fssaiNumber',
  fssainumber: 'fssaiNumber',
  fssailicense: 'fssaiNumber',
  dietary: 'dietaryMark',
  dietarymark: 'dietaryMark',
  veg: 'dietaryMark',
  codetype: 'codeType',
  code: 'codeValue',
  codevalue: 'codeValue',
  sku: 'codeValue',
  barcode: 'codeValue',
  upipayee: 'upiPayeeName',
  upipayeename: 'upiPayeeName',
  payeename: 'upiPayeeName',
  upiamount: 'upiAmount',
  amount: 'upiAmount',
  whatsapp: 'whatsappMessage',
  whatsappmessage: 'whatsappMessage',
  message: 'whatsappMessage',
  footer: 'footerNote',
  footernote: 'footerNote',
  serial: 'serialNumber',
  serialnumber: 'serialNumber',
  layout: 'layoutStyle',
  layoutstyle: 'layoutStyle',
  stat: 'statValue',
  statvalue: 'statValue',
  statlabel: 'statLabel',
};

const CODE_TYPES: LabelData['codeType'][] = ['none', 'code128', 'ean13', 'upc-a', 'qr-url', 'qr-upi', 'qr-whatsapp', 'qr-wifi'];

function normaliseHeader(h: string): string {
  return h.trim().toLowerCase().replace(/[\s_-]+/g, '');
}

/** Headers that mean "how many labels of this row" (not a field on the label). */
const COUNT_HEADERS = new Set(['count', 'qty', 'copies', 'quantity']);

/** A single row may not ask for more than this many labels. */
export const MAX_COUNT_PER_ROW = 999;

export interface CsvBatchResult {
  rows: LabelData[];
  /** counts[i] is how many labels rows[i] should print (1 when absent/invalid). */
  counts: number[];
  /** Human-readable notes about ignored / clamped Count values (row numbers are 1-based, header is row 1). */
  notes: string[];
}

/** Parse one data row into a LabelData (null when the row carries no known field). */
function parseCsvDataRow(cells: string[], headers: string[], base: LabelData): LabelData | null {
  const item: LabelData = { ...base };
  let hasAny = false;
  headers.forEach((h, i) => {
    const field = HEADER_ALIASES[h];
    if (!field) return;
    const raw = (cells[i] ?? '').trim();
    if (raw === '') return;
    hasAny = true;
    if (field === 'shelfLifeMonths') {
      const n = parseInt(raw, 10);
      if (!Number.isNaN(n)) item.shelfLifeMonths = Math.max(0, n);
    } else if (field === 'dietaryMark') {
      const v = raw.toLowerCase();
      item.dietaryMark = v === 'veg' || v === 'vegetarian' || v === 'green' ? 'veg' : v === 'non-veg' || v === 'nonveg' || v === 'non-vegetarian' || v === 'brown' ? 'non-veg' : 'none';
    } else if (field === 'layoutStyle') {
      const v = raw.toLowerCase().replace(/[\s_-]+/g, '');
      const map: Record<string, LabelData['layoutStyle']> = {
        standard: 'standard',
        ruledgrid: 'ruled-grid',
        centredserif: 'centred-serif',
        scriptrules: 'script-rules',
        colourblock: 'colour-block',
        stamp: 'stamp',
        iconshipping: 'icon-shipping',
        qrscript: 'qr-script',
      };
      if (map[v]) item.layoutStyle = map[v];
    } else if (field === 'codeType') {
      const rawCode = raw.toLowerCase().replace(/[\s_-]+/g, '');
      // Compare hyphen-stripped so 'qr-whatsapp', 'qr_upi', 'UPC-A' all
      // match their CODE_TYPES entry (the old code compared the stripped
      // value against hyphenated entries, so every hyphenated type —
      // qr-url, qr-upi, qr-whatsapp, qr-wifi, upc-a — fell through to
      // 'code128' and a QR label imported as a barcode).
      const found = CODE_TYPES.find((t) => t.replace(/[\s_-]+/g, '') === rawCode);
      item.codeType = found
        ?? (rawCode === 'code128b'
          ? 'code128'
          : rawCode === 'qr'
            ? 'qr-url'
            : 'code128');
    } else {
      (item as unknown as Record<string, string>)[field] = raw;
    }
  });
  return hasAny ? item : null;
}

/**
 * Parse pasted / uploaded CSV into LabelData rows, merged over `base`,
 * plus a per-row label Count (header `count`, also `qty`, `copies`,
 * `quantity`). Count defaults to 1, is clamped to MAX_COUNT_PER_ROW,
 * and invalid values are reported in `notes` instead of failing the
 * whole import. Header row is required; missing columns fall back to
 * the base template. Unknown columns are ignored. Returns empty
 * arrays for empty / header-only input.
 */
export function parseCsvBatchWithCounts(csvText: string, base: LabelData): CsvBatchResult {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) return { rows: [], counts: [], notes: [] };
  const headers = rows[0].map(normaliseHeader);
  const countIdx = headers.findIndex((h) => COUNT_HEADERS.has(h));
  const out: LabelData[] = [];
  const counts: number[] = [];
  const notes: string[] = [];
  rows.slice(1).forEach((cells, rIdx) => {
    const item = parseCsvDataRow(cells, headers, base);
    if (!item) return;
    let count = 1;
    if (countIdx >= 0) {
      const raw = (cells[countIdx] ?? '').trim();
      if (raw !== '') {
        const n = parseInt(raw, 10);
        if (Number.isNaN(n) || n < 1) {
          notes.push(`Row ${rIdx + 2}: Count "${raw}" is not a valid number — used 1.`);
        } else if (n > MAX_COUNT_PER_ROW) {
          count = MAX_COUNT_PER_ROW;
          notes.push(`Row ${rIdx + 2}: Count clamped to ${MAX_COUNT_PER_ROW}.`);
        } else {
          count = n;
        }
      }
    }
    out.push(item);
    counts.push(count);
  });
  return { rows: out, counts, notes };
}

/**
 * Parse pasted / uploaded CSV into LabelData rows, merged over `base`.
 * Header row is required; missing columns fall back to the base template.
 * Unknown columns are ignored. Returns [] for empty / header-only input.
 * (Counts are dropped here — use parseCsvBatchWithCounts when the
 * per-row Count matters, e.g. the Batch modal.)
 */
export function parseCsvBatch(csvText: string, base: LabelData): LabelData[] {
  return parseCsvBatchWithCounts(csvText, base).rows;
}

/** Sequential serial like #0001, #0002 … (prefix + zero-padded number). */
export function formatSerial(prefix: string, start: number, index: number, width = 4): string {
  return `${prefix}${String(start + index).padStart(width, '0')}`;
}

/** Attach sequential serialNumbers to batch rows (does not overwrite codeValue). */
export function applySerialization(rows: LabelData[], enabled: boolean, prefix: string, start: number): LabelData[] {
  if (!enabled) return rows;
  return rows.map((r, i) => ({ ...r, serialNumber: formatSerial(prefix, start, i) }));
}

// Sample Mfg dates are relative to today so the downloaded sample never
// looks stale; computed once per page load.
const SAMPLE_MFG_DATE = (() => {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
})();

export const SAMPLE_CSV = `title,subtitle,brandName,codeValue,mrp,netWeight,mfgDate,shelfLifeMonths,fssaiNumber,dietaryMark,codeType
Lemon Pickle,100% Preservative Free,THE PICKLE PANTRY,8901234560013,299,250g,${SAMPLE_MFG_DATE},6,21524088001234,veg,ean13
Roasted Almond Butter,No added sugar,PANTRY NO. 5,8901234560020,299,250g,${SAMPLE_MFG_DATE},6,21524088001234,veg,ean13
Sourdough Country Loaf,Baked fresh today,THE BAKEHOUSE CO.,,180,500g,${SAMPLE_MFG_DATE},1,21524088001234,veg,none`;

/** Example Count values used by the sample CSVs (12 + 6 + 24 = 42 labels). */
export const SAMPLE_COUNTS = [12, 6, 24];

function csvEscape(v: string): string {
  const flat = v.replace(/\r?\n/g, ' | ');
  return flat.includes(',') || flat.includes('"') ? `"${flat.replace(/"/g, '""')}"` : flat;
}

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'label';
}

export interface SampleCsv {
  filename: string;
  csv: string;
  columns: string[];
}

/**
 * A sample CSV for one label template, for bulk printing: the columns
 * come from the template's own fields (an FSSAI food label gets
 * mrp / netWeight / mfgDate / shelfLifeMonths / fssaiNumber /
 * dietaryMark; a shipping label gets its address + AWB code; a QR
 * label gets its code + UPI / WhatsApp / Wi-Fi fields), plus a
 * `count` column. 3 realistic example rows, drawn from the template's
 * own seeded sample pool, with Counts 12 / 6 / 24. Templates with no
 * specific fields fall back to the generic SAMPLE_CSV with a Count
 * column added. The output round-trips through parseCsvBatchWithCounts.
 */
export function sampleCsvForTemplate(template: StarterTemplate, base: LabelData): SampleCsv {
  const filename = `Uplyt-sample-${slugify(template.id)}.csv`;
  const d = base;
  const cols: string[] = ['title', 'brandName'];
  if (d.subtitle) cols.push('subtitle');
  if (d.bodyText) cols.push('bodyText');
  if (d.netWeight) cols.push('netWeight');
  if (d.mrp) cols.push('mrp');
  if (d.mfgDate) cols.push('mfgDate');
  if (d.shelfLifeMonths > 0) cols.push('shelfLifeMonths');
  if (d.fssaiNumber) cols.push('fssaiNumber');
  if (d.dietaryMark && d.dietaryMark !== 'none') cols.push('dietaryMark');
  if (d.codeType && d.codeType !== 'none' && d.codeType !== 'qr-wifi') cols.push('codeValue');
  if (d.codeType && d.codeType !== 'none') cols.push('codeType');
  if (d.codeType === 'qr-upi') cols.push('upiPayeeName', 'upiAmount');
  if (d.codeType === 'qr-whatsapp') cols.push('whatsappMessage');
  if (d.codeType === 'qr-wifi') cols.push('wifiSsid', 'wifiPassword');
  cols.push('count');

  const SPECIFIC = new Set([
    'bodyText', 'netWeight', 'mrp', 'mfgDate', 'shelfLifeMonths', 'fssaiNumber',
    'dietaryMark', 'codeValue', 'codeType', 'upiPayeeName', 'upiAmount',
    'whatsappMessage', 'wifiSsid', 'wifiPassword',
  ]);
  if (!cols.some((c) => SPECIFIC.has(c))) {
    // Generic fallback: the one shared sample, with a Count column.
    const lines = SAMPLE_CSV.split('\n');
    const header = `${lines[0]},count`;
    const body = lines.slice(1).map((l, i) => `${l},${SAMPLE_COUNTS[i] ?? 1}`);
    return { filename, csv: [header, ...body].join('\n'), columns: [...lines[0].split(','), 'count'] };
  }

  const lines = [cols.join(',')];
  [101, 202, 303].forEach((seed, i) => {
    const s = randomSampleForTemplate(template, seed, d.language);
    const vals = cols.map((c) => {
      if (c === 'count') return String(SAMPLE_COUNTS[i] ?? 1);
      if (c === 'shelfLifeMonths') return String(s.shelfLifeMonths ?? d.shelfLifeMonths ?? 0);
      if (c === 'dietaryMark') return d.dietaryMark ?? 'none';
      if (c === 'codeType') return d.codeType ?? 'none';
      const v = (s as unknown as Record<string, unknown>)[c];
      return v == null ? '' : String(v);
    });
    lines.push(vals.map(csvEscape).join(','));
  });
  return { filename, csv: lines.join('\n'), columns: cols };
}
