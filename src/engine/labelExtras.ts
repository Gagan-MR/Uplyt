/**
 * labelExtras — shared definitions for the Studio extras added in the
 * 233 build: safety icons, Indian languages, colour palettes, patterns,
 * emblems, auto-number presets, unit formatting and code validation.
 * No component code lives here (except plain data); rendering lives in
 * SafetyIcons.tsx / Emblems.tsx / LabelPreview / StudioWorkspace /
 * pdfExporter, which all import from this one source of truth.
 */

// ---------------------------------------------------------------- safety icons
export interface SafetyIconDef {
  id: string;
  label: string;
  /** Short badge text used in the PDF (where the icon is drawn as a vector). */
  short: string;
}

export const SAFETY_ICONS: SafetyIconDef[] = [
  { id: 'veg', label: 'Veg', short: 'VEG' },
  { id: 'non-veg', label: 'Non-Veg', short: 'NON-VEG' },
  { id: 'trim', label: 'Trim 1/4"', short: 'TRIM 1/4"' },
  { id: 'flame-safe', label: 'Flame Safe', short: 'FLAME SAFE' },
  { id: 'max-4h', label: 'Max 4h', short: 'MAX 4H' },
  { id: 'hand-wash', label: 'Hand Wash', short: 'HAND WASH' },
  { id: 'no-bleach', label: 'No Bleach', short: 'NO BLEACH' },
  { id: 'dry-flat', label: 'Dry Flat', short: 'DRY FLAT' },
  { id: 'no-dryer', label: 'No Dryer', short: 'NO DRYER' },
  { id: 'allergen', label: 'Allergen', short: 'ALLERGEN' },
  { id: 'handmade', label: 'Handmade', short: 'HANDMADE' },
  { id: 'plant', label: 'Plant', short: 'PLANT' },
  { id: 'cruelty-free', label: 'Cruelty-Free', short: 'CRUELTY-FREE' },
  { id: 'recycle', label: 'Recycle', short: 'RECYCLE' },
];

export const SAFETY_ICON_IDS = SAFETY_ICONS.map((i) => i.id);
export const MAX_SAFETY_ICONS = 4;
/** Safety icons only render on labels at least this tall (mm). */
export const SAFETY_ICON_MIN_HEIGHT_MM = 38;

// ---------------------------------------------------------------- languages
export type LabelLanguage = 'en' | 'hi' | 'mr' | 'gu' | 'ta' | 'bn' | 'kn';

export interface LanguageDef {
  code: LabelLanguage;
  label: string;
  native: string;
  /** CSS font-family token for on-screen preview. */
  fontVar: string;
  /** Google Fonts family (OFL) loaded on screen. */
  googleFont: string;
  /** TTF file under /fonts/ (stored as base64 .ttf.b64) embedded into the PDF (lazy, per language). */
  pdfFontFile: string;
  pdfFontName: string;
  /** Seeded generic samples — title / subtitle / body, never brand copy. */
  samples: { title: string; subtitle: string; body: string }[];
}

