import React from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Printer, X } from 'lucide-react';
import type { CalibrationOffset } from '../engine/pdfExporter';
import type { SheetPreset } from '../engine/sheetPresets';
import type { DisplayUnits } from '../engine/labelExtras';
import { formatDim } from '../engine/labelExtras';

/**
 * "Test Grid PDF Downloaded" — guided calibration flow. The 4 nudge
 * buttons move the print offset by 0.5 mm per tap and re-apply it to the
 * sheet preview + PDF export immediately; the offset is saved to the
 * active Saved Printer Profile when one is set.
 */
export const CalibrationModal: React.FC<{
  preset: SheetPreset;
  offset: CalibrationOffset;
  units: DisplayUnits;
  labelCount: number;
  activeProfileName?: string;
  onNudge: (dx: number, dy: number) => void;
  onExportPdf: () => void;
  onPrintRow1: () => void;
  onClose: () => void;
}> = ({ preset, offset, units, labelCount, activeProfileName, onNudge, onExportPdf, onPrintRow1, onClose }) => {
  const fmt = (mm: number): string => {
    const sign = mm >= 0 ? '+' : '−';
    return units === 'in' ? `${sign}${Math.abs(mm / 25.4).toFixed(2)} in` : `${sign}${Math.abs(mm).toFixed(1)}mm`;
  };
  return (
    <div
      role="dialog"
      aria-label="Test Grid PDF Downloaded"
      style={{
        position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(17,18,21,0.45)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 12px', overflowY: 'auto',
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="tactile-card" style={{ width: 'min(480px, 100%)', padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div className="modal-title">Test Grid PDF Downloaded</div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-secondary)', marginTop: 4 }}>
              {preset.name} · {preset.pageWidthMm} × {preset.pageHeightMm} mm
            </div>
          </div>
          <button className="btn-tactile" style={{ padding: '6px 10px' }} onClick={onClose} aria-label="Close">
            <X size={15} />
          </button>
        </div>
        <p style={{ fontSize: 14, lineHeight: 1.6, color: 'var(--ink-secondary)', margin: '14px 0' }}>
          1. Print on plain paper at 100% / Actual Size.
          <br />
          2. Hold it over your sticker sheet against a window. If shifted, tap nudge below:
        </p>
        <div style={{ background: 'var(--bg-surface-recessed)', borderRadius: 14, padding: '14px 16px', textAlign: 'center' }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)' }}>Live Print Offset</div>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 20, fontWeight: 600, letterSpacing: '-0.01em', margin: '6px 0 12px' }}>
            X {fmt(offset.xMm)} · Y {fmt(offset.yMm)}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
            <button className="btn-tactile" style={{ padding: '10px 4px', fontSize: 12 }} onClick={() => onNudge(-0.5, 0)}>
              <ArrowLeft size={15} /> 0.5mm
            </button>
            <button className="btn-tactile" style={{ padding: '10px 4px', fontSize: 12 }} onClick={() => onNudge(0.5, 0)}>
              0.5mm <ArrowRight size={15} />
            </button>
            <button className="btn-tactile" style={{ padding: '10px 4px', fontSize: 12 }} onClick={() => onNudge(0, -0.5)}>
              <ArrowUp size={15} /> 0.5mm
            </button>
            <button className="btn-tactile" style={{ padding: '10px 4px', fontSize: 12 }} onClick={() => onNudge(0, 0.5)}>
              <ArrowDown size={15} /> 0.5mm
            </button>
          </div>
          {activeProfileName && (
            <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 10 }}>
              Saved to profile “{activeProfileName}” as you nudge.
            </div>
          )}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 16 }}>
          <button className="btn-vermilion" onClick={onExportPdf} style={{ justifyContent: 'center' }}>
            Looks Aligned — Export My Label PDF ({labelCount}/sheet)
          </button>
          <button className="btn-tactile" onClick={onPrintRow1} style={{ justifyContent: 'center' }}>
            <Printer size={15} /> Or Print Row 1 Only First (Save Remaining Stickers)
          </button>
        </div>
      </div>
    </div>
  );
};

export default CalibrationModal;
