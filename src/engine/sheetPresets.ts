export interface SheetPreset {
  id: string;
  name: string;
  code: string;
  category: 'Avery US Letter' | 'Oddy A4 India' | 'A4 Standard' | 'Direct Thermal';
  pageWidthMm: number;
  pageHeightMm: number;
  cols: number;
  rows: number;
  labelWidthMm: number;
  labelHeightMm: number;
  marginTopMm: number;
  marginLeftMm: number;
  gapXMm: number;
  gapYMm: number;
  cornerRadiusMm: number;
}

export interface LabelData {
  templateId: string;
  brandName: string;
  title: string;
  subtitle: string;
  bodyText: string;
  netWeight: string;
  mrp: string;
  mfgDate: string;
  shelfLifeMonths: number;
  fssaiNumber: string;
  dietaryMark: 'none' | 'veg' | 'non-veg';
  codeType: 'none' | 'code128' | 'ean13' | 'qr-url' | 'qr-upi' | 'qr-whatsapp';
  codeValue: string;
  upiPayeeName: string;
  upiAmount: string;
  whatsappMessage: string;
  footerNote: string;
  accentColor: string;
  bgColor: string;
  textColor: string;
  monochromeThermal: boolean;
}

export const SHEET_PRESETS: SheetPreset[] = [
  {
    id: 'avery-5371',
    name: 'Avery 5371 Care Card (10-Up)',
    code: '5371',
    category: 'Avery US Letter',
    pageWidthMm: 215.9,
    pageHeightMm: 279.4,
    cols: 2,
    rows: 5,
    labelWidthMm: 88.9,
    labelHeightMm: 50.8,
    marginTopMm: 12.7,
    marginLeftMm: 19.05,
    gapXMm: 0,
    gapYMm: 0,
    cornerRadiusMm: 0,
  },
  {
    id: 'oddy-st24',
    name: 'Oddy ST-24 A4 Jar & Product (24-Up)',
    code: 'ST-24',
    category: 'Oddy A4 India',
    pageWidthMm: 210,
    pageHeightMm: 297,
    cols: 3,
    rows: 8,
    labelWidthMm: 64,
    labelHeightMm: 33.9,
    marginTopMm: 12.9,
    marginLeftMm: 7.2,
    gapXMm: 2.5,
    gapYMm: 0,
    cornerRadiusMm: 2,
  },
  {
    id: 'a4-12up-fssai',
    name: 'A4 12-Up FSSAI Food & Pickle',
    code: 'A4-12',
    category: 'A4 Standard',
    pageWidthMm: 210,
    pageHeightMm: 297,
    cols: 2,
    rows: 6,
    labelWidthMm: 99.1,
    labelHeightMm: 42.3,
    marginTopMm: 21.5,
    marginLeftMm: 4.7,
    gapXMm: 2.5,
    gapYMm: 0,
    cornerRadiusMm: 3,
  },
  {
    id: 'oddy-st30',
    name: 'Oddy ST-30 / A4 30-Up SKU Barcode',
    code: 'ST-30',
    category: 'Oddy A4 India',
    pageWidthMm: 210,
    pageHeightMm: 297,
    cols: 3,
    rows: 10,
    labelWidthMm: 63.5,
    labelHeightMm: 25.4,
    marginTopMm: 15.1,
    marginLeftMm: 7.2,
    gapXMm: 2.5,
    gapYMm: 0,
    cornerRadiusMm: 1.5,
  },
  {
    id: 'thermal-4x6',
    name: 'Direct Thermal 4" × 6" AWB / Shipping',
    code: '4x6',
    category: 'Direct Thermal',
    pageWidthMm: 101.6,
    pageHeightMm: 152.4,
    cols: 1,
    rows: 1,
    labelWidthMm: 96,
    labelHeightMm: 146,
    marginTopMm: 3.2,
    marginLeftMm: 2.8,
    gapXMm: 0,
    gapYMm: 0,
    cornerRadiusMm: 0,
  },
  {
    id: 'thermal-2x1',
    name: 'Thermal Roll 2" × 1" FNSKU / Retail',
    code: '2x1',
    category: 'Direct Thermal',
    pageWidthMm: 50.8,
    pageHeightMm: 25.4,
    cols: 1,
    rows: 1,
    labelWidthMm: 48,
    labelHeightMm: 23,
    marginTopMm: 1.2,
    marginLeftMm: 1.4,
    gapXMm: 0,
    gapYMm: 0,
    cornerRadiusMm: 0,
  },
];

