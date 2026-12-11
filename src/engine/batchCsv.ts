import { LabelData } from './sheetPresets';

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
  qty: 'netWeight',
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

/**
 * Parse pasted / uploaded CSV into LabelData rows, merged over `base`.
 * Header row is required; missing columns fall back to the base template.
 * Unknown columns are ignored. Returns [] for empty / header-only input.
 */
export function parseCsvBatch(csvText: string, base: LabelData): LabelData[] {
  const rows = parseCsvRows(csvText);
  if (rows.length < 2) return [];
  const headers = rows[0].map(normaliseHeader);
  const out: LabelData[] = [];
  for (const cells of rows.slice(1)) {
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
        item.codeType = CODE_TYPES.includes(rawCode as LabelData['codeType'])
          ? (rawCode as LabelData['codeType'])
          : rawCode === 'code128b'
            ? 'code128'
            : rawCode === 'qr'
              ? 'qr-url'
              : 'code128';
      } else {
        (item as unknown as Record<string, string>)[field] = raw;
      }
    });
    if (hasAny) out.push(item);
  }
  return out;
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

export const SAMPLE_CSV = `title,subtitle,brandName,codeValue,mrp,netWeight,mfgDate,shelfLifeMonths,fssaiNumber,dietaryMark,codeType
Homestyle Pickle,100% Preservative Free,HOMESTYLE FOODS CO.,8901234560013,299,250g,2026-12-11,6,21524088001234,veg,ean13
Roasted Almond Butter,No added sugar,PANTRY NO. 5,8901234560020,299,250g,2026-12-11,6,21524088001234,veg,ean13
Sourdough Country Loaf,Baked fresh today,THE BAKEHOUSE CO.,,180,500g,2026-12-11,1,21524088001234,veg,none`;
