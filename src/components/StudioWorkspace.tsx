import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Cloud,
  Download,
  Eye,
  FileText,
  Grid,
  Image as ImageIcon,
  LogIn,
  LogOut,
  Printer,
  RotateCcw,
  Save,
  Shuffle,
  Sliders,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  CARE_OPTIONS,
  LabelData,
  SHEET_PRESETS,
  SheetPreset,
  StarterTemplate,
  careSymbolsText,
  computeBestBefore,
  formatDisplayDate,
} from '../engine/sheetPresets';
import {
  SAMPLE_CSV,
  applySerialization,
  parseCsvBatch,
} from '../engine/batchCsv';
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
import { exportLabelPng, exportLabelSvg } from '../engine/imageExporter';
import { randomSampleForTemplate } from '../engine/randomSamples';
import { Rulers } from './Rulers';
import {
  SavedCloudPreset,
  deleteCloudPreset,
  isFirebaseConfigured,
  loadUserPresetsFromCloud,
  logOutUser,
  savePresetToCloud,
  signInWithGoogle,
  subscribeToAuth,
} from '../engine/firebaseClient';

interface StudioWorkspaceProps {
  initialTemplate: StarterTemplate;
  /** Open straight to the sheet and fire the system print dialog once. */
  autoPrint?: boolean;
  onBackHome: () => void;
}

interface CustomGridForm {
  pageW: number;
  pageH: number;
  rows: number;
  cols: number;
  marginTop: number;
  marginLeft: number;
  gapX: number;
  gapY: number;
  corner: number;
  labelW: number;
  labelH: number;
  autoLabel: boolean;
}

