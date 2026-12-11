import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Sliders,
  Grid,
  Eye,
  RotateCcw,
  Printer,
  Check,
} from 'lucide-react';
import {
  LabelData,
  SHEET_PRESETS,
  SheetPreset,
  StarterTemplate,
  computeBestBefore,
  formatDisplayDate,
} from '../engine/sheetPresets';
import {
  buildSmartQrPayload,
  generateBarcodeDataUrl,
  generateQrDataUrl,
} from '../engine/barcodeVector';
import {
  CalibrationOffset,
  exportCalibrationTestPdf,
  exportSheetToPdf,
} from '../engine/pdfExporter';

interface StudioWorkspaceProps {
  initialTemplate: StarterTemplate;
  onBackHome: () => void;
}

export const StudioWorkspace: React.FC<StudioWorkspaceProps> = ({
  initialTemplate,
  onBackHome,
}) => {
  const [preset, setPreset] = useState<SheetPreset>(
    () => SHEET_PRESETS.find((s) => s.id === initialTemplate.sheetId) || SHEET_PRESETS[0]
  );
  const [data, setData] = useState<LabelData>(initialTemplate.defaultData);
  const [activeTab, setActiveTab] = useState<'sheet' | 'content' | 'code'>('content');
  const [viewMode, setViewMode] = useState<'single' | 'sheet'>('sheet');
  const [skippedSlots, setSkippedSlots] = useState<Set<number>>(new Set());
  const [showCutGuides, setShowCutGuides] = useState<boolean>(true);
  const [showCalibration, setShowCalibration] = useState<boolean>(false);
  const [calibration, setCalibration] = useState<CalibrationOffset>(() => {
    const saved = localStorage.getItem('uplyt_calibration');
    return saved ? JSON.parse(saved) : { xMm: 0, yMm: 0 };
  });
  const [liveCodeImg, setLiveCodeImg] = useState<string>('');
  const [isExporting, setIsExporting] = useState<boolean>(false);

  // Save calibration offsets locally
  useEffect(() => {
    localStorage.setItem('uplyt_calibration', JSON.stringify(calibration));
  }, [calibration]);

  // Regenerate live barcode / QR preview whenever inputs change
  useEffect(() => {
    let active = true;
    const ink = data.monochromeThermal ? '#000000' : data.textColor || '#111215';

    async function renderGraphic() {
      if (data.codeType === 'none') {
        if (active) setLiveCodeImg('');
        return;
      }
      if (data.codeType === 'code128') {
        const url = generateBarcodeDataUrl(data.codeValue, 'CODE128', ink);
        if (active) setLiveCodeImg(url);
        return;
      }
      if (data.codeType === 'ean13') {
        const url = generateBarcodeDataUrl(data.codeValue, 'EAN13', ink);
        if (active) setLiveCodeImg(url);
        return;
      }
      const payload = buildSmartQrPayload(data);
      const url = await generateQrDataUrl(payload, ink);
      if (active) setLiveCodeImg(url);
    }

    renderGraphic();
    return () => {
      active = false;
    };
  }, [
    data.codeType,
    data.codeValue,
    data.upiPayeeName,
    data.upiAmount,
    data.whatsappMessage,
    data.brandName,
    data.monochromeThermal,
    data.textColor,
  ]);

  const toggleSlotSkip = (idx: number) => {
    setSkippedSlots((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const handleExportPdf = async () => {
    setIsExporting(true);
    try {
      await exportSheetToPdf(preset, data, skippedSlots, calibration, showCutGuides);
    } finally {
      setIsExporting(false);
    }
  };

  const totalSlots = preset.rows * preset.cols;
  const activeCount = totalSlots - skippedSlots.size;
  const bestBefore = computeBestBefore(data.mfgDate, data.shelfLifeMonths);
  const mfgFormatted = formatDisplayDate(data.mfgDate);

  const renderLabelCard = (compact = false) => (
    <div
      style={{
        width: '100%',
        height: '100%',
        background: '#FFFFFF',
        color: data.monochromeThermal ? '#000000' : data.textColor,
        padding: compact ? 6 : 16,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        overflow: 'hidden',
        fontFamily: 'var(--font-sans)',
      }}
    >
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: compact ? 7 : 10,
              fontWeight: 600,
              letterSpacing: '0.05em',
              color: data.monochromeThermal ? '#000000' : data.accentColor,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {data.brandName.toUpperCase()}
          </span>

          {data.dietaryMark !== 'none' && (
            <span
              style={{
                width: compact ? 10 : 14,
                height: compact ? 10 : 14,
                border: `1.5px solid ${
                  data.monochromeThermal
                    ? '#000000'
                    : data.dietaryMark === 'veg'
                    ? '#15803D'
                    : '#9A3412'
                }`,
                display: 'inline-grid',
                placeItems: 'center',
                flexShrink: 0,
              }}
            >
              <span
                style={{
                  width: compact ? 5 : 7,
                  height: compact ? 5 : 7,
                  borderRadius: data.dietaryMark === 'veg' ? '50%' : '0',
                  background: data.monochromeThermal
                    ? '#000000'
                    : data.dietaryMark === 'veg'
                    ? '#15803D'
                    : '#9A3412',
                }}
              />
            </span>
          )}
        </div>

        <div
          style={{
            fontWeight: 600,
            fontSize: compact ? 9 : 15,
            lineHeight: 1.2,
            marginTop: compact ? 2 : 6,
          }}
        >
          {data.title}
        </div>

        {(data.subtitle || data.netWeight || data.mrp) && (
          <div
            style={{
              fontSize: compact ? 7 : 11,
              color: 'var(--ink-secondary)',
              marginTop: 2,
            }}
          >
            {[
              data.subtitle,
              data.netWeight ? `Net: ${data.netWeight}` : '',
              data.mrp ? `MRP Rs. ${data.mrp}` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
        )}

        {!compact && data.bodyText && (
          <div
            style={{
              fontSize: 11,
              lineHeight: 1.4,
              marginTop: 8,
              whiteSpace: 'pre-line',
              color: 'var(--ink-primary)',
            }}
          >
            {data.bodyText}
          </div>
        )}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 6,
          marginTop: compact ? 2 : 8,
        }}
      >
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: compact ? 6.5 : 9.5,
            fontWeight: 500,
            lineHeight: 1.3,
          }}
        >
          {[
            mfgFormatted ? `Mfg: ${mfgFormatted}` : '',
            bestBefore ? `Exp: ${bestBefore}` : '',
            data.fssaiNumber ? `FSSAI: ${data.fssaiNumber}` : '',
          ]
            .filter(Boolean)
            .join(' · ') || data.footerNote}
        </div>

        {liveCodeImg && (
          <img
            src={liveCodeImg}
            alt="Generated Barcode or QR"
            style={{
              height: data.codeType.startsWith('qr-') ? (compact ? 22 : 48) : compact ? 18 : 34,
              maxWidth: data.codeType.startsWith('qr-') ? (compact ? 22 : 48) : compact ? 64 : 130,
              objectFit: 'contain',
              flexShrink: 0,
            }}
          />
        )}
      </div>
    </div>
  );

  return (
    <div className="tactile-shell">
      {/* Studio Top Bar */}
      <header
        style={{
          padding: '14px 24px',
          borderBottom: '1px solid var(--border-hairline)',
          background: 'rgba(255,255,255,0.75)',
          backdropFilter: 'blur(12px)',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button className="btn-tactile" style={{ padding: '8px 14px' }} onClick={onBackHome}>
            <ArrowLeft size={15} /> Back
          </button>
          <div>
            <div style={{ fontWeight: 600, fontSize: 15 }}>{preset.name}</div>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-secondary)' }}>
              {preset.pageWidthMm}×{preset.pageHeightMm}mm · {activeCount}/{totalSlots} active slots
            </div>
          </div>
        </div>

        {/* Anodized Matte-Black Hardware Dock (From Your Reference) */}
        <div className="hardware-dock">
          <button
            className={`dock-pill-btn ${viewMode === 'single' ? 'selected' : ''}`}
            onClick={() => setViewMode('single')}
            title="Single Label Zoom View"
          >
            <Eye size={14} /> 1×
          </button>
          <button
            className={`dock-pill-btn ${viewMode === 'sheet' ? 'selected' : ''}`}
            onClick={() => setViewMode('sheet')}
            title="Full Sheet Imposition View"
          >
            <Grid size={14} /> {totalSlots}
          </button>
          <button
            className="lime-hardware-switch"
            data-state={showCutGuides ? 'on' : 'off'}
            onClick={() => setShowCutGuides((v) => !v)}
            title="Toggle Cut Guidelines"
          >
            <span className="lime-switch-thumb" />
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            className="btn-tactile"
            style={{ padding: '9px 15px' }}
            onClick={() => setShowCalibration((v) => !v)}
          >
            <Sliders size={15} />
            {calibration.xMm !== 0 || calibration.yMm !== 0
              ? `Offset (${calibration.xMm}, ${calibration.yMm}mm)`
              : 'Calibrate'}
          </button>

          <button className="btn-vermilion" onClick={handleExportPdf} disabled={isExporting}>
            <Download size={16} />
            {isExporting ? 'Rendering PDF...' : 'Export 100% PDF'}
          </button>
        </div>
      </header>

      {/* Optional Calibration Drawer */}
      {showCalibration && (
        <div
          style={{
            background: 'var(--bg-surface-primary)',
            borderBottom: '1px solid var(--border-hairline)',
            padding: '14px 24px',
            display: 'flex',
            flexWrap: 'wrap',
            gap: 16,
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
            <span style={{ fontWeight: 600, fontSize: 13 }}>
              Printer Feed Drift Calibration (0.5 mm steps):
            </span>
            <label style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
              X Offset (mm):{' '}
              <input
                type="number"
                step={0.5}
                value={calibration.xMm}
                onChange={(e) =>
                  setCalibration({ ...calibration, xMm: parseFloat(e.target.value) || 0 })
                }
                style={{ width: 68, padding: '4px 8px', borderRadius: 8, border: '1px solid #ccc' }}
              />
            </label>
            <label style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
              Y Offset (mm):{' '}
              <input
                type="number"
                step={0.5}
                value={calibration.yMm}
                onChange={(e) =>
                  setCalibration({ ...calibration, yMm: parseFloat(e.target.value) || 0 })
                }
                style={{ width: 68, padding: '4px 8px', borderRadius: 8, border: '1px solid #ccc' }}
              />
            </label>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn-tactile" style={{ padding: '7px 12px', fontSize: 12 }} onClick={exportCalibrationTestPdf}>
              <Printer size={14} /> Download 20mm Ruler Test PDF
            </button>
            <button
              className="btn-tactile"
              style={{ padding: '7px 12px', fontSize: 12 }}
              onClick={() => setShowCalibration(false)}
            >
              <Check size={14} /> Done
            </button>
          </div>
        </div>
      )}

      {/* Main 2-Pane Studio Split */}
      <div
        style={{
          flex: 1,
          display: 'grid',
          gridTemplateColumns: 'minmax(320px, 390px) 1fr',
          gap: 24,
          padding: 24,
          maxWidth: 1400,
          width: '100%',
          margin: '0 auto',
        }}
      >
        {/* Left Inspector Panel */}
        <aside className="tactile-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Segmented Inspector Tabs */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 6,
              background: 'var(--bg-surface-recessed)',
              padding: 5,
              borderRadius: 999,
            }}
          >
            {(['content', 'code', 'sheet'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                style={{
                  border: 'none',
                  borderRadius: 999,
                  padding: '8px 10px',
                  fontSize: 12,
                  fontWeight: 600,
                  textTransform: 'capitalize',
                  cursor: 'pointer',
                  background: activeTab === tab ? '#FFFFFF' : 'transparent',
                  color: activeTab === tab ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                  boxShadow: activeTab === tab ? 'var(--shadow-tactile-raised)' : 'none',
                }}
              >
                {tab === 'code' ? 'QR & Barcode' : tab}
              </button>
            ))}
          </div>

          {activeTab === 'content' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                  Brand / Store Name
                </label>
                <input
                  className="input-recessed-box"
                  value={data.brandName}
                  onChange={(e) => setData({ ...data, brandName: e.target.value })}
                />
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                  Product / Card Title
                </label>
                <input
                  className="input-recessed-box"
                  value={data.title}
                  onChange={(e) => setData({ ...data, title: e.target.value })}
                />
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                  Subtitle / Variant
                </label>
                <input
                  className="input-recessed-box"
                  value={data.subtitle}
                  onChange={(e) => setData({ ...data, subtitle: e.target.value })}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                    Net Weight / Qty
                  </label>
                  <input
                    className="input-recessed-box"
                    placeholder="250g"
                    value={data.netWeight}
                    onChange={(e) => setData({ ...data, netWeight: e.target.value })}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                    MRP (Rs.)
                  </label>
                  <input
                    className="input-recessed-box"
                    placeholder="299"
                    value={data.mrp}
                    onChange={(e) => setData({ ...data, mrp: e.target.value })}
                  />
                </div>
              </div>

              {/* FSSAI & Expiry */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                    Mfg Date
                  </label>
                  <input
                    type="date"
                    className="input-recessed-box"
                    value={data.mfgDate}
                    onChange={(e) => setData({ ...data, mfgDate: e.target.value })}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                    Shelf Life (Months)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={60}
                    className="input-recessed-box"
                    value={data.shelfLifeMonths}
                    onChange={(e) =>
                      setData({ ...data, shelfLifeMonths: parseInt(e.target.value, 10) || 0 })
                    }
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                    14-Digit FSSAI Lic.
                  </label>
                  <input
                    className="input-recessed-box"
                    placeholder="21524088001234"
                    value={data.fssaiNumber}
                    onChange={(e) => setData({ ...data, fssaiNumber: e.target.value })}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                    FSSAI Dietary Mark
                  </label>
                  <select
                    className="input-recessed-box"
                    value={data.dietaryMark}
                    onChange={(e) =>
                      setData({
                        ...data,
                        dietaryMark: e.target.value as 'none' | 'veg' | 'non-veg',
                      })
                    }
                  >
                    <option value="none">None</option>
                    <option value="veg">Veg (Green Dot)</option>
                    <option value="non-veg">Non-Veg (Brown)</option>
                  </select>
                </div>
              </div>

              <div>
                <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                  Ingredients / Care Instructions
                </label>
                <textarea
                  rows={3}
                  className="input-recessed-box"
                  style={{ resize: 'vertical' }}
                  value={data.bodyText}
                  onChange={(e) => setData({ ...data, bodyText: e.target.value })}
                />
              </div>
            </div>
          )}

          {activeTab === 'code' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                  Barcode or Smart QR Mode
                </label>
                <select
                  className="input-recessed-box"
                  value={data.codeType}
                  onChange={(e) =>
                    setData({ ...data, codeType: e.target.value as LabelData['codeType'] })
                  }
                >
                  <option value="none">None</option>
                  <option value="code128">Code 128 Barcode (SKU / FNSKU / AWB)</option>
                  <option value="ean13">EAN-13 Retail POS Barcode</option>
                  <option value="qr-upi">Smart QR: UPI Instant Payment</option>
                  <option value="qr-whatsapp">Smart QR: WhatsApp 1-Scan Reorder</option>
                  <option value="qr-url">Standard Website / Review URL QR</option>
                </select>
              </div>

              {data.codeType !== 'none' && (
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                    {data.codeType === 'qr-upi'
                      ? 'Merchant UPI ID (VPA)'
                      : data.codeType === 'qr-whatsapp'
                      ? 'WhatsApp Number (with 91 country code)'
                      : 'Barcode / URL Value'}
                  </label>
                  <input
                    className="input-recessed-box"
                    value={data.codeValue}
                    onChange={(e) => setData({ ...data, codeValue: e.target.value })}
                  />
                </div>
              )}

              {data.codeType === 'qr-upi' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                      Payee Name
                    </label>
                    <input
                      className="input-recessed-box"
                      value={data.upiPayeeName}
                      onChange={(e) => setData({ ...data, upiPayeeName: e.target.value })}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                      Fixed Amount (Rs.)
                    </label>
                    <input
                      className="input-recessed-box"
                      placeholder="Optional"
                      value={data.upiAmount}
                      onChange={(e) => setData({ ...data, upiAmount: e.target.value })}
                    />
                  </div>
                </div>
              )}

              {data.codeType === 'qr-whatsapp' && (
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                    Pre-Filled Customer Reorder Message
                  </label>
                  <input
                    className="input-recessed-box"
                    value={data.whatsappMessage}
                    onChange={(e) => setData({ ...data, whatsappMessage: e.target.value })}
                  />
                </div>
              )}

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 13,
                  marginTop: 8,
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={data.monochromeThermal}
                  onChange={(e) => setData({ ...data, monochromeThermal: e.target.checked })}
                />
                Monochrome Thermal Ink-Saver Mode (Pure B&W)
              </label>
            </div>
          )}

          {activeTab === 'sheet' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                  Physical Paper / Thermal Preset
                </label>
                <select
                  className="input-recessed-box"
                  value={preset.id}
                  onChange={(e) => {
                    const found = SHEET_PRESETS.find((s) => s.id === e.target.value);
                    if (found) {
                      setPreset(found);
                      setSkippedSlots(new Set());
                    }
                  }}
                >
                  {SHEET_PRESETS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.labelWidthMm}×{s.labelHeightMm}mm)
                    </option>
                  ))}
                </select>
              </div>

              <div
                style={{
                  background: 'var(--bg-surface-recessed)',
                  padding: 14,
                  borderRadius: 14,
                  fontFamily: 'var(--font-mono)',
                  fontSize: 12,
                  lineHeight: 1.6,
                }}
              >
                <div>Page: {preset.pageWidthMm} × {preset.pageHeightMm} mm</div>
                <div>Grid: {preset.cols} cols × {preset.rows} rows ({totalSlots}/sheet)</div>
                <div>Slot: {preset.labelWidthMm} × {preset.labelHeightMm} mm</div>
                <div>Margins: T {preset.marginTopMm}mm · L {preset.marginLeftMm}mm</div>
              </div>

              {skippedSlots.size > 0 && (
                <button
                  className="btn-tactile"
                  onClick={() => setSkippedSlots(new Set())}
                >
                  <RotateCcw size={14} /> Restore {skippedSlots.size} Skipped Slot(s)
                </button>
              )}
            </div>
          )}
        </aside>

        {/* Right Interactive Sheet Canvas */}
        <section
          className="tactile-card"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--bg-surface-recessed)',
            overflow: 'auto',
          }}
        >
          <div
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              color: 'var(--ink-secondary)',
              marginBottom: 14,
            }}
          >
            {viewMode === 'sheet'
              ? 'CLICK ANY SLOT BELOW TO SKIP ALREADY-PEELED STICKERS ON PARTIAL SHEETS'
              : `SINGLE LABEL INSPECTOR · ${preset.labelWidthMm} × ${preset.labelHeightMm} MM`}
          </div>

          {viewMode === 'single' ? (
            <div
              style={{
                width: Math.min(460, preset.labelWidthMm * 4.2),
                height: Math.min(340, preset.labelHeightMm * 4.2),
                borderRadius: 14,
                overflow: 'hidden',
                boxShadow: '0 14px 34px rgba(17,18,21,0.12)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              {renderLabelCard(false)}
            </div>
          ) : (
            <div
              style={{
                width: '100%',
                maxWidth: 560,
                aspectRatio: `${preset.pageWidthMm} / ${preset.pageHeightMm}`,
                background: '#FFFFFF',
                boxShadow: '0 16px 40px rgba(17,18,21,0.12)',
                padding: `${(preset.marginTopMm / preset.pageHeightMm) * 100}% ${
                  (preset.marginLeftMm / preset.pageWidthMm) * 100
                }%`,
                display: 'grid',
                gridTemplateColumns: `repeat(${preset.cols}, 1fr)`,
                gridTemplateRows: `repeat(${preset.rows}, 1fr)`,
                gap: `${(preset.gapYMm / preset.pageHeightMm) * 100}% ${
                  (preset.gapXMm / preset.pageWidthMm) * 100
                }%`,
              }}
            >
              {Array.from({ length: totalSlots }, (_, idx) => {
                const isSkipped = skippedSlots.has(idx);
                return (
                  <div
                    key={idx}
                    onClick={() => toggleSlotSkip(idx)}
                    title={isSkipped ? 'Click to restore slot' : 'Click to skip used slot'}
                    style={{
                      border: showCutGuides
                        ? '1px dashed rgba(17, 18, 21, 0.22)'
                        : '1px solid transparent',
                      borderRadius: preset.cornerRadiusMm * 2,
                      cursor: 'pointer',
                      position: 'relative',
                      opacity: isSkipped ? 0.22 : 1,
                      transition: 'opacity 0.15s ease',
                      overflow: 'hidden',
                    }}
                  >
                    {renderLabelCard(totalSlots > 4)}
                    {isSkipped && (
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          display: 'grid',
                          placeItems: 'center',
                          fontFamily: 'var(--font-mono)',
                          fontSize: 10,
                          fontWeight: 700,
                          color: '#111215',
                        }}
                      >
                        SKIPPED
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};