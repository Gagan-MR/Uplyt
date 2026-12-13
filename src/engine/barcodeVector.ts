import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import { LabelData } from './sheetPresets';

export function buildSmartQrPayload(data: LabelData): string {
  // Structured QR editor (qrAction) takes precedence over the legacy
  // codeType fields; the legacy paths below stay for old templates.
  if (data.qrAction === 'whatsapp') {
    const cc = (data.whatsappCountryCode || '+91').replace(/\D/g, '') || '91';
    const num = (data.whatsappNumber || data.codeValue || '').replace(/\D/g, '') || '9876543210';
    const text = encodeURIComponent(data.whatsappMessage || 'Hi! I would like to reorder.');
    return `https://wa.me/${cc}${num}?text=${text}`;
  }
  if (data.qrAction === 'upi') {
    const vpa = encodeURIComponent(data.codeValue.trim() || 'merchant@upi');
    const pn = encodeURIComponent(data.upiPayeeName.trim() || data.brandName || 'Store');
    const am = data.upiAmount ? `&am=${encodeURIComponent(data.upiAmount.trim())}` : '';
    const tn = data.footerNote ? `&tn=${encodeURIComponent(data.footerNote.trim())}` : '';
    return `upi://pay?pa=${vpa}&pn=${pn}${am}&cu=INR${tn}`;
  }
  if (data.qrAction === 'instagram') {
    const handle = (data.instagramHandle || data.codeValue || 'uplyt').replace(/^@/, '').trim();
    return `https://instagram.com/${handle}`;
  }
  if (data.codeType === 'qr-upi') {
    const vpa = encodeURIComponent(data.codeValue.trim() || 'merchant@upi');
    const pn = encodeURIComponent(data.upiPayeeName.trim() || data.brandName || 'Store');
    const am = data.upiAmount ? `&am=${encodeURIComponent(data.upiAmount.trim())}` : '';
    return `upi://pay?pa=${vpa}&pn=${pn}${am}&cu=INR`;
  }
  if (data.codeType === 'qr-whatsapp') {
    const cleanPhone = data.codeValue.replace(/\D/g, '') || '919876543210';
    const text = encodeURIComponent(data.whatsappMessage || `Hi ${data.brandName}, I want to reorder!`);
    return `https://wa.me/${cleanPhone}?text=${text}`;
  }
  if (data.codeType === 'qr-wifi') {
    const ssid = (data.wifiSsid || 'Sample_Guest').replace(/;/g, '');
    const pass = (data.wifiPassword || '').replace(/;/g, '');
    const auth = data.wifiAuth === 'nopass' ? 'nopass' : data.wifiAuth === 'WEP' ? 'WEP' : 'WPA';
    return `WIFI:T:${auth};S:${ssid};P:${pass};;`;
  }
  return data.codeValue.trim() || 'https://uplyt.pages.dev';
}

/**
 * True when a QR payload is still Uplyt sample/demo data, not the user's own
 * link or number — i.e. scanning it does NOT reach the user's shop:
 *  - sample.shop (a domain-parking page, not a shop),
 *  - .example domains (reserved, never resolve),
 *  - merchant@upi / sampleNN@okhdfcbank (demo UPI VPAs),
 *  - wa.me numbers that are all zeros or the classic demo sequences
 *    (919876543210 / 9876543210),
 *  - the uplyt.pages.dev fallback used when no user value was entered.
 * The QR itself renders and decodes fine — the destination is what's fake —
 * so callers must not report such a code as "scannable" without this check.
 */
export function isSampleQrPayload(payload: string): boolean {
  const p = (payload || '').trim();
  if (!p) return false;
  let decoded = p;
  try {
    decoded = decodeURIComponent(p);
  } catch {
    decoded = p;
  }
  if (/sample\.shop/i.test(p)) return true;
  if (/\.example(\/|$|\?)/i.test(p)) return true;
  if (/merchant@upi/i.test(decoded)) return true;
  if (/sample\d*@/i.test(decoded)) return true;
  if (/uplyt\.pages\.dev/i.test(p)) return true;
  const wa = p.match(/wa\.me\/(\d+)/i);
  if (wa) {
    const num = wa[1].replace(/^91/, '');
    if (/^0+$/.test(num) || wa[1] === '919876543210' || wa[1] === '9876543210') return true;
  }
  return false;
}

export async function generateQrDataUrl(payload: string, darkColor = '#111215'): Promise<string> {
  try {
    return await QRCode.toDataURL(payload, {
      width: 240,
      // Quiet zone: the QR spec requires 4 modules of white around the
      // code. At margin 1 the code sat almost touching neighbouring
      // marks/text and phones struggled to lock on; 4 modules is the
      // spec minimum and costs nothing (the image stays 240×240).
      margin: 4,
      color: {
        dark: darkColor,
        light: '#FFFFFF',
      },
      errorCorrectionLevel: 'M',
    });
  } catch {
    return '';
  }
}

export function generateBarcodeDataUrlWithSize(
  value: string,
  format: 'CODE128' | 'EAN13' | 'UPCA' = 'CODE128',
  lineColor = '#111215'
): { url: string; width: number; height: number } {
  const empty = { url: '', width: 0, height: 0 };
  try {
    const canvas = document.createElement('canvas');
    const safeVal =
      value.trim() || (format === 'EAN13' ? '8901234560013' : format === 'UPCA' ? '890123456781' : 'UPLYT-001');
    JsBarcode(canvas, safeVal, {
      // JsBarcode calls it 'UPC' (UPC-A); our public name is 'UPCA'.
      format: (format === 'UPCA' ? 'UPC' : format) as 'CODE128' | 'EAN13' | 'UPC',
      lineColor,
      width: 2,
      height: 56,
      displayValue: true,
      fontSize: 16,
      font: 'JetBrains Mono, monospace',
      margin: 3,
      background: 'transparent',
    });
    return { url: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
  } catch {
    // Fallback to CODE128 if user enters partial EAN digits
    try {
      const fallbackCanvas = document.createElement('canvas');
      JsBarcode(fallbackCanvas, value.trim() || 'UPLYT-001', {
        format: 'CODE128',
        lineColor,
        width: 2,
        height: 56,
        displayValue: true,
        fontSize: 16,
        margin: 3,
        background: 'transparent',
      });
      return {
        url: fallbackCanvas.toDataURL('image/png'),
        width: fallbackCanvas.width,
        height: fallbackCanvas.height,
      };
    } catch {
      return empty;
    }
  }
}

export function generateBarcodeDataUrl(
  value: string,
  format: 'CODE128' | 'EAN13' | 'UPCA' = 'CODE128',
  lineColor = '#111215'
): string {
  return generateBarcodeDataUrlWithSize(value, format, lineColor).url;
}