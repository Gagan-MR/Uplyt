import React, { useEffect, useMemo, useState } from 'react';
import { Check, Copy, MessageCircle, X } from 'lucide-react';
import QRCode from 'qrcode';
import type { LabelData, SheetPreset } from '../engine/sheetPresets';
import { buildShareUrl, encodeShareState } from '../engine/shareState';

/**
 * "Open on PC or Phone (Zero Login)" — encodes the current sheet state
 * into a shareable ?s= URL (base64url JSON), shows a real QR code for it,
 * and offers Send to My WhatsApp + Copy Direct Link. Uploaded artwork
 * stays on this device and is never in the link.
 */
export const ShareModal: React.FC<{
  templateId: string;
  preset: SheetPreset;
  data: LabelData;
  exactQty?: number;
  onClose: () => void;
}> = ({ templateId, preset, data, exactQty, onClose }) => {
  const { param, droppedLogo } = useMemo(
    () => encodeShareState(templateId, preset.id, data, exactQty),
    [templateId, preset.id, data, exactQty]
  );
  const url = useMemo(() => buildShareUrl(param), [param]);
  const [qrUrl, setQrUrl] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    QRCode.toDataURL(url, { width: 280, margin: 1, errorCorrectionLevel: 'M' })
      .then((u) => { if (alive) setQrUrl(u); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [url]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  };

  const sendWhatsApp = () => {
    const msg = `Here's my Uplyt label sheet — open it to print: ${url}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
  };

  const sku = data.codeValue || data.serialNumber || templateId;
  return (
    <div
      role="dialog"
      aria-label="Open on PC or Phone"
      style={{
        position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(17,18,21,0.45)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 12px', overflowY: 'auto',
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="tactile-card" style={{ width: 'min(460px, 100%)', padding: 24, textAlign: 'center' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div style={{ textAlign: 'left' }}>
            <div style={{ fontWeight: 700, fontSize: 17 }}>Open on PC or Phone (Zero Login)</div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-secondary)', marginTop: 4 }}>
              SKU: {sku} · {preset.name}
            </div>
          </div>
          <button className="btn-tactile" style={{ padding: '6px 10px' }} onClick={onClose} aria-label="Close">
            <X size={15} />
          </button>
        </div>
        {qrUrl && (
          <img src={qrUrl} alt="QR code to open this exact sheet" style={{ width: 220, height: 220, margin: '18px auto 8px', display: 'block' }} />
        )}
        <p style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--ink-secondary)', margin: '8px 0 16px' }}>
          Point your phone camera at this QR code to open this exact sheet instantly — no account required.
        </p>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button className="btn-vermilion" onClick={sendWhatsApp}>
            <MessageCircle size={15} /> Send to My WhatsApp
          </button>
          <button className="btn-tactile" onClick={() => void copyLink()}>
            {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? 'Link copied!' : 'Copy Direct Link'}
          </button>
        </div>
        <p style={{ fontSize: 12, lineHeight: 1.5, color: 'var(--ink-secondary)', marginTop: 16 }}>
          Designing on phone? Tap Send to My WhatsApp, open WhatsApp Web on your PC, and print at 100% Actual Size.
        </p>
        {droppedLogo && (
          <p style={{ fontSize: 12, color: '#B45309', marginTop: 8 }}>
            Note: uploaded artwork stays on this device — the link restores everything else.
          </p>
        )}
      </div>
    </div>
  );
};

export default ShareModal;