export const LANGUAGES: LanguageDef[] = [
  {
    code: 'en',
    label: 'English',
    native: 'English',
    fontVar: 'var(--font-sans)',
    googleFont: 'Inter',
    pdfFontFile: '',
    pdfFontName: '',
    samples: [],
  },
  {
    code: 'hi',
    label: 'Hindi',
    native: 'हिंदी',
    fontVar: 'var(--font-deva)',
    googleFont: 'Noto Sans Devanagari',
    pdfFontFile: 'NotoSansDevanagari-Regular.ttf',
    pdfFontName: 'NotoSansDevanagari',
    samples: [
      { title: 'मिश्रित अचार', subtitle: 'घर का बना · 250 ग्राम', body: 'सामग्री: आम, सरसों का तेल, मसाले। ठंडी, सूखी जगह पर रखें।' },
      { title: 'मसाला चाय', subtitle: 'असम सीटीसी · 250 ग्राम', body: 'सामग्री: असम चाय पत्ती। हवा बंद डिब्बे में रखें।' },
      { title: 'शुद्ध शहद', subtitle: '100% शुद्ध · 500 ग्राम', body: '100% शुद्ध शहद। चीनी नहीं मिलाई गई। ठंडी जगह पर रखें।' },
    ],
  },
  {
    code: 'mr',
    label: 'Marathi',
    native: 'मराठी',
    fontVar: 'var(--font-deva)',
    googleFont: 'Noto Sans Devanagari',
    pdfFontFile: 'NotoSansDevanagari-Regular.ttf',
    pdfFontName: 'NotoSansDevanagari',
    samples: [
      { title: 'मिश्रित लोणचे', subtitle: 'घरगुती · 250 ग्रॅम', body: 'साहित्य: आंबा, मोहरीचे तेल, मसाले. थंड, कोरड्या जागी ठेवा.' },
      { title: 'गरम मसाला', subtitle: 'दगडावर वाटलेला · 100 ग्रॅम', body: 'साहित्य: धने, जिरे, मिरी, वेलची. थंड जागी ठेवा.' },
      { title: 'शुद्ध मध', subtitle: '100% शुद्ध · 500 ग्रॅम', body: '100% शुद्ध मध. साखर नाही. थंड जागी ठेवा.' },
    ],
  },
  {
    code: 'gu',
    label: 'Gujarati',
    native: 'ગુજરાતી',
    fontVar: 'var(--font-guj)',
    googleFont: 'Noto Sans Gujarati',
    pdfFontFile: 'NotoSansGujarati-Regular.ttf',
    pdfFontName: 'NotoSansGujarati',
    samples: [
      { title: 'મિશ્રિત અથાણું', subtitle: 'ઘરે બનાવેલું · 250 ગ્રામ', body: 'સામગ્રી: કેરી, સરસવનું તેલ, મસાલા. ઠંડી, સૂકી જગ્યાએ રાખો.' },
      { title: 'ગરમ મસાલો', subtitle: 'પથ્થર પર વાટેલો · 100 ગ્રામ', body: 'સામગ્રી: ધાણા, જીરું, મરી, એલચી. ઠંડી જગ્યાએ રાખો.' },
      { title: 'શુદ્ધ મધ', subtitle: '100% શુદ્ધ · 500 ગ્રામ', body: '100% શુદ્ધ મધ. ખાંડ નથી. ઠંડી જગ્યાએ રાખો.' },
    ],
  },
  {
    code: 'ta',
    label: 'Tamil',
    native: 'தமிழ்',
    fontVar: 'var(--font-tam)',
    googleFont: 'Noto Sans Tamil',
    pdfFontFile: 'NotoSansTamil-Regular.ttf',
    pdfFontName: 'NotoSansTamil',
    samples: [
      { title: 'கலந்த ஊறுகாய்', subtitle: 'வீட்டில் தயாரித்தது · 250 கி', body: 'பொருட்கள்: மாங்காய், கடுகு எண்ணெய், மசாலா. குளிர்ந்த, உலர்ந்த இடத்தில் வைக்கவும்.' },
      { title: 'கரம் மசாலா', subtitle: 'கல்லில் அரைத்தது · 100 கி', body: 'பொருட்கள்: கொத்தமல்லி, சீரகம், மிளகு, ஏலக்காய். குளிர்ந்த இடத்தில் வைக்கவும்.' },
      { title: 'சுத்தமான தேன்', subtitle: '100% சுத்தம் · 500 கி', body: '100% சுத்தமான தேன். சர்க்கரை இல்லை. குளிர்ந்த இடத்தில் வைக்கவும்.' },
    ],
  },
  {
    code: 'bn',
    label: 'Bengali',
    native: 'বাংলা',
    fontVar: 'var(--font-ben)',
    googleFont: 'Noto Sans Bengali',
    pdfFontFile: 'NotoSansBengali-Regular.ttf',
    pdfFontName: 'NotoSansBengali',
    samples: [
      { title: 'মিশ্র আচার', subtitle: 'বাড়িতে তৈরি · ২৫০ গ্রাম', body: 'উপকরণ: আম, সরষের তেল, মশলা। ঠান্ডা, শুকনো জায়গায় রাখুন।' },
      { title: 'গরম মশলা', subtitle: 'পাথরে বাটা · ১০০ গ্রাম', body: 'উপকরণ: ধনে, জিরে, গোলমরিচ, এলাচ। ঠান্ডা জায়গায় রাখুন।' },
      { title: 'খাঁটি মধু', subtitle: '১০০% খাঁটি · ৫০০ গ্রাম', body: '১০০% খাঁটি মধু। চিনি নেই। ঠান্ডা জায়গায় রাখুন।' },
    ],
  },
  {
    code: 'kn',
    label: 'Kannada',
    native: 'ಕನ್ನಡ',
    fontVar: 'var(--font-kan)',
    googleFont: 'Noto Sans Kannada',
    pdfFontFile: 'NotoSansKannada-Regular.ttf',
    pdfFontName: 'NotoSansKannada',
    samples: [
      { title: 'ಮಿಶ್ರ ಉಪ್ಪಿನಕಾಯಿ', subtitle: 'ಮನೆಯಲ್ಲಿ ತಯಾರಿಸಿದ್ದು · 250 ಗ್ರಾಂ', body: 'ಪದಾರ್ಥಗಳು: ಮಾವಿನಕಾಯಿ, ಸಾಸಿವೆ ಎಣ್ಣೆ, ಮಸಾಲೆ. ತಂಪಾದ, ಒಣ ಸ್ಥಳದಲ್ಲಿ ಇಡಿ.' },
      { title: 'ಗರಂ ಮಸಾಲೆ', subtitle: 'ಕಲ್ಲಿನಲ್ಲಿ ರುಬ್ಬಿದ್ದು · 100 ಗ್ರಾಂ', body: 'ಪದಾರ್ಥಗಳು: ಕೊತ್ತಂಬರಿ, ಜೀರಿಗೆ, ಮೆಣಸು, ಏಲಕ್ಕಿ. ತಂಪಾದ ಸ್ಥಳದಲ್ಲಿ ಇಡಿ.' },
      { title: 'ಶುದ್ಧ ಜೇನುತುಪ್ಪ', subtitle: '100% ಶುದ್ಧ · 500 ಗ್ರಾಂ', body: '100% ಶುದ್ಧ ಜೇನುತುಪ್ಪ. ಸಕ್ಕರೆ ಇಲ್ಲ. ತಂಪಾದ ಸ್ಥಳದಲ್ಲಿ ಇಡಿ.' },
    ],
  },
];

