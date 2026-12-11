import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import { LabelData } from './sheetPresets';

export function buildSmartQrPayload(data: LabelData): string {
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
  return data.codeValue.trim() || 'https://uplyt.pages.dev';
}

export async function generateQrDataUrl(payload: string, darkColor = '#111215'): Promise<string> {
  try {
    return await QRCode.toDataURL(payload, {
      width: 240,
      margin: 1,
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

export function generateBarcodeDataUrl(
  value: string,
  format: 'CODE128' | 'EAN13' = 'CODE128',
  lineColor = '#111215'
): string {
  try {
    const canvas = document.createElement('canvas');
    const safeVal = value.trim() || (format === 'EAN13' ? '8901234560012' : 'UPLYT-001');
    JsBarcode(canvas, safeVal, {
      format,
      lineColor,
      width: 2,
      height: 44,
      displayValue: true,
      fontSize: 12,
      font: 'JetBrains Mono, monospace',
      margin: 2,
      background: 'transparent',
    });
    return canvas.toDataURL('image/png');
  } catch {
    // Fallback to CODE128 if user enters partial EAN digits
    try {
      const fallbackCanvas = document.createElement('canvas');
      JsBarcode(fallbackCanvas, value.trim() || 'UPLYT-001', {
        format: 'CODE128',
        lineColor,
        width: 2,
        height: 44,
        displayValue: true,
        fontSize: 12,
        margin: 2,
        background: 'transparent',
      });
      return fallbackCanvas.toDataURL('image/png');
    } catch {
      return '';
    }
  }
}