export interface StarterTemplate {
  id: string;
  category: string;
  title: string;
  description: string;
  sheetId: string;
  defaultData: LabelData;
}

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    id: 'candle-care',
    category: 'Craft & D2C',
    title: 'Candle Care & Safety Card',
    description: 'Burn instructions, wick trim guide, safety notice & reorder QR.',
    sheetId: 'avery-5371',
    defaultData: {
      templateId: 'candle-care',
      brandName: 'CEDAR & WICK STUDIO',
      title: 'Soy Candle Care Guide',
      subtitle: '100% Natural Soy Wax · Hand-Poured',
      bodyText: '• First burn: allow wax to melt to jar edge (2–3 hrs).\n• Trim wick to 1/4" before every relight.\n• Burn max 4 hours at a time.',
      netWeight: '',
      mrp: '',
      mfgDate: '2026-12-01',
      shelfLifeMonths: 12,
      fssaiNumber: '',
      dietaryMark: 'none',
      codeType: 'qr-whatsapp',
      codeValue: '919876543210',
      upiPayeeName: '',
      upiAmount: '',
      whatsappMessage: 'Hi! I would like to reorder a Soy Candle.',
      footerNote: 'Reorder with code COZY15 · @cedarandwick',
      accentColor: '#FF4D00',
      bgColor: '#FFFFFF',
      textColor: '#111215',
      monochromeThermal: false,
    },
  },
  {
    id: 'fssai-pickle',
    category: 'FSSAI Food & Pickle',
    title: 'FSSAI Food & Pickle Jar Label',
    description: 'Vector Veg/Non-Veg mark, auto Best-Before, MRP & 14-digit FSSAI.',
    sheetId: 'a4-12up-fssai',
    defaultData: {
      templateId: 'fssai-pickle',
      brandName: "GRANDMA'S ACHAR CO.",
      title: 'Homestyle Mango Pickle',
      subtitle: '100% Preservative Free · Cold-Pressed Mustard Oil',
      bodyText: 'Ingredients: Raw mango, mustard oil, fenugreek, fennel, turmeric, chilli, rock salt. Use a dry spoon.',
      netWeight: '250g',
      mrp: '299',
      mfgDate: '2026-12-11',
      shelfLifeMonths: 6,
      fssaiNumber: '21524088001234',
      dietaryMark: 'veg',
      codeType: 'qr-whatsapp',
      codeValue: '919876543210',
      upiPayeeName: '',
      upiAmount: '',
      whatsappMessage: 'Hi! I want to reorder Homestyle Mango Pickle (250g).',
      footerNote: 'Store in a cool, dry place.',
      accentColor: '#15803D',
      bgColor: '#FFFFFF',
      textColor: '#111215',
      monochromeThermal: false,
    },
  },
  {
    id: 'upi-smart-qr',
    category: 'WhatsApp & UPI QR',
    title: 'Smart QR Order & UPI Pay Sticker',
    description: 'NPCI-compliant UPI payment QR (GPay/PhonePe/Paytm) or WhatsApp reorder.',
    sheetId: 'oddy-st24',
    defaultData: {
      templateId: 'upi-smart-qr',
      brandName: 'AROMA KITCHEN STUDIO',
      title: 'Scan to Pay or Reorder',
      subtitle: 'Roasted Almond Butter · 250g',
      bodyText: 'Scan with GPay, PhonePe, or Paytm for instant UPI checkout.',
      netWeight: '250g',
      mrp: '299',
      mfgDate: '2026-12-11',
      shelfLifeMonths: 6,
      fssaiNumber: '',
      dietaryMark: 'veg',
      codeType: 'qr-upi',
      codeValue: 'aroma@upi',
      upiPayeeName: 'Aroma Kitchen Studio',
      upiAmount: '299',
      whatsappMessage: '',
      footerNote: 'UPI: aroma@upi · @aromakitchen',
      accentColor: '#FF4D00',
      bgColor: '#FFFFFF',
      textColor: '#111215',
      monochromeThermal: false,
    },
  },
  {
    id: 'sku-barcode-30up',
    category: 'SKU & Barcodes',
    title: 'A4 30-Up SKU & Code 128 Tag',
    description: 'Compact 63.5 × 25.4 mm inventory sticker with MRP & crisp Code 128.',
    sheetId: 'oddy-st30',
    defaultData: {
      templateId: 'sku-barcode-30up',
      brandName: 'VERVE APPAREL STUDIO',
      title: 'Cotton Kurta - Indigo (M)',
      subtitle: '100% Handloom Cotton',
      bodyText: '',
      netWeight: '1 N',
      mrp: '899',
      mfgDate: '2026-12-01',
      shelfLifeMonths: 0,
      fssaiNumber: '',
      dietaryMark: 'none',
      codeType: 'code128',
      codeValue: 'KRT-IND-M-001',
      upiPayeeName: '',
      upiAmount: '',
      whatsappMessage: '',
      footerNote: 'Incl. of all taxes',
      accentColor: '#111215',
      bgColor: '#FFFFFF',
      textColor: '#111215',
      monochromeThermal: true,
    },
  },
  {
    id: 'fba-fnsku',
    category: 'Amazon FBA',
    title: 'Amazon FBA FNSKU Barcode Label',
    description: 'High-contrast Code 128B FNSKU barcode, New condition & product title.',
    sheetId: 'thermal-2x1',
    defaultData: {
      templateId: 'fba-fnsku',
      brandName: 'AMAZON FBA',
      title: 'Stainless Steel Spice Jar Set (4-Pack)',
      subtitle: 'Condition: New',
      bodyText: '',
      netWeight: '',
      mrp: '',
      mfgDate: '',
      shelfLifeMonths: 0,
      fssaiNumber: '',
      dietaryMark: 'none',
      codeType: 'code128',
      codeValue: 'X003K9M2LP',
      upiPayeeName: '',
      upiAmount: '',
      whatsappMessage: '',
      footerNote: 'Made in India',
      accentColor: '#111215',
      bgColor: '#FFFFFF',
      textColor: '#111215',
      monochromeThermal: true,
    },
  },
  {
    id: 'courier-awb',
    category: 'E-Commerce Dispatch',
    title: 'Meesho, Flipkart & Courier Parcel Label',
    description: 'AWB Code 128 barcode, Ship-To, RTO return address & unboxing notice.',
    sheetId: 'thermal-4x6',
    defaultData: {
      templateId: 'courier-awb',
      brandName: 'EXPRESS DISPATCH · PREPAID',
      title: 'SHIP TO: Ananya Verma',
      subtitle: '402 Indiranagar, Bengaluru 560038',
      bodyText: 'ITEM: 1 x Handloom Cotton Kurti (SKU: KRT-904-M)\nRTO RETURN: Plot 14, Bhiwandi Hub, Thane 421302',
      netWeight: '0.45 kg',
      mrp: '',
      mfgDate: '',
      shelfLifeMonths: 0,
      fssaiNumber: '',
      dietaryMark: 'none',
      codeType: 'code128',
      codeValue: 'MSH4829104721',
      upiPayeeName: '',
      upiAmount: '',
      whatsappMessage: '',
      footerNote: 'RECORD UNBOXING VIDEO FOR RETURNS',
      accentColor: '#111215',
      bgColor: '#FFFFFF',
      textColor: '#111215',
      monochromeThermal: true,
    },
  },
];

export function computeBestBefore(mfgDateStr: string, months: number): string {
  if (!mfgDateStr || months <= 0) return '';
  const date = new Date(mfgDateStr + 'T00:00:00');
  if (isNaN(date.getTime())) return '';
  date.setMonth(date.getMonth() + months);
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' });
}

export function formatDisplayDate(dateStr: string): string {
  if (!dateStr) return '';
  const date = new Date(dateStr + 'T00:00:00');
  if (isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' });
}