export function languageDef(code: string | undefined): LanguageDef {
  return LANGUAGES.find((l) => l.code === code) || LANGUAGES[0];
}

// ---------------------------------------------------------------- palettes
export interface PaletteDef {
  id: string;
  name: string;
  color: string;
}

export const PALETTES: PaletteDef[] = [
  { id: 'obsidian', name: 'Obsidian Ink', color: '#111215' },
  { id: 'sage', name: 'Botanical Sage', color: '#5F7161' },
  { id: 'espresso', name: 'Espresso & Kraft', color: '#5C4033' },
  { id: 'cobalt', name: 'Cobalt Press', color: '#1D4ED8' },
  { id: 'terracotta', name: 'Terracotta Clay', color: '#B45309' },
  { id: 'blush', name: 'Blush Atelier', color: '#9D174D' },
];

export function paletteColor(id: string | undefined, custom: string | undefined): string | undefined {
  if (id === 'custom' && custom) return custom;
  return PALETTES.find((p) => p.id === id)?.color;
}

// ---------------------------------------------------------------- patterns / borders
export type LabelPattern = 'none' | 'dots' | 'grid' | 'diagonal' | 'corners';
export const PATTERNS: { id: LabelPattern; name: string }[] = [
  { id: 'none', name: 'None' },
  { id: 'dots', name: 'Micro Dots' },
  { id: 'grid', name: 'Fine Grid' },
  { id: 'diagonal', name: 'Diagonal' },
  { id: 'corners', name: 'Corners' },
];