export const StudioWorkspace: React.FC<StudioWorkspaceProps> = ({
  initialTemplate,
  autoPrint = false,
  onBackHome,
}) => {
  const autoPrintedRef = useRef(false);

  // One-touch print: when opened via a landing Print button, show the full
  // sheet and fire the system print dialog once. The dialog is the route to
  // every printer — AirPrint on iPhone, Android system printers, and
  // portable Bluetooth / Wi-Fi printers. Browsers cannot talk to a
  // Bluetooth printer directly, so Uplyt never claims to.
  useEffect(() => {
    if (!autoPrint || autoPrintedRef.current) return;
    autoPrintedRef.current = true;
    setViewMode('sheet');
    const t = window.setTimeout(() => window.print(), 800);
    return () => window.clearTimeout(t);
  }, [autoPrint]);
  const [preset, setPreset] = useState<SheetPreset>(
    () => SHEET_PRESETS.find((s) => s.id === initialTemplate.sheetId) || SHEET_PRESETS[0]
  );
  const [customPreset, setCustomPreset] = useState<SheetPreset | null>(null);
  const allPresets = useMemo(
    () => (customPreset ? [...SHEET_PRESETS, customPreset] : SHEET_PRESETS),
    [customPreset]
  );
  const [data, setData] = useState<LabelData>(initialTemplate.defaultData);
  const [activeTab, setActiveTab] = useState<'sheet' | 'content' | 'code' | 'batch'>('content');
  const [viewMode, setViewMode] = useState<'single' | 'sheet'>('sheet');
  const [side, setSide] = useState<'front' | 'back'>('front');

  /* Sheet CONTAIN-fit (never crop — the urgent sheet-clipping fix):
     the sheet grid is measured on mount and on resize; every slot
     renders its label at natural 4.6 px/mm size, uniformly
     transform-scaled to CONTAIN the slot, centred. The old code sized
     each label 100%×100% of its slot, so when the sheet shrank below
     720px the fixed-px content (fonts, barcode) overflowed the slot
     and the slot's overflow:hidden sliced brand/footer/barcode.
     Uniform scaling only — the label's aspect and corner radius are
     never stretched. */
  const sheetGridRef = useRef<HTMLDivElement | null>(null);
  const [sheetScale, setSheetScale] = useState(1);
  useLayoutEffect(() => {
    const measure = () => {
      const el = sheetGridRef.current;
      if (!el) return;
      const gw = el.clientWidth;
      const gh = el.clientHeight;
      if (gw <= 0 || gh <= 0) return;
      const padX = (preset.marginLeftMm / preset.pageWidthMm) * gw;
      const padY = (preset.marginTopMm / preset.pageHeightMm) * gw;
      const gapX = (preset.gapXMm / preset.pageWidthMm) * gw;
      const gapY = (preset.gapYMm / preset.pageHeightMm) * gh;
      const slotW = (gw - padX * 2 - gapX * (preset.cols - 1)) / preset.cols;
      const slotH = (gh - padY * 2 - gapY * (preset.rows - 1)) / preset.rows;
      if (slotW <= 0 || slotH <= 0) return;
      setSheetScale(
        Math.min(
          slotW / (preset.labelWidthMm * 4.6),
          slotH / (preset.labelHeightMm * 4.6)
        )
      );
    };
    measure();
    const el = sheetGridRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset, viewMode]);
  const [duplexEnabled, setDuplexEnabled] = useState<boolean>(false);
  const [skippedSlots, setSkippedSlots] = useState<Set<number>>(new Set());
  const [showCutGuides, setShowCutGuides] = useState<boolean>(true);
  const [showCalibration, setShowCalibration] = useState<boolean>(false);
  const [calibration, setCalibration] = useState<CalibrationOffset>(() => {
    try {
      const saved = localStorage.getItem('uplyt_calibration');
      return saved ? JSON.parse(saved) : { xMm: 0, yMm: 0 };
    } catch {
      return { xMm: 0, yMm: 0 };
    }
  });
  const [liveCodeImg, setLiveCodeImg] = useState<string>('');
  // Single-label inspector: short labels (25.4mm) with many blocks
  // (brand + title + meta + stat + care + barcode + footer) overflow
  // their 4.6px/mm box at fixed px fonts — the barcode + footer fell
  // below the visible box (live check: 1× showed text only). Measure
  // the inner content wrapper and shrink the CONTENT inside the fixed
  // label box (contain-fit). The barcode image mounts async, so its
  // arrival (liveCodeImg) re-triggers the measurement.
  const singleInnerRef = useRef<HTMLDivElement>(null);
  const [singleFit, setSingleFit] = useState(1);
  useLayoutEffect(() => {
    if (viewMode !== 'single') return;
    const measure = () => {
      // The ref sits on the CONTENT wrapper inside the label root.
      // Its scrollHeight is the natural content height (stable whether
      // or not a fit is applied); the target is the root's content-box
      // height (root height minus its padding). Both are stable across
      // fit changes, so this cannot oscillate.
      const w = singleInnerRef.current;
      if (!w) return;
      const root = w.parentElement;
      if (!root) return;
      const cs = getComputedStyle(root);
      const avail = root.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const need = w.scrollHeight;
      if (avail <= 0 || need <= 0) return;
      setSingleFit(Math.min(1, avail / need));
    };
    measure();
    const el = singleInnerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, preset, viewMode, side, liveCodeImg]);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportNote, setExportNote] = useState<string>('');

  // --- Batch CSV ---
  const [batchText, setBatchText] = useState<string>('');
  const [batchRows, setBatchRows] = useState<LabelData[]>([]);
  const [serialEnabled, setSerialEnabled] = useState<boolean>(true);
  const [serialPrefix, setSerialPrefix] = useState<string>('#');
  const [serialStart, setSerialStart] = useState<number>(1);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const serializedBatch = useMemo(
    () => applySerialization(batchRows, serialEnabled, serialPrefix, serialStart),
    [batchRows, serialEnabled, serialPrefix, serialStart]
  );
  const batchActive = serializedBatch.length > 0;

  // --- Custom Grid Builder ---
  const [customForm, setCustomForm] = useState<CustomGridForm>({
    pageW: 210,
    pageH: 297,
    rows: 8,
    cols: 3,
    marginTop: 10,
    marginLeft: 7,
    gapX: 2.5,
    gapY: 2.5,
    corner: 2,
    labelW: 64,
    labelH: 33.9,
    autoLabel: true,
  });
  const computedLabelW =
    customForm.cols > 0
      ? Math.max(1, (customForm.pageW - 2 * customForm.marginLeft - (customForm.cols - 1) * customForm.gapX) / customForm.cols)
      : customForm.labelW;
  const computedLabelH =
    customForm.rows > 0
      ? Math.max(1, (customForm.pageH - 2 * customForm.marginTop - (customForm.rows - 1) * customForm.gapY) / customForm.rows)
      : customForm.labelH;

  // --- Firebase / Cloud Presets (offline-first: everything works without it) ---
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [showCloud, setShowCloud] = useState<boolean>(false);
  const [cloudPresets, setCloudPresets] = useState<SavedCloudPreset[]>([]);
  const [cloudLoading, setCloudLoading] = useState<boolean>(false);
  const [cloudStatus, setCloudStatus] = useState<string>('');
  const [cloudName, setCloudName] = useState<string>('');
  const [firebaseNote, setFirebaseNote] = useState<string>('');

  useEffect(() => {
    let active = true;
    try {
      return subscribeToAuth((u) => {
        if (active) setAuthUser(u);
      });
    } catch {
      if (active) setAuthUser(null);
      return () => {
        active = false;
      };
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('uplyt_calibration', JSON.stringify(calibration));
    } catch {
      // Private mode / storage unavailable: calibration just won't persist.
    }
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
      if (data.codeType === 'upc-a') {
        const url = generateBarcodeDataUrl(data.codeValue, 'UPCA', ink);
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
    data.wifiSsid,
    data.wifiPassword,
    data.wifiAuth,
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
    setExportNote('');
    try {
      await exportSheetToPdf(preset, data, skippedSlots, calibration, showCutGuides, {
        batch: batchActive ? serializedBatch : undefined,
        duplex: duplexEnabled,
        bleedMm: duplexEnabled ? 2 : 0,
        cropMarks: showCutGuides,
      });
    } catch {
      setExportNote('PDF export failed in this browser — please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportPng = async () => {
    setIsExporting(true);
    setExportNote('');
    try {
      await exportLabelPng(preset, data);
    } catch {
      setExportNote('PNG export failed in this browser — please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportSvg = async () => {
    setIsExporting(true);
    setExportNote('');
    try {
      await exportLabelSvg(preset, data);
    } catch {
      setExportNote('SVG export failed in this browser — please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleParseBatch = () => {
    const rows = parseCsvBatch(batchText, data);
    setBatchRows(rows);
    setExportNote(rows.length > 0 ? '' : 'No rows parsed — check the header row (title, subtitle, brandName, codeValue, mrp …).');
  };

  const handleBatchFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      setBatchText(text);
      setBatchRows(parseCsvBatch(text, data));
    };
    reader.readAsText(file);
  };

  const applyCustomGrid = () => {
    const labelW = customForm.autoLabel ? Math.round(computedLabelW * 10) / 10 : customForm.labelW;
    const labelH = customForm.autoLabel ? Math.round(computedLabelH * 10) / 10 : customForm.labelH;
    const custom: SheetPreset = {
      id: 'custom-grid',
      name: `Custom Grid ${customForm.cols}×${customForm.rows} (${labelW}×${labelH}mm)`,
      code: 'CUSTOM',
      category: 'A4 Standard',
      pageWidthMm: customForm.pageW,
      pageHeightMm: customForm.pageH,
      cols: Math.max(1, customForm.cols),
      rows: Math.max(1, customForm.rows),
      labelWidthMm: labelW,
      labelHeightMm: labelH,
      marginTopMm: customForm.marginTop,
      marginLeftMm: customForm.marginLeft,
      gapXMm: customForm.gapX,
      gapYMm: customForm.gapY,
      cornerRadiusMm: customForm.corner,
    };
    setCustomPreset(custom);
    setPreset(custom);
    setSkippedSlots(new Set());
  };

  const loadCloudPresets = async () => {
    if (!authUser) return;
    setCloudLoading(true);
    try {
      setCloudPresets(await loadUserPresetsFromCloud(authUser.uid));
    } catch {
      setCloudStatus('Could not load cloud presets — check your connection. Studio still works offline.');
    } finally {
      setCloudLoading(false);
    }
  };

  const handleSignIn = async () => {
    setFirebaseNote('');
    if (!isFirebaseConfigured) {
      setFirebaseNote('Sign in is not set up yet — add your Firebase keys in Cloudflare (VITE_FIREBASE_*) to enable cloud presets. Everything else works offline.');
      return;
    }
    try {
      await signInWithGoogle();
    } catch {
      setFirebaseNote('Sign-in was cancelled or failed — studio still works offline.');
    }
  };

  const handleSaveCloud = async () => {
    if (!authUser) return;
    const name = cloudName.trim() || `${data.title || 'Untitled label'}`;
    try {
      await savePresetToCloud(authUser.uid, `preset-${Date.now()}`, name, preset.id, data);
      setCloudName('');
      setCloudStatus(`Saved “${name}” to your cloud presets.`);
      await loadCloudPresets();
    } catch {
      setCloudStatus('Could not save — check your connection. Your label is safe on this device.');
    }
  };

  const totalSlots = preset.rows * preset.cols;
  const activeCount = totalSlots - skippedSlots.size;
  const presetGroups = useMemo(() => {
    const order = ['Avery US Letter', 'Oddy A4 India', 'A4 Standard', 'Direct Thermal'];
    return order
      .map((cat) => ({ cat, items: allPresets.filter((s) => s.category === cat) }))
      .filter((g) => g.items.length > 0);
  }, [allPresets]);
  const pagesCount = Math.max(
    1,
    Math.ceil((batchActive ? serializedBatch.length : totalSlots) / Math.max(1, activeCount))
  ) * (duplexEnabled ? 2 : 1);
  const calibrationDone = calibration.xMm !== 0 || calibration.yMm !== 0;
  const handlePrint = () => window.print();
  const bestBefore = computeBestBefore(data.mfgDate, data.shelfLifeMonths);
  const mfgFormatted = formatDisplayDate(data.mfgDate);

  const itemForSlot = (idx: number): LabelData | null =>
    batchActive ? serializedBatch[idx] ?? null : data;

  const renderLabelCard = (item: LabelData, compact = false, isBack = false, measureRef?: React.Ref<HTMLDivElement>, contentFit?: number) => {
    const showCodeImg =
      liveCodeImg !== '' && item.codeValue === data.codeValue && item.codeType === data.codeType;
    const body = isBack ? (item.backText || '').trim() || item.bodyText : item.bodyText;
    const itemBestBefore = computeBestBefore(item.mfgDate, item.shelfLifeMonths);
    const itemMfg = formatDisplayDate(item.mfgDate);
    // --- Pinterest layout style (V1.1) — same vocabulary as LabelPreview.
    const layout = item.layoutStyle || 'standard';
    const serifFont = "Georgia, 'Times New Roman', serif";
    const scriptFont = "'Brush Script MT', 'Segoe Script', 'Comic Sans MS', cursive";
    const titleFont =
      layout === 'script-rules' || layout === 'qr-script'
        ? scriptFont
        : layout === 'centred-serif'
          ? serifFont
          : 'var(--font-sans)';
    const centreAll = layout === 'centred-serif';
    const ruled = layout === 'ruled-grid' || layout === 'script-rules';
    const showStat = (layout === 'ruled-grid' || layout === 'stamp') && Boolean(item.statValue);
    const colourBand = layout === 'colour-block';
    const bandPad = compact ? 8 : 16;
    const hairline = ruled ? { borderTop: '1px solid rgba(17, 18, 21, 0.35)', paddingTop: 4 } : {};
    const itemAccent = item.monochromeThermal ? '#000000' : item.accentColor;
    // Category compositions (parity with LabelPreview): barcode-bottom
    // puts a full-width barcode at the bottom; qr-script is QR-forward
    // with a coloured QR frame + CTA; food labels get a prominent Veg
    // mark and a Best-Before stamp chip.
    const barcodeBottom = layout === 'barcode-bottom';
    const qrForward = layout === 'qr-script';
    const foodLabel = item.dietaryMark !== 'none' && (layout === 'ruled-grid' || layout === 'standard' || layout === 'script-rules');
    const qrFrameColor = item.codeType === 'qr-upi' ? '#15803D' : itemAccent;
    const expStamp = foodLabel && itemBestBefore ? `BEST BEFORE ${itemBestBefore.toUpperCase()}` : '';
    // Corner radius: the label carries its own radius at true scale
    // (4.6 px/mm, uniform) — a circle for round presets, px otherwise.
    // % radii would go elliptical on wide labels; the slot must NOT
    // impose its own radius (it used to clip round labels).
    const isRound = preset.cornerRadiusMm >= Math.min(preset.labelWidthMm, preset.labelHeightMm) / 2 - 0.01;
    const labelRadius = isRound ? '50%' : preset.cornerRadiusMm * 4.6;
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          background: '#FFFFFF',
          color: item.monochromeThermal ? '#000000' : item.textColor,
          padding: compact ? 8 : 16,
          overflow: 'hidden',
          overflowWrap: 'anywhere',
          minWidth: 0,
          fontFamily: 'var(--font-sans)',
          // Stamp style: perforated dashed edge in the label's accent.
          border: layout === 'stamp' ? `2px dashed ${itemAccent}` : undefined,
          borderRadius: labelRadius,
          boxSizing: 'border-box',
        }}
      >
        {/*
          Content-fit wrapper: the flex column lives HERE, not on the
          root, so a measured contentFit can shrink the CONTENT inside
          the fixed-size label box (single view). Scaling the root or
          its outer wrapper scales box and content together and the
          overflow ratio never changes — that was the 1× bug: the
          barcode + footer stayed clipped below the label edge.
          The wrapper is sized 100/fit % tall and scaled by fit, so its
          rendered height always equals the label box exactly.
        */}
        <div
          ref={measureRef}
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            width: '100%',
            height: contentFit !== undefined && contentFit < 1 ? `${100 / contentFit}%` : '100%',
            transform: contentFit !== undefined && contentFit < 1 ? `scale(${contentFit})` : undefined,
            transformOrigin: 'top left',
            flexShrink: 0,
            minHeight: 0,
            minWidth: 0,
          }}
        >
        {layout === 'icon-shipping' && !isBack && (
          <div
            style={{
              background: '#B91C1C',
              color: '#FFFFFF',
              fontFamily: 'var(--font-mono)',
              fontSize: compact ? 8 : 10,
              fontWeight: 600,
              letterSpacing: '0.06em',
              textAlign: 'center',
              padding: '4px 6px',
              margin: `-${bandPad}px -${bandPad}px 6px`,
              flexShrink: 0,
              overflow: 'hidden',
              whiteSpace: 'nowrap',
              textOverflow: 'ellipsis',
            }}
          >
            {(item.stripLabel || 'FRAGILE · THIS SIDE UP ↑↑').toUpperCase()}
          </div>
        )}
        {colourBand && !isBack ? (
          // Colour-block: brand + title live inside the accent band.
          <div style={{ background: itemAccent, margin: `-${bandPad}px -${bandPad}px 0`, padding: `${bandPad}px ${bandPad}px 8px`, flexShrink: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 4 }}>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: compact ? 9 : 10,
                  fontWeight: 600,
                  letterSpacing: '0.05em',
                  color: '#FFFFFF',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  minWidth: 0,
                }}
              >
                {item.brandName.toUpperCase()}
              </span>
              {item.dietaryMark !== 'none' && (
                <span
                  style={{
                    width: compact ? (foodLabel ? 14 : 12) : (foodLabel ? 16 : 14),
                    height: compact ? (foodLabel ? 14 : 12) : (foodLabel ? 16 : 14),
                    aspectRatio: '1 / 1',
                    border: `1.5px solid #FFFFFF`,
                    display: 'inline-grid',
                    placeItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  <span style={{ width: '55%', height: '55%', aspectRatio: '1 / 1', borderRadius: item.dietaryMark === 'veg' ? '50%' : '0', background: '#FFFFFF' }} />
                </span>
              )}
            </div>
            <div style={{ fontFamily: titleFont, fontWeight: 600, fontSize: compact ? 12 : 15, lineHeight: 1.2, marginTop: 4, color: '#FFFFFF', minWidth: 0, overflow: 'hidden', overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
              {item.title}
            </div>
          </div>
        ) : (
        <div>
          <div style={{ display: 'flex', justifyContent: centreAll ? 'center' : 'space-between', alignItems: 'center', gap: 4 }}>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: compact ? 9 : 10,
                fontWeight: 600,
                letterSpacing: '0.05em',
                color: item.monochromeThermal ? '#000000' : item.accentColor,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                minWidth: 0,
              }}
            >
              {item.brandName.toUpperCase()}
            </span>
            {isBack ? (
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: compact ? 8 : 9, fontWeight: 600, color: 'var(--ink-secondary)' }}>
                BACK
              </span>
            ) : (
              item.dietaryMark !== 'none' && (
                <span
                  style={{
                    width: compact ? (foodLabel ? 14 : 12) : (foodLabel ? 16 : 14),
                    height: compact ? (foodLabel ? 14 : 12) : (foodLabel ? 16 : 14),
                    aspectRatio: '1 / 1',
                    border: `1.5px solid ${item.monochromeThermal ? '#000000' : item.dietaryMark === 'veg' ? '#15803D' : '#9A3412'}`,
                    display: 'inline-grid',
                    placeItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  <span
                    style={{
                      width: compact ? 6 : 7,
                      height: compact ? 6 : 7,
                      aspectRatio: '1 / 1',
                      borderRadius: item.dietaryMark === 'veg' ? '50%' : '0',
                      background: item.monochromeThermal ? '#000000' : item.dietaryMark === 'veg' ? '#15803D' : '#9A3412',
                    }}
                  />
                </span>
              )
            )}
          </div>
          <div style={{ fontFamily: titleFont, letterSpacing: centreAll ? '0.08em' : undefined, textAlign: centreAll ? 'center' : undefined, fontWeight: 600, fontSize: compact ? 12 : 15, lineHeight: 1.2, marginTop: compact ? 3 : 6, minWidth: 0, overflow: 'hidden', overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: compact ? 2 : 3, WebkitBoxOrient: 'vertical' }}>
            {item.title}
          </div>
        </div>
        )}
        {/* Subtitle / stat / body — shared by both branches: the colour
            band holds brand + title only, never the meta/body. */}
        <div style={{ minWidth: 0 }}>
          {!isBack && (item.subtitle || item.netWeight || item.mrp) && (
            <div style={{ fontSize: compact ? 9 : 11, color: 'var(--ink-secondary)', marginTop: 2, textAlign: centreAll ? 'center' : undefined, minWidth: 0, overflowWrap: 'anywhere', ...hairline }}>
              {[item.subtitle, item.netWeight ? `Net: ${item.netWeight}` : '', item.mrp ? `MRP Rs. ${item.mrp}` : '']
                .filter(Boolean)
                .join(' · ')}
            </div>
          )}
          {showStat && !isBack && (
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: compact ? 2 : 4, justifyContent: centreAll ? 'center' : undefined, ...hairline }}>
              <span style={{ fontSize: compact ? 14 : 22, fontWeight: 700, lineHeight: 1, color: itemAccent }}>{item.statValue}</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: compact ? 8 : 9, letterSpacing: '0.08em', color: 'var(--ink-secondary)' }}>{item.statLabel}</span>
            </div>
          )}
          {body && (!compact || preset.labelHeightMm >= 40) && (
            // Compact slots on roomy labels (>= 40mm tall) show 2 lines of
            // body too — without it the slot is brand/title at the top,
            // footer at the bottom, and ~60% empty middle. Tiny slots
            // (65-up, 21mm) stay top-only so they cannot overflow.
            // Care cards (centred-serif, roomy): burn/wash steps as rows
            // with accent square bullets instead of a plain paragraph.
            centreAll && !compact && body.includes('\n') ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8, ...hairline }}>
                {body
                  .split('\n')
                  .map((l) => l.replace(/^[•\-]\s*/, '').trim())
                  .filter(Boolean)
                  .slice(0, 3)
                  .map((l, i) => (
                    <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'baseline', justifyContent: 'center', fontSize: 11, lineHeight: 1.4, textAlign: 'center' }}>
                      <span style={{ width: 7, height: 7, background: itemAccent, flexShrink: 0, display: 'inline-block' }} />
                      <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{l}</span>
                    </div>
                  ))}
              </div>
            ) : (
              <div style={{ fontSize: compact ? 8.5 : 11, lineHeight: 1.4, marginTop: compact ? 4 : 8, whiteSpace: 'pre-line', color: 'var(--ink-primary)', textAlign: centreAll ? 'center' : undefined, minWidth: 0, overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: compact ? 2 : 6, WebkitBoxOrient: 'vertical', overflow: 'hidden', ...hairline }}>
                {body}
              </div>
            )
          )}
        </div>
        {/* Care symbols row (text picker) — between body and footer. */}
        {!isBack && item.careSymbols && item.careSymbols.length > 0 && (
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: compact ? 8 : 9.5, lineHeight: 1.4, marginTop: compact ? 2 : 8, color: 'var(--ink-secondary)', textAlign: centreAll ? 'center' : undefined, minWidth: 0, overflowWrap: 'anywhere' }}>
            {careSymbolsText(item.careSymbols)}
          </div>
        )}
        {/* Footer + code. Barcode-bottom tags: footer line, then a
            full-width barcode. Everything else: footer left, code right. */}
        {barcodeBottom && !isBack ? (
          <div style={{ flexShrink: 0, marginTop: compact ? 4 : 8, minWidth: 0 }}>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: compact ? 8 : 9.5, fontWeight: 500, lineHeight: 1.3, minWidth: 0, overflowWrap: 'anywhere' }}>
              {[itemMfg ? `Mfg: ${itemMfg}` : '', item.fssaiNumber ? `FSSAI: ${item.fssaiNumber}` : '', item.serialNumber ? `Serial: ${item.serialNumber}` : '']
                .filter(Boolean)
                .join(' · ') || item.footerNote}
              {expStamp && (
                <span style={{ display: 'inline-block', border: '1.5px dashed #15803D', color: '#15803D', borderRadius: 2, padding: '1px 6px', marginLeft: 8, fontWeight: 600, whiteSpace: 'nowrap' }}>
                  {expStamp}
                </span>
              )}
            </div>
            {showCodeImg ? (
              <img
                src={liveCodeImg}
                alt="Generated Barcode"
                style={{ width: '100%', maxHeight: compact ? 28 : 44, objectFit: 'contain', flexShrink: 0, marginTop: 4 }}
              />
            ) : (
              item.codeValue && (
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: compact ? 8 : 9, fontWeight: 600, color: itemAccent }}>{item.codeValue}</span>
              )
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 6, marginTop: compact ? 4 : 8, flexShrink: 0 }}>
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: compact ? 8 : 9.5, fontWeight: 500, lineHeight: 1.3, minWidth: 0, overflowWrap: 'anywhere' }}>
              {isBack
                ? [item.serialNumber ? `Serial: ${item.serialNumber}` : '', item.footerNote].filter(Boolean).join(' · ')
                : [itemMfg ? `Mfg: ${itemMfg}` : '', expStamp ? '' : itemBestBefore ? `Exp: ${itemBestBefore}` : '', item.fssaiNumber ? `FSSAI: ${item.fssaiNumber}` : '', item.serialNumber ? `Serial: ${item.serialNumber}` : '']
                    .filter(Boolean)
                    .join(' · ') || item.footerNote}
              {expStamp && !isBack && (
                <span style={{ display: 'inline-block', border: '1.5px dashed #15803D', color: '#15803D', borderRadius: 2, padding: '1px 6px', marginLeft: 8, fontWeight: 600, whiteSpace: 'nowrap' }}>
                  {expStamp}
                </span>
              )}
            </div>
            {!isBack && showCodeImg && (
              <span
                style={{
                  display: 'inline-block',
                  padding: qrForward ? 2 : 0,
                  border: qrForward ? `2px solid ${qrFrameColor}` : undefined,
                  background: '#FFFFFF',
                  flexShrink: 0,
                  lineHeight: 0,
                }}
              >
                <img
                  src={liveCodeImg}
                  alt="Generated Barcode or QR"
                  style={{
                    height: item.codeType.startsWith('qr-') ? (compact ? 34 : 48) : compact ? 26 : 34,
                    maxWidth: item.codeType.startsWith('qr-') ? (compact ? 34 : 48) : compact ? 96 : 130,
                    objectFit: 'contain',
                    flexShrink: 0,
                  }}
                />
              </span>
            )}
            {!isBack && !showCodeImg && item.codeValue && (
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: compact ? 8 : 9, color: 'var(--ink-secondary)' }}>
                {item.codeValue}
              </span>
            )}
          </div>
        )}
        {/* QR-forward CTA line (pay / review cards). */}
        {qrForward && !isBack && item.footerNote && (
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: compact ? 8 : 9.5, fontWeight: 600, letterSpacing: '0.04em', color: itemAccent, textAlign: 'center', marginTop: 6, flexShrink: 0, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
            {item.footerNote.toUpperCase()}
          </div>
        )}
        </div>
      </div>
    );
  };

  return (
    <div className="tactile-shell" style={{ paddingLeft: 24, paddingBottom: 26 }}>
      <Rulers
        widthMm={preset.labelWidthMm}
        heightMm={preset.labelHeightMm}
        label={`LABEL ${preset.labelWidthMm} × ${preset.labelHeightMm} MM`}
      />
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
              {batchActive ? ` · Batch ${serializedBatch.length} rows` : ''}
              {duplexEnabled ? ' · Duplex' : ''}
            </div>
          </div>
        </div>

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
            className={`dock-pill-btn ${side === 'front' ? 'selected' : ''}`}
            onClick={() => setSide('front')}
            title="Front side"
          >
            Front
          </button>
          <button
            className={`dock-pill-btn ${side === 'back' ? 'selected' : ''}`}
            onClick={() => setSide('back')}
            title="Back side (duplex)"
          >
            Back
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

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            className="btn-tactile"
            style={{ padding: '9px 15px' }}
            onClick={() => setData(randomSampleForTemplate(initialTemplate, (Math.random() * 0xffffffff) >>> 0))}
            title="Shuffle sample — fill this label with new random sample content"
          >
            <Shuffle size={15} /> Shuffle sample
          </button>
          {authUser ? (
            <button
              className="btn-tactile"
              style={{ padding: '9px 15px' }}
              onClick={() => {
                setShowCloud((v) => !v);
                if (!showCloud) void loadCloudPresets();
              }}
              title={authUser.email || 'Signed in'}
            >
              <Cloud size={15} />
              <span
                style={{
                  width: 22,
                  height: 22,
                  aspectRatio: '1 / 1',
                  flexShrink: 0,
                  borderRadius: '50%',
                  background: 'var(--step-1-obsidian)',
                  color: '#FFFFFF',
                  display: 'inline-grid',
                  placeItems: 'center',
                  fontSize: 11,
                  fontWeight: 600,
                }}
              >
                {(authUser.displayName || authUser.email || 'U').charAt(0).toUpperCase()}
              </span>
              {authUser.displayName ? authUser.displayName.split(' ')[0] : 'Cloud'}
            </button>
          ) : (
            <button
              className="btn-tactile"
              style={{ padding: '9px 15px' }}
              onClick={() => void handleSignIn()}
              title={isFirebaseConfigured ? 'Sign in with Google to sync presets' : 'Sign in is not set up yet'}
            >
              <LogIn size={15} /> Sign in
            </button>
          )}
          <button
            className="btn-tactile"
            style={{ padding: '9px 15px' }}
            onClick={() => {
              setShowCloud((v) => !v);
              if (!showCloud) void loadCloudPresets();
            }}
          >
            <Cloud size={15} /> Cloud Presets
          </button>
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
          <button className="btn-tactile" style={{ padding: '9px 15px' }} onClick={() => void handleExportPng()} disabled={isExporting}>
            <ImageIcon size={15} /> PNG 300 DPI
          </button>
          <button className="btn-tactile" style={{ padding: '9px 15px' }} onClick={() => void handleExportSvg()} disabled={isExporting}>
            <FileText size={15} /> SVG
          </button>
          <button className="btn-vermilion" onClick={() => void handleExportPdf()} disabled={isExporting}>
            <Download size={16} />
            {isExporting ? 'Rendering…' : 'Export 100% PDF'}
          </button>
        </div>
      </header>

      {/* 4-step progress — Sheet → Content → Batch → Print */}
      <nav className="progress-strip" aria-label="Studio steps">
        {(
          [
            ['1', 'Sheet', 'sheet'],
            ['2', 'Content', 'content'],
            ['3', 'Batch', 'batch'],
            ['4', 'Print', null],
          ] as const
        ).map(([num, label, tab]) => (
          <button
            key={num}
            type="button"
            className="progress-step"
            aria-current={tab !== null && activeTab === tab ? 'step' : undefined}
            onClick={() => {
              if (tab) setActiveTab(tab);
              else document.getElementById('export-bar')?.scrollIntoView({ behavior: 'smooth', block: 'end' });
            }}
          >
            <span className="step-num">{num}</span>
            {label}
          </button>
        ))}
      </nav>

      {firebaseNote && (
        <div style={{ background: 'var(--bg-surface-primary)', borderBottom: '1px solid var(--border-hairline)', padding: '10px 24px', fontSize: 13, color: 'var(--ink-secondary)', display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
          <span>{firebaseNote}</span>
          <button className="btn-tactile" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => setFirebaseNote('')}>
            <X size={13} /> Dismiss
          </button>
        </div>
      )}
      {exportNote && (
        <div style={{ background: 'var(--bg-surface-primary)', borderBottom: '1px solid var(--border-hairline)', padding: '10px 24px', fontSize: 13, color: 'var(--ink-secondary)' }}>
          {exportNote}
        </div>
      )}

      {showCloud && (
        <div style={{ background: 'var(--bg-surface-primary)', borderBottom: '1px solid var(--border-hairline)', padding: '16px 24px' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>Cloud Presets</span>
            <button className="btn-tactile" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => setShowCloud(false)}>
              <X size={13} /> Close
            </button>
          </div>
          {!isFirebaseConfigured ? (
            <p style={{ fontSize: 13, color: 'var(--ink-secondary)', margin: 0 }}>
              Sign in is not set up yet — add your Firebase keys in Cloudflare (VITE_FIREBASE_*) to enable cloud presets. Everything else works offline.
            </p>
          ) : !authUser ? (
            <p style={{ fontSize: 13, color: 'var(--ink-secondary)', margin: 0 }}>
              Sign in with Google to see and save your cloud presets. Your labels stay on this device until then.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                  className="input-recessed-box"
                  style={{ maxWidth: 280 }}
                  placeholder="Preset name, e.g. Mixed Pickle 250g"
                  value={cloudName}
                  onChange={(e) => setCloudName(e.target.value)}
                />
                <button className="btn-tactile" style={{ padding: '9px 15px' }} onClick={() => void handleSaveCloud()}>
                  <Save size={15} /> Save current as cloud preset
                </button>
                <button className="btn-tactile" style={{ padding: '9px 15px' }} onClick={() => void loadCloudPresets()}>
                  Refresh
                </button>
                <button className="btn-tactile" style={{ padding: '9px 15px' }} onClick={() => void logOutUser()}>
                  <LogOut size={15} /> Sign out
                </button>
              </div>
              {cloudStatus && <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>{cloudStatus}</div>}
              {cloudLoading ? (
                <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>Loading…</div>
              ) : cloudPresets.length === 0 ? (
                <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>No cloud presets saved yet.</div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {cloudPresets.map((p) => (
                    <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', background: 'var(--bg-surface-recessed)', borderRadius: 14, padding: '10px 14px' }}>
                      <span style={{ fontWeight: 600, fontSize: 13, flex: 1 }}>{p.name}</span>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-secondary)' }}>{p.sheetId}</span>
                      <button
                        className="btn-tactile"
                        style={{ padding: '6px 12px', fontSize: 12 }}
                        onClick={() => {
                          setData({ ...p.data });
                          const sheet = allPresets.find((s) => s.id === p.sheetId);
                          if (sheet) setPreset(sheet);
                          setCloudStatus(`Loaded “${p.name}”.`);
                        }}
                      >
                        Load
                      </button>
                      <button
                        className="btn-tactile"
                        style={{ padding: '6px 12px', fontSize: 12 }}
                        onClick={() => {
                          if (!authUser) return;
                          void deleteCloudPreset(authUser.uid, p.id).then(() => void loadCloudPresets());
                        }}
                      >
                        <Trash2 size={13} /> Delete
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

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
                onChange={(e) => setCalibration({ ...calibration, xMm: parseFloat(e.target.value) || 0 })}
                style={{ width: 68, padding: '4px 8px', borderRadius: 8, border: '1px solid #ccc' }}
              />
            </label>
            <label style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
              Y Offset (mm):{' '}
              <input
                type="number"
                step={0.5}
                value={calibration.yMm}
                onChange={(e) => setCalibration({ ...calibration, yMm: parseFloat(e.target.value) || 0 })}
                style={{ width: 68, padding: '4px 8px', borderRadius: 8, border: '1px solid #ccc' }}
              />
            </label>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn-tactile" style={{ padding: '7px 12px', fontSize: 12 }} onClick={exportCalibrationTestPdf}>
              <Printer size={14} /> Download 20mm Ruler Test PDF
            </button>
            <button className="btn-tactile" style={{ padding: '7px 12px', fontSize: 12 }} onClick={() => setShowCalibration(false)}>
              <Check size={14} /> Done
            </button>
          </div>
        </div>
      )}

      <div
        className="studio-grid"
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
        <aside className="tactile-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, 1fr)',
              gap: 6,
              background: 'var(--bg-surface-recessed)',
              padding: 5,
              borderRadius: 999,
            }}
          >
            {(['content', 'code', 'sheet', 'batch'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                style={{
                  border: 'none',
                  borderRadius: 999,
                  padding: '8px 6px',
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
                <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Brand / Store Name</label>
                <input className="input-recessed-box" value={data.brandName} onChange={(e) => setData({ ...data, brandName: e.target.value })} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Product / Card Title</label>
                <input className="input-recessed-box" value={data.title} onChange={(e) => setData({ ...data, title: e.target.value })} />
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Subtitle / Variant</label>
                <input className="input-recessed-box" value={data.subtitle} onChange={(e) => setData({ ...data, subtitle: e.target.value })} />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Net Weight / Qty</label>
                  <input className="input-recessed-box" placeholder="250g" value={data.netWeight} onChange={(e) => setData({ ...data, netWeight: e.target.value })} />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>MRP (Rs.)</label>
                  <input className="input-recessed-box" placeholder="299" value={data.mrp} onChange={(e) => setData({ ...data, mrp: e.target.value })} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Mfg Date</label>
                  <input type="date" className="input-recessed-box" value={data.mfgDate} onChange={(e) => setData({ ...data, mfgDate: e.target.value })} />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Shelf Life (Months)</label>
                  <input type="number" min={0} max={60} className="input-recessed-box" value={data.shelfLifeMonths} onChange={(e) => setData({ ...data, shelfLifeMonths: parseInt(e.target.value, 10) || 0 })} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>14-Digit FSSAI Lic.</label>
                  <input className="input-recessed-box" placeholder="21524088001234" value={data.fssaiNumber} onChange={(e) => setData({ ...data, fssaiNumber: e.target.value })} />
                </div>
                <div>
                  <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }} id="dietary-label">
                    FSSAI Dietary Mark
                  </span>
                  <div className="segmented-group" role="radiogroup" aria-labelledby="dietary-label" style={{ marginTop: 6 }}>
                    {(
                      [
                        ['none', 'None'],
                        ['veg', 'Veg'],
                        ['non-veg', 'Non-Veg'],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={data.dietaryMark === value}
                        className="segmented-option"
                        onClick={() => setData({ ...data, dietaryMark: value })}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div>
                <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Ingredients / Care Instructions</label>
                <textarea rows={3} className="input-recessed-box" style={{ resize: 'vertical' }} value={data.bodyText} onChange={(e) => setData({ ...data, bodyText: e.target.value })} />
              </div>
              {(data.templateId.startsWith('apparel-') || data.careSymbols !== undefined) && (
                <div>
                  <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                    Care Symbols — text picker (ISO 3758 in words, not glyphs)
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                    {CARE_OPTIONS.map((opt) => {
                      const on = (data.careSymbols || []).includes(opt.key);
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          aria-pressed={on}
                          onClick={() => {
                            const cur = data.careSymbols || [];
                            setData({
                              ...data,
                              careSymbols: on ? cur.filter((k) => k !== opt.key) : [...cur, opt.key],
                            });
                          }}
                          style={{
                            fontSize: 12,
                            fontWeight: 600,
                            padding: '7px 12px',
                            borderRadius: 9999,
                            border: `1px solid ${on ? 'var(--accent-orange-solid)' : 'rgba(17,18,21,0.12)'}`,
                            background: on ? 'var(--accent-orange-solid)' : '#FFFFFF',
                            color: on ? '#FFFFFF' : 'var(--ink-primary)',
                            cursor: 'pointer',
                            flexShrink: 0,
                          }}
                        >
                          {on ? '✓ ' : ''}{opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <div>
                <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Back-Side Text (Duplex)</label>
                <textarea
                  rows={3}
                  className="input-recessed-box"
                  style={{ resize: 'vertical' }}
                  placeholder="Shown on the back of double-sided cards — care, returns, or a thank-you note."
                  value={data.backText || ''}
                  onChange={(e) => setData({ ...data, backText: e.target.value })}
                />
              </div>
            </div>
          )}

          {activeTab === 'code' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }} id="code-type-label">
                  Barcode or Smart QR Mode
                </span>
                <div className="segmented-group" role="radiogroup" aria-labelledby="code-type-label" style={{ marginTop: 6 }}>
                  {(
                    [
                      ['none', 'None', 'No code on the label'],
                      ['code128', 'Code 128', 'SKU / FNSKU / AWB barcode'],
                      ['ean13', 'EAN-13', 'Retail POS barcode'],
                      ['upc-a', 'UPC-A', 'US retail barcode'],
                      ['qr-upi', 'UPI QR', 'UPI instant payment'],
                      ['qr-whatsapp', 'WhatsApp QR', '1-scan reorder'],
                      ['qr-url', 'URL QR', 'Website / review link'],
                      ['qr-wifi', 'Wi-Fi QR', 'Guest Wi-Fi connect'],
                    ] as const
                  ).map(([value, label, hint]) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={data.codeType === value}
                      className="segmented-option"
                      title={hint}
                      onClick={() => setData({ ...data, codeType: value as LabelData['codeType'] })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {data.codeType !== 'none' && (
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                    {data.codeType === 'qr-upi' ? 'Merchant UPI ID (VPA)' : data.codeType === 'qr-whatsapp' ? 'WhatsApp Number (with 91 country code)' : 'Barcode / URL Value'}
                  </label>
                  <input className="input-recessed-box" value={data.codeValue} onChange={(e) => setData({ ...data, codeValue: e.target.value })} />
                </div>
              )}
              {data.codeType === 'qr-upi' && (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Payee Name</label>
                    <input className="input-recessed-box" value={data.upiPayeeName} onChange={(e) => setData({ ...data, upiPayeeName: e.target.value })} />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Fixed Amount (Rs.)</label>
                    <input className="input-recessed-box" placeholder="Optional" value={data.upiAmount} onChange={(e) => setData({ ...data, upiAmount: e.target.value })} />
                  </div>
                </div>
              )}
              {data.codeType === 'qr-whatsapp' && (
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Pre-Filled Customer Reorder Message</label>
                  <input className="input-recessed-box" value={data.whatsappMessage} onChange={(e) => setData({ ...data, whatsappMessage: e.target.value })} />
                </div>
              )}
              {data.codeType === 'qr-wifi' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Wi-Fi Network Name (SSID)</label>
                    <input className="input-recessed-box" value={data.wifiSsid || ''} onChange={(e) => setData({ ...data, wifiSsid: e.target.value })} />
                  </div>
                  <div>
                    <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Wi-Fi Password</label>
                    <input className="input-recessed-box" value={data.wifiPassword || ''} onChange={(e) => setData({ ...data, wifiPassword: e.target.value })} />
                  </div>
                  <div>
                    <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Security</span>
                    <div className="segmented-group" style={{ marginTop: 6 }}>
                      {(['WPA', 'WEP', 'nopass'] as const).map((v) => (
                        <button
                          key={v}
                          type="button"
                          role="radio"
                          aria-checked={(data.wifiAuth || 'WPA') === v}
                          className="segmented-option"
                          onClick={() => setData({ ...data, wifiAuth: v })}
                        >
                          {v === 'nopass' ? 'Open' : v}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginTop: 8, cursor: 'pointer' }}>
                <input type="checkbox" checked={data.monochromeThermal} onChange={(e) => setData({ ...data, monochromeThermal: e.target.checked })} />
                Monochrome Thermal Ink-Saver Mode (Pure B&W)
              </label>
            </div>
          )}

          {activeTab === 'sheet' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }} id="preset-label">
                  Physical Paper / Thermal Preset
                </span>
                <div className="preset-listbox" role="listbox" aria-labelledby="preset-label" style={{ marginTop: 6 }}>
                  {presetGroups.map((group) => (
                    <div key={group.cat}>
                      <div className="preset-group-label">{group.cat}</div>
                      {group.items.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          role="option"
                          aria-selected={preset.id === s.id}
                          className="preset-option"
                          onClick={() => {
                            setPreset(s);
                            setSkippedSlots(new Set());
                          }}
                        >
                          <span>{s.name}</span>
                          <span className="preset-size">
                            {s.labelWidthMm}×{s.labelHeightMm} mm · {s.cols * s.rows} per sheet · {s.code}
                          </span>
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
              <div style={{ background: 'var(--bg-surface-recessed)', padding: 14, borderRadius: 14, fontFamily: 'var(--font-mono)', fontSize: 12, lineHeight: 1.6 }}>
                <div>Page: {preset.pageWidthMm} × {preset.pageHeightMm} mm</div>
                <div>Grid: {preset.cols} cols × {preset.rows} rows ({totalSlots}/sheet)</div>
                <div>Slot: {preset.labelWidthMm} × {preset.labelHeightMm} mm</div>
                <div>Margins: T {preset.marginTopMm}mm · L {preset.marginLeftMm}mm</div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={duplexEnabled} onChange={(e) => setDuplexEnabled(e.target.checked)} />
                Double-sided (Duplex) — paired front + mirrored back pages, 2 mm bleed
              </label>
              {skippedSlots.size > 0 && (
                <button className="btn-tactile" onClick={() => setSkippedSlots(new Set())}>
                  <RotateCcw size={14} /> Restore {skippedSlots.size} Skipped Slot(s)
                </button>
              )}
              <hr className="dotted-divider" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>Custom Grid Builder</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  {(
                    [
                      ['pageW', 'Page Width (mm)'],
                      ['pageH', 'Page Height (mm)'],
                      ['cols', 'Columns'],
                      ['rows', 'Rows'],
                      ['marginLeft', 'Margin Left (mm)'],
                      ['marginTop', 'Margin Top (mm)'],
                      ['gapX', 'Gap X (mm)'],
                      ['gapY', 'Gap Y (mm)'],
                      ['corner', 'Corner Radius (mm)'],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>{label}</label>
                      <input
                        type="number"
                        step={key === 'cols' || key === 'rows' ? 1 : 0.5}
                        min={0}
                        className="input-recessed-box"
                        value={customForm[key]}
                        onChange={(e) => setCustomForm({ ...customForm, [key]: parseFloat(e.target.value) || 0 })}
                      />
                    </div>
                  ))}
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={customForm.autoLabel} onChange={(e) => setCustomForm({ ...customForm, autoLabel: e.target.checked })} />
                  Auto-compute label size from page / margins / gaps
                </label>
                {customForm.autoLabel ? (
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-secondary)' }}>
                    Label: {Math.round(computedLabelW * 10) / 10} × {Math.round(computedLabelH * 10) / 10} mm
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Label Width (mm)</label>
                      <input type="number" step={0.5} min={1} className="input-recessed-box" value={customForm.labelW} onChange={(e) => setCustomForm({ ...customForm, labelW: parseFloat(e.target.value) || 1 })} />
                    </div>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Label Height (mm)</label>
                      <input type="number" step={0.5} min={1} className="input-recessed-box" value={customForm.labelH} onChange={(e) => setCustomForm({ ...customForm, labelH: parseFloat(e.target.value) || 1 })} />
                    </div>
                  </div>
                )}
                <button className="btn-tactile" onClick={applyCustomGrid}>
                  Apply Custom Grid
                </button>
              </div>
            </div>
          )}

          {activeTab === 'batch' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                  Paste CSV — header row: title, subtitle, brandName, codeValue, mrp, netWeight, mfgDate, shelfLifeMonths, fssaiNumber, dietaryMark, codeType
                </label>
                <textarea
                  rows={6}
                  className="input-recessed-box"
                  style={{ resize: 'vertical', fontFamily: 'var(--font-mono)', fontSize: 12 }}
                  placeholder={'title,subtitle,codeValue,mrp\nHomestyle Pickle,100% Preservative Free,8901234560013,299'}
                  value={batchText}
                  onChange={(e) => setBatchText(e.target.value)}
                />
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button className="btn-tactile" style={{ padding: '8px 14px', fontSize: 12 }} onClick={handleParseBatch}>
                  <FileText size={14} /> Parse CSV
                </button>
                <button
                  className="btn-tactile"
                  style={{ padding: '8px 14px', fontSize: 12 }}
                  onClick={() => {
                    setBatchText(SAMPLE_CSV);
                    setBatchRows(parseCsvBatch(SAMPLE_CSV, data));
                  }}
                >
                  Load sample
                </button>
                <button
                  className="btn-tactile"
                  style={{ padding: '8px 14px', fontSize: 12 }}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={14} /> Upload .csv
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    handleBatchFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                {batchRows.length > 0 && (
                  <button className="btn-tactile" style={{ padding: '8px 14px', fontSize: 12 }} onClick={() => setBatchRows([])}>
                    <X size={14} /> Clear batch
                  </button>
                )}
              </div>
              <div style={{ background: 'var(--bg-surface-recessed)', padding: 14, borderRadius: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={serialEnabled} onChange={(e) => setSerialEnabled(e.target.checked)} />
                  Auto-serialization — sequential codes on every label
                </label>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <label style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                    Prefix:{' '}
                    <input value={serialPrefix} onChange={(e) => setSerialPrefix(e.target.value)} style={{ width: 52, padding: '4px 8px', borderRadius: 8, border: '1px solid #ccc' }} />
                  </label>
                  <label style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                    Start at:{' '}
                    <input type="number" min={0} value={serialStart} onChange={(e) => setSerialStart(parseInt(e.target.value, 10) || 1)} style={{ width: 70, padding: '4px 8px', borderRadius: 8, border: '1px solid #ccc' }} />
                  </label>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-secondary)' }}>
                    {serialEnabled && serializedBatch.length > 0
                      ? `e.g. ${serializedBatch[0].serialNumber} → ${serializedBatch[serializedBatch.length - 1].serialNumber}`
                      : 'e.g. #0001 → #0030'}
                  </span>
                </div>
              </div>
              {serializedBatch.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)' }}>
                    {serializedBatch.length} row(s) — fills sequential slots across multi-page PDFs. Click a row to inspect it.
                  </div>
                  {serializedBatch.slice(0, 10).map((row, i) => (
                    <button
                      key={i}
                      className="btn-tactile"
                      style={{ justifyContent: 'space-between', padding: '8px 12px', fontSize: 12 }}
                      onClick={() => setData(row)}
                    >
                      <span style={{ fontFamily: 'var(--font-mono)' }}>{row.serialNumber || `#${i + 1}`}</span>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, textAlign: 'left', marginLeft: 8 }}>{row.title}</span>
                      <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--ink-secondary)' }}>{row.codeValue}</span>
                    </button>
                  ))}
                  {serializedBatch.length > 10 && (
                    <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>…and {serializedBatch.length - 10} more rows.</div>
                  )}
                </div>
              )}
            </div>
          )}
        </aside>

        <section
          className="tactile-card print-area"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'var(--bg-surface-recessed)',
            backgroundImage: 'radial-gradient(circle, rgba(17, 18, 21, 0.10) 1px, transparent 1.3px)',
            backgroundSize: '14px 14px',
            overflow: 'auto',
          }}
        >
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-secondary)', marginBottom: 14 }}>
            {viewMode === 'sheet'
              ? side === 'back'
                ? 'BACK SIDE — MIRRORED FOR FLIP ON LONG EDGE · CLICK ANY SLOT TO SKIP IT'
                : 'CLICK ANY SLOT BELOW TO SKIP ALREADY-PEELED STICKERS ON PARTIAL SHEETS'
              : `SINGLE LABEL INSPECTOR · ${preset.labelWidthMm} × ${preset.labelHeightMm} MM${side === 'back' ? ' · BACK SIDE' : ''}`}
          </div>
          {viewMode === 'single' ? (
            <div
              className="single-label-card"
              style={{
                /* The label fills its inspector: render at 4.6 px/mm, then
                   transform-scale the whole card (fonts, code and all) to
                   contain 900×760 — the section is 938×822 at 1920px, so
                   a wide label (Avery 5371) fills ~96% of its width and
                   a tall label (4×6 thermal) fills ~92% of its height.
                   The old 760×460 box left a tall label at ~32% width. */
                width:
                  preset.labelWidthMm *
                  Math.min(900 / preset.labelWidthMm, 760 / preset.labelHeightMm),
                height:
                  preset.labelHeightMm *
                  Math.min(900 / preset.labelWidthMm, 760 / preset.labelHeightMm),
                borderRadius: 14,
                overflow: 'hidden',
                boxShadow: '0 14px 34px rgba(17,18,21,0.12)',
                border: '1px solid var(--border-hairline)',
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  width: preset.labelWidthMm * 4.6,
                  height: preset.labelHeightMm * 4.6,
                  transform: `scale(${
                    Math.min(900 / preset.labelWidthMm, 760 / preset.labelHeightMm) / 4.6
                  })`,
                  transformOrigin: 'top left',
                }}
              >
                {renderLabelCard(data, false, side === 'back', singleInnerRef, singleFit)}
              </div>
            </div>
          ) : (
            <div
              ref={sheetGridRef}
              style={{
                width: '100%',
                maxWidth: 720,
                aspectRatio: `${preset.pageWidthMm} / ${preset.pageHeightMm}`,
                background: '#FFFFFF',
                boxShadow: '0 16px 40px rgba(17,18,21,0.12)',
                padding: `${(preset.marginTopMm / preset.pageHeightMm) * 100}% ${(preset.marginLeftMm / preset.pageWidthMm) * 100}%`,
                display: 'grid',
                // minmax(0, 1fr): tracks must NOT grow to the unscaled
                // label's min-content size, or the sheet loses its page
                // proportions and the slots lose the label aspect.
                gridTemplateColumns: `repeat(${preset.cols}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${preset.rows}, minmax(0, 1fr))`,
                gap: `${(preset.gapYMm / preset.pageHeightMm) * 100}% ${(preset.gapXMm / preset.pageWidthMm) * 100}%`,
              }}
            >
              {Array.from({ length: totalSlots }, (_, idx) => {
                const isSkipped = skippedSlots.has(idx);
                const item = itemForSlot(idx);
                return (
                  <div
                    key={idx}
                    onClick={() => toggleSlotSkip(idx)}
                    title={isSkipped ? 'Click to restore slot' : 'Click to skip used slot'}
                    style={{
                      border: showCutGuides ? '1px dashed rgba(17, 18, 21, 0.22)' : '1px solid transparent',
                      // No radius on the slot itself: the label carries
                      // its own radius (a circle for round presets). The
                      // old slot radius sliced round labels and clipped
                      // corners at small widths.
                      borderRadius: 0,
                      cursor: 'pointer',
                      position: 'relative',
                      opacity: isSkipped ? 0.22 : 1,
                      transition: 'opacity 0.15s ease',
                      overflow: 'hidden',
                      // Flex-centred: the scaled label sits dead-centre
                      // in its slot, equal space on all sides.
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {item ? (
                      <div
                        style={{
                          width: preset.labelWidthMm * 4.6,
                          height: preset.labelHeightMm * 4.6,
                          transform: `scale(${sheetScale})`,
                          transformOrigin: 'center center',
                          flexShrink: 0,
                        }}
                      >
                        {renderLabelCard(item, preset.labelHeightMm < 40, side === 'back')}
                      </div>
                    ) : (
                      <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--ink-muted)' }}>
                        —
                      </div>
                    )}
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

      {/* Print-Ready checklist — read it before you export */}
      <div className="print-checklist" style={{ maxWidth: 1400, width: '100%', margin: '0 auto', padding: '0 24px 24px' }}>
        <div className="tactile-card" style={{ padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            <span style={{ fontWeight: 600, fontSize: 15 }}>Print-Ready Checklist</span>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-secondary)' }}>
              {pagesCount} page{pagesCount === 1 ? '' : 's'} · {activeCount}/{totalSlots} slots on this sheet
            </span>
          </div>
          <p style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--ink-secondary)', margin: '0 0 12px' }}>
            One-tap print: tap <strong>Print</strong> and your phone or computer&apos;s print dialog does the
            rest — it lists AirPrint printers on iPhone and Android system printers, including portable
            Bluetooth / Wi-Fi printers. Browsers can&apos;t talk to a Bluetooth printer directly, so the
            system dialog is the route; nothing uploads, the sheet prints at 100% scale.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
            {[
              { ok: true, text: 'PDF exports at 100% scale — print “Actual Size”, never “Fit to page”.' },
              { ok: calibrationDone, text: calibrationDone ? `Calibration set: X ${calibration.xMm} mm, Y ${calibration.yMm} mm.` : 'Calibration not set — offsets are 0, 0 mm. Run the 20 mm ruler test if prints drift.' },
              { ok: showCutGuides, text: showCutGuides ? 'Cut guides on — dashed lines show where to cut.' : 'Cut guides off — turn them on to see cut lines.' },
              { ok: skippedSlots.size === 0, text: skippedSlots.size === 0 ? 'No skipped slots — full sheet will print.' : `${skippedSlots.size} slot${skippedSlots.size === 1 ? '' : 's'} skipped for your partial sheet.` },
              { ok: batchActive, text: batchActive ? `Batch: ${serializedBatch.length} rows across ${pagesCount} page${pagesCount === 1 ? '' : 's'}.` : 'Single label — add a batch in the Batch tab for multi-page runs.' },
            ].map((item, i) => (
              <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, lineHeight: 1.45, color: 'var(--ink-secondary)' }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: item.ok ? '#15803D' : '#B45309', flexShrink: 0 }}>
                  {item.ok ? '✓' : '!'}
                </span>
                <span>{item.text}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Sticky export bar — always reachable, even on a phone */}
      <div id="export-bar" className="export-bar" style={{ bottom: 26 }}>
        <span className="export-summary">
          {preset.name} · {preset.labelWidthMm}×{preset.labelHeightMm} mm · {pagesCount} page{pagesCount === 1 ? '' : 's'}
        </span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn-vermilion" onClick={handlePrint} title="Print this sheet now — one tap">
            <Printer size={16} /> Print
          </button>
          <button className="btn-tactile" onClick={() => void handleExportPng()} disabled={isExporting}>
            <ImageIcon size={15} /> PNG 300 DPI
          </button>
          <button className="btn-tactile" onClick={() => void handleExportSvg()} disabled={isExporting}>
            <FileText size={15} /> SVG
          </button>
          <button className="btn-tactile" onClick={() => void handleExportPdf()} disabled={isExporting}>
            <Download size={15} />
            {isExporting ? 'Rendering…' : 'Export 100% PDF'}
          </button>
        </div>
      </div>
    </div>
  );
};