export type BorderStyle = 'none' | 'thin' | 'double' | 'dashed';
export const BORDER_STYLES: { id: BorderStyle; name: string }[] = [
  { id: 'none', name: 'None' },
  { id: 'thin', name: 'Thin' },
  { id: 'double', name: 'Double' },
  { id: 'dashed', name: 'Dashed' },
];

// ---------------------------------------------------------------- emblems
export type EmblemId = '' | 'botanical' | 'candle-glow' | 'wax-crest' | 'atelier-mark';
export const EMBLEMS: { id: EmblemId; name: string; blurb: string }[] = [
  { id: 'botanical', name: 'Botanical', blurb: 'A small leaf sprig — food, soap & skincare.' },
  { id: 'candle-glow', name: 'Candle Glow', blurb: 'A flame in a jar — candles & home fragrance.' },
  { id: 'wax-crest', name: 'Wax Crest', blurb: 'A wax seal — gift tags & handmade goods.' },
  { id: 'atelier-mark', name: 'Atelier Mark', blurb: 'A maker’s A — apparel & studio goods.' },
];

// ---------------------------------------------------------------- auto-number
export interface AutoNumberPreset {
  id: string;
  name: string;
  prefix: string;
  start: number;
  digits: number;
}

export const AUTO_NUMBER_PRESETS: AutoNumberPreset[] = [
  { id: 'serial', name: 'Serial #001 → #030', prefix: '#', start: 1, digits: 4 },
  { id: 'lot', name: 'Lot LOT-2601+', prefix: 'LOT-2601', start: 1, digits: 0 },
  { id: 'asset', name: 'Asset TAG-0001+', prefix: 'TAG-', start: 1, digits: 4 },
  { id: 'mix', name: 'Mix & Match', prefix: 'BATCH-', start: 1, digits: 3 },
];

// ---------------------------------------------------------------- units
export type DisplayUnits = 'mm' | 'in';
export const mmToIn = (mm: number): number => mm / 25.4;
export const inToMm = (inch: number): number => inch * 25.4;
export function formatDim(mm: number, units: DisplayUnits): string {
  return units === 'in' ? `${(mm / 25.4).toFixed(2)} in` : `${Math.round(mm * 10) / 10} mm`;
}

// ---------------------------------------------------------------- code validation (Scan-Test)
/** GS1 check digit for a 12-digit EAN-13 body (13th digit is the check). */
export function ean13CheckDigit(body12: string): number | null {
  if (!/^\d{12}$/.test(body12)) return null;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(body12[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}

export function validateEan13(code: string): boolean {
  if (!/^\d{13}$/.test(code)) return false;
  return ean13CheckDigit(code.slice(0, 12)) === Number(code[12]);
}

export function validateUpcA(code: string): boolean {
  if (!/^\d{12}$/.test(code)) return false;
  let sum = 0;
  for (let i = 0; i < 11; i++) sum += Number(code[i]) * (i % 2 === 0 ? 3 : 1);
  return (10 - (sum % 10)) % 10 === Number(code[11]);
}

export function validateCode128(code: string): boolean {
  return code.trim().length > 0 && /^[\x20-\x7E]+$/.test(code);
}

export function validateQrPayload(payload: string): boolean {
  if (!payload.trim()) return false;
  if (payload.startsWith('upi://pay?')) return payload.includes('pa=') && payload.includes('@');
  if (payload.startsWith('https://wa.me/')) return /^https:\/\/wa\.me\/\d+/.test(payload);
  if (payload.startsWith('WIFI:')) return /S:[^;]+/.test(payload);
  return /^https?:\/\//.test(payload) || payload.length > 0;
}

/** UPI ID (VPA) is valid only with an @ and non-empty parts on both sides. */
export function isValidVpa(vpa: string): boolean {
  const v = vpa.trim();
  const at = v.indexOf('@');
  return at > 0 && at < v.length - 1 && v.indexOf('@', at + 1) === -1 && !/\s/.test(v);
}
