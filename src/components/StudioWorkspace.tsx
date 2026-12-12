import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  ArrowLeftRight,
  BookOpen,
  Check,
  Cloud,
  Copy,
  Crop,
  Download,
  Eye,
  FileText,
  Grid,
  Image as ImageIcon,
  Languages,
  Link2,
  LogIn,
  LogOut,
  MessageCircle,
  Printer,
  RotateCcw,
  RotateCw,
  Save,
  ScanLine,
  Share2,
  Shuffle,
  Sliders,
  Trash2,
  Undo2,
  Redo2,
  Upload,
  X,
  Zap,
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
  effectiveCodeValue,
  effectiveCornerRadiusMm,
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
  exportAlignmentTestPdf,
  exportCalibrationTestPdf,
  exportSheetToPdf,
  exportTestRowPdf,
} from '../engine/pdfExporter';
import { exportLabelPng, exportLabelSvg, exportLabelsToZip, renderLabelPngBlob } from '../engine/imageExporter';
import { randomSampleForTemplate, randomSampleChips } from '../engine/randomSamples';
import { Rulers } from './Rulers';
import {
  AUTO_NUMBER_PRESETS,
  BORDER_STYLES,
  DisplayUnits,
  EMBLEMS,
  LANGUAGES,
  MAX_SAFETY_ICONS,
  PALETTES,
  PATTERNS,
  SAFETY_ICONS,
  SAFETY_ICON_MIN_HEIGHT_MM,
  formatDim,
  isValidVpa,
  languageDef,
  paletteColor,
  validateCode128,
  validateEan13,
  validateQrPayload,
  validateUpcA,
} from '../engine/labelExtras';
import type { EmblemId, LabelLanguage } from '../engine/labelExtras';
import { SafetyIcon, SafetyIconRow } from './SafetyIcons';
import { Emblem } from './Emblems';
import { BatchModal } from './BatchModal';
import type { BatchTableRow } from '../engine/batchParse';
import { ShareModal } from './ShareModal';
import { CalibrationModal } from './CalibrationModal';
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
  // Footer spacer height (measured, not guessed): the fixed footer wraps
  // to 2 rows at 1920px (~238px) but 3–4 rows on wider / narrower
  // viewports (~340px), and the old fixed 280px spacer left the bottom
  // ~60px of content hidden behind it at max scroll — inspector fields
  // half-cut behind the footer. A ResizeObserver keeps the spacer at
  // footer height + the 26px bottom ruler + 8px air, so the last sheet
  // row and the checklist always scroll fully into view. Until the
  // first measurement the CSS fallback (280px / 620px mobile) applies.
  const footerRef = useRef<HTMLElement | null>(null);
  const [footerHeight, setFooterHeight] = useState(0);
  useLayoutEffect(() => {
    const el = footerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const measure = () => setFooterHeight(el.getBoundingClientRect().height);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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
  const [data, setDataRaw] = useState<LabelData>(initialTemplate.defaultData);
  // Undo / redo for label-field edits (last 20 edits). setData is the
  // only writer — every edit pushes the previous value onto the stack.
  const [undoStack, setUndoStack] = useState<LabelData[]>([]);
  const [redoStack, setRedoStack] = useState<LabelData[]>([]);
  const [customized, setCustomized] = useState(false);
  const setData = (next: LabelData) => {
    setUndoStack((prev) => [...prev.slice(-19), data]);
    setRedoStack([]);
    setCustomized(true);
    setDataRaw(next);
  };
  const undo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setRedoStack((r) => [data, ...r].slice(0, 20));
    setUndoStack((u) => u.slice(0, -1));
    setDataRaw(prev);
  };
  const redo = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[0];
    setUndoStack((u) => [...u.slice(-19), data]);
    setRedoStack((r) => r.slice(1));
    setDataRaw(next);
  };
  // Inspector tabs: Content / Style / Sheet & Grid (the old code/batch
  // tabs live inside Content and in the Batch modal now).
  const [activeTab, setActiveTab] = useState<'content' | 'style' | 'sheet'>('content');
  const [units, setUnits] = useState<DisplayUnits>('mm');
  const [exactQty, setExactQty] = useState<number | null>(null);
  const [exactQtyInput, setExactQtyInput] = useState('');
  const [scanReport, setScanReport] = useState<{ label: string; ok: boolean; detail: string }[] | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showCalibrationModal, setShowCalibrationModal] = useState(false);
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [showPrintGuide, setShowPrintGuide] = useState(false);
  const [showAutoDates, setShowAutoDates] = useState(true);
  const [shelfChip, setShelfChip] = useState<string>('');
  const [mixSeed, setMixSeed] = useState(0);
  const logoInputRef = useRef<HTMLInputElement>(null);
  // Saved printer profiles (localStorage, per-printer X/Y nudge + name).
  const [printerProfiles, setPrinterProfiles] = useState<{ name: string; xMm: number; yMm: number }[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('uplyt_printer_profiles') || '[]') as { name: string; xMm: number; yMm: number }[];
    } catch {
      return [];
    }
  });
  const [activeProfile, setActiveProfile] = useState('');
  const [profileName, setProfileName] = useState('');
  const [startSlot, setStartSlot] = useState(0);
  const [paperFilter, setPaperFilter] = useState<'all' | 'Letter' | 'A4' | 'Thermal' | 'Custom'>('all');
  const [gridForm, setGridForm] = useState({ cols: 0, rows: 0, labelW: 0, labelH: 0, gapX: 0, gapY: 0, marginTop: 0, marginLeft: 0 });
  const [gridMsg, setGridMsg] = useState('');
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
  /* Print exact-scale zoom for the sheet: the sheet is drawn on screen at
     sheetGridWidth px for a pageWidthMm-wide page; true print is 96dpi
     (3.7795 px/mm), so zooming the grid by
     (pageWidthMm × 96/25.4) / sheetGridWidth px prints it at true size.
     Measured in the same effect as sheetScale (same ResizeObserver). */
  const [sheetPrintZoom, setSheetPrintZoom] = useState(1);
  /* Print layout width of the sheet grid (border-box px). The grid is
     width:100% / max-width:720 on screen; in print its containing block
     is the page, so for a 4×6 page it would lay out at 384px and the
     zoom below would shrink it to ~205px. Forcing the print width to
     the measured screen width keeps the zoom ratio exact for every
     preset and viewport (for A4/Letter the grid is already capped at
     720px in print, so this is a no-op there). */
  const [sheetPrintWidth, setSheetPrintWidth] = useState(720);
  /* Print layout height of the sheet grid (pre-zoom px). Same reason as
     the width pin: in print layout the grid's % row-gaps / aspect-ratio
     resolve against the page box and the grid grows ~30% too tall on
     multi-row presets (measured: an A4 40-up sheet laid out 1327px
     instead of 1018px and spilled onto a second page). Pinning the
     height to the measured screen width × page aspect makes the 1fr
     rows divide a definite height, so the sheet stays exactly one page. */
  const [sheetPrintHeight, setSheetPrintHeight] = useState(720);
  /* Print padding/gaps (pre-zoom px, measured from the screen layout).
     The grid's padding/gaps are % values, and % padding resolves against
     the CONTAINING BLOCK's width — the print-area, which is ~890px on a
     1920px screen but only the 793.7px page in print. Left to resolve in
     print, the top margin shrinks ~2mm and the row pitch grows ~0.4mm
     per row (measured on a 40-up A4 sheet: first slot top 8.55mm instead
     of the screen's 10.49mm, pitch 28.18mm instead of 27.8mm, last row
     3.2mm low). Pinning the used screen px values makes print an exact
     scaled copy of the screen layout. Read from computed style so the
     values are the real used ones at this viewport. */
  const [sheetPrintPad, setSheetPrintPad] = useState({ x: 0, y: 0 });
  const [sheetPrintGap, setSheetPrintGap] = useState({ x: 0, y: 0 });
  useLayoutEffect(() => {
    const measure = () => {
      const el = sheetGridRef.current;
      if (!el) return;
      const gw = el.clientWidth;
      const gh = el.clientHeight;
      if (gw <= 0 || gh <= 0) return;
      setSheetPrintZoom((preset.pageWidthMm * 96) / 25.4 / gw);
      setSheetPrintWidth(gw);
      setSheetPrintHeight((gw * preset.pageHeightMm) / preset.pageWidthMm);
      const cs = getComputedStyle(el);
      setSheetPrintPad({ x: parseFloat(cs.paddingLeft) || 0, y: parseFloat(cs.paddingTop) || 0 });
      setSheetPrintGap({ x: parseFloat(cs.columnGap) || 0, y: parseFloat(cs.rowGap) || 0 });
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
        bleedMm: data.bleedMm ?? (duplexEnabled ? 2 : 0),
        cropMarks: data.cropMarks ?? showCutGuides,
        exactQty: exactQty || undefined,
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

  /** ZIP export: all labels as 300 DPI PNGs in one .zip. */
  const handleExportZip = async () => {
    setIsExporting(true);
    setExportNote('');
    try {
      const items = batchActive ? serializedBatch : Array.from({ length: exactQty || totalSlots }, () => data);
      const n = await exportLabelsToZip(preset, items, data.title || initialTemplate.title);
      setExportNote(`ZIP exported — ${n} label PNG(s) at 300 DPI.`);
    } catch {
      setExportNote('ZIP export failed in this browser — please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  /** Test Row 1: export only the first row of labels. */
  const handleTestRowPdf = async () => {
    setIsExporting(true);
    setExportNote('');
    try {
      await exportTestRowPdf(preset, data, skippedSlots, calibration, showCutGuides, batchActive ? serializedBatch : undefined);
      setExportNote(`Test row exported — ${preset.cols} label(s), the rest of the sheet is untouched.`);
    } catch {
      setExportNote('Test-row export failed — please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  /** Low-Ink Alignment Test Grid (1-page PDF) + guided calibration modal. */
  const handleTestGridPdf = () => {
    try {
      exportAlignmentTestPdf(preset);
    } catch {
      /* the modal still opens even if the download is blocked */
    }
    setShowCalibrationModal(true);
  };

  /** Nudge the print offset by 0.5 mm (calibration modal buttons). */
  const handleNudge = (dx: number, dy: number) => {
    const next = { xMm: Math.round((calibration.xMm + dx) * 10) / 10, yMm: Math.round((calibration.yMm + dy) * 10) / 10 };
    setCalibration(next);
    try {
      localStorage.setItem('uplyt_calibration', JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
    if (activeProfile) {
      const updated = printerProfiles.map((p) => (p.name === activeProfile ? { ...p, ...next } : p));
      setPrinterProfiles(updated);
      try {
        localStorage.setItem('uplyt_printer_profiles', JSON.stringify(updated));
      } catch {
        /* storage unavailable */
      }
    }
  };

  const savePrinterProfile = () => {
    const name = profileName.trim();
    if (!name) return;
    const next = [...printerProfiles.filter((p) => p.name !== name), { name, xMm: calibration.xMm, yMm: calibration.yMm }];
    setPrinterProfiles(next);
    setActiveProfile(name);
    setProfileName('');
    try {
      localStorage.setItem('uplyt_printer_profiles', JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
  };

  const applyPrinterProfile = (name: string) => {
    const p = printerProfiles.find((x) => x.name === name);
    if (!p) return;
    setActiveProfile(name);
    setCalibration({ xMm: p.xMm, yMm: p.yMm });
    try {
      localStorage.setItem('uplyt_calibration', JSON.stringify({ xMm: p.xMm, yMm: p.yMm }));
    } catch {
      /* storage unavailable */
    }
  };

  /** Scan-Test: validate every barcode checksum + every QR payload on the sheet. */
  const handleScanTest = () => {
    const items = batchActive ? serializedBatch : Array.from({ length: exactQty || totalSlots }, (_, i) => data);
    const report = items.slice(0, totalSlots).map((item, i) => {
      const label = `Label ${i + 1}${item.serialNumber ? ` (${item.serialNumber})` : ''}`;
      if (item.codeType === 'ean13') {
        const ok = validateEan13(effectiveCodeValue(item));
        return { label, ok, detail: ok ? `EAN-13 ${effectiveCodeValue(item)} — checksum valid` : `EAN-13 ${effectiveCodeValue(item)} — CHECKSUM FAIL` };
      }
      if (item.codeType === 'upc-a') {
        const ok = validateUpcA(effectiveCodeValue(item));
        return { label, ok, detail: ok ? `UPC-A ${effectiveCodeValue(item)} — checksum valid` : `UPC-A ${effectiveCodeValue(item)} — CHECKSUM FAIL` };
      }
      if (item.codeType === 'code128') {
        const ok = validateCode128(effectiveCodeValue(item));
        return { label, ok, detail: ok ? `Code 128 ${effectiveCodeValue(item)} — valid` : 'Code 128 — empty or invalid characters' };
      }
      if (item.codeType.startsWith('qr-')) {
        const payload = buildSmartQrPayload(item);
        const ok = validateQrPayload(payload);
        return { label, ok, detail: ok ? `QR payload parses — ${payload.slice(0, 48)}${payload.length > 48 ? '…' : ''}` : 'QR payload is empty or invalid' };
      }
      return { label, ok: true, detail: 'No code on this label' };
    });
    setScanReport(report);
    setExportNote(
      `${report.filter((r) => r.ok).length}/${report.length} codes pass validation. This is a checksum + payload check — it does not mean a phone has scanned them.`
    );
  };

  /** Mix Flavors: re-randomise the samples across all labels on the sheet. */
  const handleMixFlavors = () => {
    const seed = (Math.random() * 0xffffffff) >>> 0;
    setMixSeed(seed);
    setData(randomSampleForTemplate(initialTemplate, seed, data.language));
    setExportNote('Mixed — every label on the sheet has a fresh random sample. Press again to re-mix.');
  };

  /** WhatsApp Proof: share the proof PNG via Web Share, else download + wa.me. */
  const handleWhatsAppProof = async () => {
    setIsExporting(true);
    try {
      const blob = await renderLabelPngBlob(preset, data);
      const file = new File([blob], `Uplyt-proof-${preset.code}.png`, { type: 'image/png' });
      const msg = `Here's my label proof — ${data.title || 'Uplyt label'} on ${preset.name}. Printed at 100% Actual Size.`;
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], text: msg, title: 'Uplyt label proof' });
        setExportNote('Proof shared via your device share sheet.');
      } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
        setExportNote('Proof PNG downloaded — attach it in the WhatsApp chat that just opened. The image was not sent automatically.');
      }
    } catch {
      setExportNote('Proof share was cancelled or is not supported in this browser.');
    } finally {
      setIsExporting(false);
    }
  };

  /** Brand logo upload (PNG/JPG/SVG, client-side only). SVG is rasterised
   * to PNG on a canvas first, so the PDF can embed it with addImage. */
  const handleLogoUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      if (file.type === 'image/svg+xml' || result.startsWith('data:image/svg')) {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || 400;
          canvas.height = img.naturalHeight || 200;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(img, 0, 0);
          setData({ ...data, logoDataUrl: canvas.toDataURL('image/png'), emblem: '' });
        };
        img.src = result;
      } else {
        setData({ ...data, logoDataUrl: result, emblem: '' });
      }
    };
    reader.readAsDataURL(file);
  };

  /** Start at slot on Page 1: skip the already-used stickers. */
  const applyStartSlot = (n: number) => {
    setStartSlot(n);
    setSkippedSlots(new Set(Array.from({ length: n }, (_, i) => i)));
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
  /* "Margins Safe" computed for real from the slot geometry: the grid
     must fit inside the page with non-negative margins on every side.
     (It used to be a hard-coded green badge.) */
  const gridW = preset.marginLeftMm * 2 + preset.cols * preset.labelWidthMm + (preset.cols - 1) * preset.gapXMm;
  const gridH = preset.marginTopMm * 2 + preset.rows * preset.labelHeightMm + (preset.rows - 1) * preset.gapYMm;
  const marginsSafe =
    preset.marginLeftMm >= 0 &&
    preset.marginTopMm >= 0 &&
    gridW <= preset.pageWidthMm + 0.01 &&
    gridH <= preset.pageHeightMm + 0.01;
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
    const serifFont = 'var(--font-serif)';
    const scriptFont = 'var(--font-script)';
    const langFont = languageDef(item.language).fontVar;
    const isIndic = (item.language || 'en') !== 'en';
    const typoFont =
      item.typography === 'editorial' ? serifFont : item.typography === 'mono' ? 'var(--font-mono)' : 'var(--font-sans)';
    const titleFont = isIndic
      ? langFont
      : layout === 'script-rules' || layout === 'qr-script'
        ? scriptFont
        : layout === 'centred-serif' || item.typography === 'editorial'
          ? serifFont
          : item.typography === 'mono'
            ? 'var(--font-mono)'
            : 'var(--font-sans)';
    const centreAll = item.alignment === 'center' || (layout === 'centred-serif' && item.alignment !== 'left');
    const ruled = layout === 'ruled-grid' || layout === 'script-rules';
    const showStat = (layout === 'ruled-grid' || layout === 'stamp') && Boolean(item.statValue);
    const colourBand = layout === 'colour-block';
    // Inner padding MUST clear the 4% safe-margin boundary on every
    // side. The old fixed 16px (8px compact) was 3.5% of a 99.1mm
    // label's width — LESS than the 4% boundary inset — so the dashed
    // line struck through the first glyph of every line (the "T" of
    // THE PICKLE PANTRY, the "M" of Mfg) on screen and in print, and
    // the footer sat on the bottom dashed line. Padding is now
    // 7% of the label width horizontally and 10% of the height
    // vertically (the label is drawn at 4.6px/mm, then scaled whole
    // by the slot / single-view transform, so mm-derived px is exact
    // at every zoom). Floors keep tiny labels readable.
    const padV = Math.max(8, Math.round(preset.labelHeightMm * 0.1 * 4.6));
    const padH = Math.max(10, Math.round(preset.labelWidthMm * 0.07 * 4.6));
    const hairline = ruled ? { borderTop: '1px solid rgba(17, 18, 21, 0.35)', paddingTop: 4 } : {};
    const inkSaver = item.inkSaver || item.monochromeThermal;
    const itemAccent = inkSaver
      ? '#000000'
      : paletteColor(item.palette, item.paletteColor) || item.accentColor;
    const textScale = Math.min(1.3, Math.max(0.8, item.textScale || 1));
    const ts = (px: number): number => Math.round(px * textScale * 10) / 10;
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
    // Die-cut override (sharp/rounded/circle) wins over the preset.
    const effRadiusMm = effectiveCornerRadiusMm(item, preset);
    const isRound = effRadiusMm >= Math.min(preset.labelWidthMm, preset.labelHeightMm) / 2 - 0.01;
    const labelRadius = isRound ? '50%' : effRadiusMm * 4.6;
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          backgroundColor: '#FFFFFF',
          backgroundImage:
            item.pattern === 'dots'
              ? 'radial-gradient(circle, rgba(17,18,21,0.10) 1px, transparent 1.4px)'
              : item.pattern === 'grid'
                ? 'linear-gradient(rgba(17,18,21,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(17,18,21,0.07) 1px, transparent 1px)'
                : item.pattern === 'diagonal'
                  ? 'repeating-linear-gradient(45deg, rgba(17,18,21,0.06) 0 1px, transparent 1px 14px)'
                  : item.pattern === 'corners'
                    ? 'radial-gradient(circle at 0 0, rgba(17,18,21,0.10) 0 18px, transparent 19px), radial-gradient(circle at 100% 0, rgba(17,18,21,0.10) 0 18px, transparent 19px), radial-gradient(circle at 0 100%, rgba(17,18,21,0.10) 0 18px, transparent 19px), radial-gradient(circle at 100% 100%, rgba(17,18,21,0.10) 0 18px, transparent 19px)'
                    : undefined,
          backgroundSize: item.pattern === 'dots' || item.pattern === 'grid' ? '16px 16px' : undefined,
          color: inkSaver ? '#000000' : item.textColor,
          padding: `${padV}px ${padH}px`,
          overflow: 'hidden',
          overflowWrap: 'anywhere',
          minWidth: 0,
          fontFamily: isIndic ? langFont : typoFont,
          // Border style (Finish) overrides the stamp dashed edge when set.
          border:
            item.borderStyle === 'thin'
              ? `1.5px solid ${itemAccent}`
              : item.borderStyle === 'double'
                ? `4px double ${itemAccent}`
                : item.borderStyle === 'dashed'
                  ? `2px dashed ${itemAccent}`
                  : layout === 'stamp'
                    ? `2px dashed ${itemAccent}`
                    : undefined,
          borderRadius: labelRadius,
          boxSizing: 'border-box',
          position: 'relative',
        }}
      >
        {item.watermark && (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none',
              transform: 'rotate(-24deg)', fontFamily: 'var(--font-mono)', fontWeight: 700,
              fontSize: compact ? 14 : 22, letterSpacing: '0.18em', color: inkSaver ? '#000000' : item.textColor,
              opacity: 0.09, whiteSpace: 'nowrap', zIndex: 1,
            }}
          >
            {item.watermark.toUpperCase()}
          </div>
        )}
        {item.showMarginBoundary !== false && !compact && (
          <div
            aria-hidden="true"
            className="label-margin-boundary"
            style={{
              position: 'absolute', inset: '4%', border: `1px dashed ${itemAccent}`, opacity: 0.45,
              pointerEvents: 'none', borderRadius: labelRadius, zIndex: 1,
            }}
          />
        )}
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
              margin: `-${padV}px -${padH}px 6px`,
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
          <div style={{ background: itemAccent, margin: `-${padV}px -${padH}px 0`, padding: `${padV}px ${padH}px 8px`, flexShrink: 0 }}>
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
            {item.logoDataUrl ? (
              <img src={item.logoDataUrl} alt="" style={{ height: compact ? 16 : 22, width: 'auto', maxWidth: 90, objectFit: 'contain', flexShrink: 0 }} />
            ) : item.emblem ? (
              <span style={{ color: itemAccent, display: 'inline-flex', flexShrink: 0 }}>
                <Emblem id={item.emblem} size={compact ? 18 : 24} />
              </span>
            ) : null}
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: compact ? 9 : 10,
                fontWeight: 600,
                letterSpacing: '0.05em',
                color: inkSaver ? '#000000' : item.accentColor,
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
              {/* "MRP Rs. 220" / "Net: 250g" use non-breaking spaces so
                  the value never wraps alone onto its own line; wraps
                  happen at the ' · ' separators instead. */}
              {[item.subtitle, item.netWeight ? `Net:\u00A0${item.netWeight}` : '', item.mrp ? `MRP Rs.\u00A0${item.mrp}` : '']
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
        {/* Safety icons — only on labels >= 38 mm tall (the >=38mm rule). */}
        {!isBack && preset.labelHeightMm >= SAFETY_ICON_MIN_HEIGHT_MM && item.safetyIcons && item.safetyIcons.length > 0 && (
          <div style={{ display: 'flex', justifyContent: centreAll ? 'center' : 'flex-start', marginTop: compact ? 2 : 6 }}>
            <SafetyIconRow ids={item.safetyIcons} color={itemAccent} size={compact ? 14 : 18} />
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
                <span style={{ display: 'inline-block', border: '1.5px dashed #15803D', color: '#15803D', borderRadius: 2, padding: '1px 6px', margin: '2px 0 0 8px', fontWeight: 600, whiteSpace: 'nowrap' }}>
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
                <span style={{ display: 'inline-block', border: '1.5px dashed #15803D', color: '#15803D', borderRadius: 2, padding: '1px 6px', margin: '2px 0 0 8px', fontWeight: 600, whiteSpace: 'nowrap' }}>
                  {expStamp}
                </span>
              )}
            </div>
            {!isBack && showCodeImg && (
              <span
                style={{
                  display: 'inline-flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 2,
                  flexShrink: 0,
                }}
              >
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
                {item.codeType.startsWith('qr-') &&
                  (item.qrCaption ||
                    (item.qrAction === 'upi' && 'Scan to pay via UPI') ||
                    (item.qrAction === 'whatsapp' && 'WhatsApp to reorder') ||
                    (item.qrAction === 'instagram' && 'Follow on Instagram')) && (
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: compact ? 7 : 8, fontWeight: 600, letterSpacing: '0.03em', color: itemAccent, textAlign: 'center', lineHeight: 1.2, maxWidth: compact ? 60 : 90, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {(item.qrCaption || (item.qrAction === 'upi' ? 'Scan to pay via UPI' : item.qrAction === 'whatsapp' ? 'WhatsApp to reorder' : 'Follow on Instagram')).toUpperCase()}
                    </span>
                  )}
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

  /* Print exact-scale zoom for the single-label card: the card is drawn
     on screen at labelWidthMm × singleCardScale px; true print is 96dpi
     (3.7795 px/mm), so zoom by (labelWidthMm × 96/25.4) / cardScreenWidth.
     Same zoom approach as the sheet — the screen geometry stays whole
     and is scaled, never flattened to width/height auto (that broke the
     transform geometry and clipped text in print). */
  const singleCardScale = Math.min(576 / preset.labelWidthMm, 486.4 / preset.labelHeightMm);
  const singlePrintZoom = (preset.labelWidthMm * 96) / 25.4 / (preset.labelWidthMm * singleCardScale);

  return (
    <div className="tactile-shell" style={{ paddingLeft: 24, paddingBottom: 26 }}>
      {/* Dynamic @page: the printed sheet is exactly the current preset's
         page size (A4 210×297, Letter 215.9×279.4, thermal 4×6
         101.6×152.4, or the custom preset's size). margin: 0 keeps the
         sheet at exact scale — the sheet's own margins keep label
         content inside the printable area. */}
      <style>{`@page { size: ${preset.pageWidthMm}mm ${preset.pageHeightMm}mm; margin: 0; }`}</style>
      <Rulers
        widthMm={preset.labelWidthMm}
        heightMm={preset.labelHeightMm}
        label={`LABEL ${preset.labelWidthMm} × ${preset.labelHeightMm} MM`}
        units={units}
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
            style={{ padding: '9px 12px' }}
            onClick={undo}
            disabled={undoStack.length === 0}
            title="Undo last edit"
            aria-label="Undo"
          >
            <Undo2 size={15} />
          </button>
          <button
            className="btn-tactile"
            style={{ padding: '9px 12px' }}
            onClick={redo}
            disabled={redoStack.length === 0}
            title="Redo"
            aria-label="Redo"
          >
            <Redo2 size={15} />
          </button>
          <button
            className="btn-tactile"
            style={{ padding: '9px 15px' }}
            onClick={() => setShowBatchModal(true)}
            title="CSV Batch Mail-Merge, Mix & Match & Auto-Sequence"
          >
            <FileText size={15} /> Batch{batchActive ? ` (${serializedBatch.length})` : ''}
          </button>
          <button
            className="btn-tactile"
            style={{ padding: '9px 15px' }}
            onClick={() => setShowPrintGuide(true)}
            title="How printing works — 100% scale, AirPrint & portable printers"
          >
            <BookOpen size={15} /> Print Guide
          </button>
          <button
            className="btn-tactile"
            style={{ padding: '9px 15px' }}
            onClick={() => setData(randomSampleForTemplate(initialTemplate, (Math.random() * 0xffffffff) >>> 0, data.language))}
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
            <Cloud size={15} /> Library{cloudPresets.length > 0 ? ` (${cloudPresets.length})` : ''}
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
            ['3', 'Style', 'style'],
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
        <div className="studio-note" style={{ background: 'var(--bg-surface-primary)', borderBottom: '1px solid var(--border-hairline)', padding: '10px 24px', fontSize: 13, color: 'var(--ink-secondary)', display: 'flex', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
          <span>{firebaseNote}</span>
          <button className="btn-tactile" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => setFirebaseNote('')}>
            <X size={13} /> Dismiss
          </button>
        </div>
      )}
      {exportNote && (
        <div className="studio-note" style={{ background: 'var(--bg-surface-primary)', borderBottom: '1px solid var(--border-hairline)', padding: '10px 24px', fontSize: 13, color: 'var(--ink-secondary)' }}>
          {exportNote}
        </div>
      )}

      {/* Studio top toolbar — sheet summary + quick actions (all working). */}
      <div
        className="studio-toolbar"
        style={{
          background: 'var(--bg-surface-primary)',
          borderBottom: '1px solid var(--border-hairline)',
          padding: '10px 24px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 10,
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-secondary)' }}>
          {preset.pageWidthMm}×{preset.pageHeightMm} mm · {preset.cols}×{preset.rows}, {totalSlots}/pg · {formatDim(preset.labelWidthMm, units)} × {formatDim(preset.labelHeightMm, units)}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="btn-tactile" style={{ padding: '7px 12px', fontSize: 12 }} onClick={handleMixFlavors} title="Re-randomise samples across all labels on the sheet">
            <Shuffle size={13} /> Mix Flavors
          </button>
          <button className="btn-tactile" style={{ padding: '7px 12px', fontSize: 12 }} onClick={() => setActiveTab('content')} title="Open the auto-number panel">
            #{serialEnabled && serializedBatch.length > 0 ? `${serializedBatch[0].serialNumber}→${serializedBatch[serializedBatch.length - 1].serialNumber}` : '001→030'}
          </button>
          <button className="btn-tactile" style={{ padding: '7px 12px', fontSize: 12 }} onClick={handleScanTest} title="Validate every barcode checksum + QR payload on this sheet">
            <ScanLine size={13} /> Scan-Test
          </button>
          <button className="btn-tactile" style={{ padding: '7px 12px', fontSize: 12 }} onClick={handleTestGridPdf} title="Download the 1-page alignment test grid">
            <Grid size={13} /> Test Grid PDF
          </button>
          <button className="btn-tactile" style={{ padding: '7px 12px', fontSize: 12 }} onClick={() => setShowCalibration((v) => !v)} title="Open printer calibration (nudge X/Y)">
            <Sliders size={13} /> Fix Drift ±mm
          </button>
          <button
            className="btn-tactile"
            style={{ padding: '7px 12px', fontSize: 12, background: data.cropMarks ? 'var(--bg-surface-recessed)' : undefined }}
            onClick={() => setData({ ...data, cropMarks: !(data.cropMarks ?? showCutGuides) })}
            title="Toggle corner crop marks in the PDF"
          >
            Crop Marks {data.cropMarks ?? showCutGuides ? 'On' : 'Off'}
          </button>
          <button
            className="btn-tactile"
            style={{ padding: '7px 12px', fontSize: 12 }}
            onClick={() => (skippedSlots.size > 0 ? setSkippedSlots(new Set()) : applyStartSlot(1))}
            title="Skip already-used stickers on page 1"
          >
            Skip Used Slots{skippedSlots.size > 0 ? ` (${skippedSlots.size})` : ''}
          </button>
          <button className="btn-tactile" style={{ padding: '7px 12px', fontSize: 12 }} onClick={() => setShowShareModal(true)} title="Open this exact sheet on your PC or phone — no login">
            <Share2 size={13} /> Open on PC
          </button>
          <button className="btn-tactile" style={{ padding: '7px 12px', fontSize: 12 }} onClick={() => void handleWhatsAppProof()} title="Share a proof PNG of this label on WhatsApp">
            <MessageCircle size={13} /> WhatsApp Proof
          </button>
        </div>
      </div>

      {/* Guided checklist bar — 3 steps with check states. */}
      <div
        className="studio-checklist"
        style={{
          background: 'var(--bg-surface-primary)',
          borderBottom: '1px solid var(--border-hairline)',
          padding: '10px 24px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          alignItems: 'center',
        }}
      >
        {[
          { done: true, label: '1. Sheet Ready', hint: preset.name },
          { done: customized, label: '2. Text Customized', hint: customized ? 'Edited' : 'Edit any field or Shuffle' },
        ].map((s) => (
          <span key={s.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: s.done ? '#15803D' : 'var(--ink-secondary)' }}>
            <span style={{ width: 20, height: 20, borderRadius: '50%', background: s.done ? '#15803D' : 'var(--bg-surface-recessed)', color: s.done ? '#FFFFFF' : 'var(--ink-secondary)', display: 'inline-grid', placeItems: 'center', fontSize: 11 }}>
              {s.done ? '✓' : '·'}
            </span>
            {s.label} <span style={{ fontWeight: 400, color: 'var(--ink-secondary)' }}>{s.hint}</span>
          </span>
        ))}
        <button className="btn-vermilion" style={{ padding: '8px 16px' }} onClick={() => void handleExportPdf()} disabled={isExporting}>
          <Download size={15} /> 3. Download PDF ({exactQty || (batchActive ? serializedBatch.length : activeCount)})
        </button>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
          Need exact qty?
          <input
            type="number"
            min={1}
            max={9999}
            value={exactQtyInput}
            placeholder={String(exactQty || totalSlots)}
            onChange={(e) => setExactQtyInput(e.target.value)}
            style={{ width: 64, padding: '6px 8px', borderRadius: 8, border: '1px solid #ccc', fontFamily: 'var(--font-mono)', fontSize: 12 }}
          />
          <button
            className="btn-tactile"
            style={{ padding: '7px 12px', fontSize: 12 }}
            onClick={() => {
              const n = parseInt(exactQtyInput, 10);
              if (n > 0) {
                setExactQty(n);
                setExportNote(`Exact quantity set: ${n} label(s). The sheet + PDF contain exactly ${n} — last page partial, no duplicates.`);
              }
            }}
          >
            Set
          </button>
          {exactQty && (
            <button className="btn-tactile" style={{ padding: '7px 12px', fontSize: 12 }} onClick={() => { setExactQty(null); setExactQtyInput(''); }}>
              Clear
            </button>
          )}
        </span>
      </div>

      {/* Scan-Test report */}
      {scanReport && (
        <div className="studio-scan-report" style={{ background: 'var(--bg-surface-primary)', borderBottom: '1px solid var(--border-hairline)', padding: '12px 24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontWeight: 600, fontSize: 13 }}>
              Scan-Test — {scanReport.filter((r) => r.ok).length}/{scanReport.length} pass
            </span>
            <button className="btn-tactile" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => setScanReport(null)}>
              <X size={13} /> Dismiss
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 160, overflowY: 'auto' }}>
            {scanReport.map((r, i) => (
              <div key={i} style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: r.ok ? '#15803D' : '#B91C1C' }}>
                {r.ok ? '✓' : '✗'} {r.label} — {r.detail}
              </div>
            ))}
          </div>
          <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 8 }}>
            Validation only — no phone scan was performed. Export a test row and scan it with your phone to confirm.
          </div>
        </div>
      )}

      {showCloud && (
        <div className="studio-cloud-panel" style={{ background: 'var(--bg-surface-primary)', borderBottom: '1px solid var(--border-hairline)', padding: '16px 24px' }}>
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
                  placeholder="Preset name, e.g. Roasted Almond Butter 250g"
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
          /* Preview must be visible on first paint: without
             alignItems start the grid stretches the preview column to
             the inspector's full height and the vertically-centred
             label sits below the fold at 1920×1080. */
          alignItems: 'start',
        }}
      >
        <aside className="tactile-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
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
            {(['content', 'style', 'sheet'] as const).map((tab) => (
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
                {tab === 'sheet' ? 'Sheet & Grid' : tab}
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
              {/* Auto Dates — Mfg / Exp auto-compute, MRP & FSSAI */}
              <div style={{ background: 'var(--bg-surface-recessed)', borderRadius: 14, padding: 12 }}>
                <button
                  type="button"
                  onClick={() => setShowAutoDates((v) => !v)}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'none', border: 'none', cursor: 'pointer', padding: 0, width: '100%', textAlign: 'left' }}
                >
                  <span style={{ fontWeight: 600, fontSize: 13 }}>Auto Mfg / Exp Date, MRP &amp; FSSAI</span>
                  <span style={{ fontSize: 11, fontWeight: 700, background: '#15803D', color: '#FFFFFF', borderRadius: 999, padding: '2px 8px' }}>
                    Today&apos;s PKD
                  </span>
                  <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--ink-secondary)' }}>{showAutoDates ? '▾' : '▸'}</span>
                </button>
                {showAutoDates && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                      <div style={{ flex: 1, minWidth: 140 }}>
                        <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Mfg / Packed Date</label>
                        <input type="date" className="input-recessed-box" value={data.mfgDate} onChange={(e) => setData({ ...data, mfgDate: e.target.value })} />
                      </div>
                      <button
                        className="btn-tactile"
                        style={{ padding: '8px 14px', fontSize: 12 }}
                        onClick={() => setData({ ...data, mfgDate: new Date().toISOString().slice(0, 10) })}
                      >
                        Today
                      </button>
                    </div>
                    <div>
                      <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Best Before / Shelf Life — auto-computes Exp from Mfg</span>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                        {([
                          ['+7d', 7 / 30],
                          ['+15d', 0.5],
                          ['+30d', 1],
                          ['+3m', 3],
                          ['+6m', 6],
                          ['+1yr', 12],
                        ] as const).map(([label, months]) => (
                          <button
                            key={label}
                            type="button"
                            aria-pressed={shelfChip === label}
                            onClick={() => {
                              setShelfChip(label);
                              setData({ ...data, shelfLifeMonths: months });
                            }}
                            style={{
                              fontSize: 12, fontWeight: 600, padding: '7px 12px', borderRadius: 9999,
                              border: `1px solid ${shelfChip === label ? 'var(--accent-orange-solid)' : 'rgba(17,18,21,0.12)'}`,
                              background: shelfChip === label ? 'var(--accent-orange-solid)' : '#FFFFFF',
                              color: shelfChip === label ? '#FFFFFF' : 'var(--ink-primary)', cursor: 'pointer',
                            }}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      {bestBefore && (
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, marginTop: 8, color: '#15803D', fontWeight: 600 }}>
                          Best Before: {bestBefore} — stamped on the label + PDF
                        </div>
                      )}
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                      <div>
                        <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>MRP Rs. (optional)</label>
                        <input className="input-recessed-box" placeholder="299" value={data.mrp} onChange={(e) => setData({ ...data, mrp: e.target.value })} />
                      </div>
                      <div>
                        <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Net Wt. (optional)</label>
                        <input className="input-recessed-box" placeholder="250g" value={data.netWeight} onChange={(e) => setData({ ...data, netWeight: e.target.value })} />
                      </div>
                    </div>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>FSSAI Lic. No. (14 digits, optional)</label>
                      <input
                        className="input-recessed-box"
                        placeholder="21524088001234"
                        value={data.fssaiNumber}
                        maxLength={14}
                        onChange={(e) => setData({ ...data, fssaiNumber: e.target.value.replace(/\D/g, '').slice(0, 14) })}
                      />
                      {data.fssaiNumber && data.fssaiNumber.length !== 14 && (
                        <div style={{ fontSize: 12, color: '#B45309', marginTop: 4 }}>
                          FSSAI licence numbers are 14 digits — {data.fssaiNumber.length}/14 entered. It is stamped in the label footer when complete.
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
              {/* Language picker */}
              <div>
                <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }} id="language-label">
                  <Languages size={12} style={{ verticalAlign: -2, marginRight: 4 }} /> Label Language — हिंदी · मराठी · ગુજરાતી · தமிழ் · বাংলা · ಕನ್ನಡ in PDF
                </span>
                <div className="segmented-group" role="radiogroup" aria-labelledby="language-label" style={{ marginTop: 6, flexWrap: 'wrap' }}>
                  {LANGUAGES.map((l) => (
                    <button
                      key={l.code}
                      type="button"
                      role="radio"
                      aria-checked={(data.language || 'en') === l.code}
                      className="segmented-option"
                      onClick={() => {
                        const lang = l.code as LabelLanguage;
                        const next = { ...data, language: lang };
                        // Switch the samples to the seeded generic text for
                        // the new language (title/body in that script).
                        const sampled = randomSampleForTemplate(initialTemplate, (Math.random() * 0xffffffff) >>> 0, lang);
                        next.title = sampled.title;
                        next.subtitle = sampled.subtitle;
                        next.bodyText = sampled.bodyText;
                        setData(next);
                      }}
                    >
                      {l.native}
                    </button>
                  ))}
                </div>
                {(data.language || 'en') !== 'en' && (
                  <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 6 }}>
                    {languageDef(data.language).label} — on-screen uses {languageDef(data.language).googleFont} (OFL); the PDF embeds the same font so glyphs render, not boxes.
                  </div>
                )}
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
              {/* Safety icons picker — separate from the text care picker */}
              <div>
                <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                  Vector Care &amp; Safety Icons — select up to 4 ({(data.safetyIcons || []).length}/{MAX_SAFETY_ICONS})
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                  {SAFETY_ICONS.map((icon) => {
                    const on = (data.safetyIcons || []).includes(icon.id);
                    const full = (data.safetyIcons || []).length >= MAX_SAFETY_ICONS;
                    return (
                      <button
                        key={icon.id}
                        type="button"
                        aria-pressed={on}
                        disabled={!on && full}
                        title={full && !on ? 'Maximum 4 safety icons — remove one to add another' : icon.label}
                        onClick={() => {
                          const cur = data.safetyIcons || [];
                          setData({
                            ...data,
                            safetyIcons: on ? cur.filter((k) => k !== icon.id) : [...cur, icon.id].slice(0, MAX_SAFETY_ICONS),
                          });
                        }}
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: 6,
                          fontSize: 12, fontWeight: 600, padding: '7px 12px', borderRadius: 9999,
                          border: `1px solid ${on ? 'var(--accent-orange-solid)' : 'rgba(17,18,21,0.12)'}`,
                          background: on ? 'var(--accent-orange-solid)' : '#FFFFFF',
                          color: on ? '#FFFFFF' : 'var(--ink-primary)',
                          cursor: !on && full ? 'not-allowed' : 'pointer', opacity: !on && full ? 0.45 : 1,
                        }}
                      >
                        <SafetyIcon id={icon.id} size={16} />
                        {icon.label}
                      </button>
                    );
                  })}
                </div>
                {(data.safetyIcons || []).length >= MAX_SAFETY_ICONS && (
                  <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 6 }}>
                    4 selected — remove one to add another.
                  </div>
                )}
                {preset.labelHeightMm < SAFETY_ICON_MIN_HEIGHT_MM && (
                  <div style={{ fontSize: 12, color: '#B45309', marginTop: 6 }}>
                    Safety icons appear on labels ≥ 38 mm tall. Switch to a taller sheet preset to display selected icons.
                  </div>
                )}
              </div>
              {/* Brand logo & artwork */}
              <div>
                <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Brand Logo &amp; Custom Artwork</span>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6, alignItems: 'center' }}>
                  <button className="btn-tactile" style={{ padding: '8px 14px', fontSize: 12 }} onClick={() => logoInputRef.current?.click()}>
                    <Upload size={14} /> Upload PNG / JPG / SVG
                  </button>
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/svg+xml"
                    style={{ display: 'none' }}
                    onChange={(e) => { handleLogoUpload(e.target.files?.[0]); e.target.value = ''; }}
                  />
                  {data.logoDataUrl && (
                    <button className="btn-tactile" style={{ padding: '8px 14px', fontSize: 12 }} onClick={() => setData({ ...data, logoDataUrl: '' })}>
                      <Trash2 size={13} /> Remove logo
                    </button>
                  )}
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 6 }}>
                  Client-side only — the artwork never leaves this device, and it is never included in a share link.
                </div>
                <div style={{ marginTop: 10 }}>
                  <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Or start with a studio vector emblem:</span>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                    {EMBLEMS.map((em) => (
                      <button
                        key={em.id}
                        type="button"
                        aria-pressed={data.emblem === em.id}
                        onClick={() => setData({ ...data, emblem: data.emblem === em.id ? '' : (em.id as EmblemId), logoDataUrl: '' })}
                        style={{
                          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
                          padding: '10px 12px', borderRadius: 12, cursor: 'pointer',
                          border: `1.5px solid ${data.emblem === em.id ? 'var(--accent-orange-solid)' : 'rgba(17,18,21,0.12)'}`,
                          background: data.emblem === em.id ? '#FFF4ED' : '#FFFFFF',
                          color: 'var(--ink-primary)',
                        }}
                      >
                        <span style={{ color: 'var(--accent-orange-solid)' }}>
                          <Emblem id={em.id} size={30} />
                        </span>
                        <span style={{ fontSize: 11, fontWeight: 600 }}>{em.name}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              {/* Structured QR editor */}
              <div style={{ background: 'var(--bg-surface-recessed)', borderRadius: 14, padding: 12 }}>
                <span style={{ fontSize: 13, fontWeight: 600 }}>Scannable QR Code</span>
                <div className="segmented-group" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                  {([
                    ['link', 'Link'],
                    ['whatsapp', 'WhatsApp'],
                    ['upi', 'UPI Pay'],
                    ['instagram', 'Instagram'],
                  ] as const).map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      className={`segmented-option ${(data.qrAction || (data.codeType === 'qr-upi' ? 'upi' : data.codeType === 'qr-whatsapp' ? 'whatsapp' : 'link')) === v ? 'selected' : ''}`}
                      onClick={() => {
                        const codeType = v === 'upi' ? 'qr-upi' : v === 'whatsapp' ? 'qr-whatsapp' : 'qr-url';
                        setData({ ...data, qrAction: v, codeType });
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {(() => {
                  const action = data.qrAction || (data.codeType === 'qr-upi' ? 'upi' : data.codeType === 'qr-whatsapp' ? 'whatsapp' : 'link');
                  if (action === 'link') {
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
                        <div>
                          <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Destination URL or Text</label>
                          <input className="input-recessed-box" placeholder="https://your-shop.example" value={data.codeValue} onChange={(e) => setData({ ...data, codeValue: e.target.value })} />
                        </div>
                        <div>
                          <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>QR Caption</label>
                          <input className="input-recessed-box" placeholder="Scan to visit" value={data.qrCaption || ''} onChange={(e) => setData({ ...data, qrCaption: e.target.value })} />
                        </div>
                      </div>
                    );
                  }
                  if (action === 'whatsapp') {
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: 10 }}>
                          <div>
                            <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Country</label>
                            <input className="input-recessed-box" value={data.whatsappCountryCode || '+91'} onChange={(e) => setData({ ...data, whatsappCountryCode: e.target.value })} />
                          </div>
                          <div>
                            <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>WhatsApp Number</label>
                            <input className="input-recessed-box" placeholder="98765 43210" value={data.whatsappNumber || ''} onChange={(e) => setData({ ...data, whatsappNumber: e.target.value })} />
                          </div>
                        </div>
                        <div>
                          <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Pre-filled Reorder Message (optional)</label>
                          <input className="input-recessed-box" placeholder="Hi! I would like to reorder." value={data.whatsappMessage} onChange={(e) => setData({ ...data, whatsappMessage: e.target.value })} />
                        </div>
                        <div>
                          <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>QR Caption</label>
                          <input className="input-recessed-box" placeholder="WhatsApp to reorder" value={data.qrCaption || ''} onChange={(e) => setData({ ...data, qrCaption: e.target.value })} />
                        </div>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-secondary)', overflowWrap: 'anywhere' }}>
                          Payload: {buildSmartQrPayload({ ...data, qrAction: 'whatsapp' })}
                        </div>
                      </div>
                    );
                  }
                  if (action === 'upi') {
                    const vpaOk = isValidVpa(data.codeValue);
                    return (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
                        <div>
                          <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>UPI ID (VPA)</label>
                          <input className="input-recessed-box" placeholder="yourname@okhdfcbank" value={data.codeValue} onChange={(e) => setData({ ...data, codeValue: e.target.value })} />
                          {data.codeValue && !vpaOk && (
                            <div style={{ fontSize: 12, color: '#B91C1C', marginTop: 4 }}>
                              Enter a valid UPI ID with @ (works with GPay, PhonePe, Paytm &amp; BHIM)
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                          <div>
                            <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Payee / Shop Name</label>
                            <input className="input-recessed-box" value={data.upiPayeeName} onChange={(e) => setData({ ...data, upiPayeeName: e.target.value })} />
                          </div>
                          <div>
                            <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Amount ₹ (optional)</label>
                            <input className="input-recessed-box" placeholder="299" value={data.upiAmount} onChange={(e) => setData({ ...data, upiAmount: e.target.value })} />
                          </div>
                        </div>
                        <div>
                          <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Payment Note (optional)</label>
                          <input className="input-recessed-box" placeholder="Thanks for shopping with us" value={data.footerNote} onChange={(e) => setData({ ...data, footerNote: e.target.value })} />
                        </div>
                        <div>
                          <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>QR Caption</label>
                          <input className="input-recessed-box" placeholder="Scan to pay via UPI" value={data.qrCaption || ''} onChange={(e) => setData({ ...data, qrCaption: e.target.value })} />
                        </div>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-secondary)', overflowWrap: 'anywhere' }}>
                          Payload: {buildSmartQrPayload({ ...data, qrAction: 'upi' })}
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
                      <div>
                        <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Instagram Username</label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 14, color: 'var(--ink-secondary)' }}>@</span>
                          <input className="input-recessed-box" placeholder="yourshop" value={(data.instagramHandle || '').replace(/^@/, '')} onChange={(e) => setData({ ...data, instagramHandle: e.target.value.replace(/^@/, '') })} />
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 4 }}>
                          Links directly to instagram.com/{(data.instagramHandle || 'yourshop').replace(/^@/, '')}
                        </div>
                      </div>
                      <div>
                        <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>QR Caption</label>
                        <input className="input-recessed-box" placeholder="Follow on Instagram" value={data.qrCaption || ''} onChange={(e) => setData({ ...data, qrCaption: e.target.value })} />
                      </div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-secondary)', overflowWrap: 'anywhere' }}>
                        Payload: {buildSmartQrPayload({ ...data, qrAction: 'instagram' })}
                      </div>
                    </div>
                  );
                })()}
              </div>
              {/* Barcode + Auto-Number */}
              <div style={{ background: 'var(--bg-surface-recessed)', borderRadius: 14, padding: 12 }}>
                <span style={{ fontSize: 13, fontWeight: 600 }}>Retail Barcode (Code 128 / EAN-13 / UPC-A)</span>
                <div className="segmented-group" style={{ marginTop: 8 }}>
                  {([
                    ['code128', 'Code 128'],
                    ['ean13', 'EAN-13'],
                    ['upc-a', 'UPC-A'],
                  ] as const).map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      className={`segmented-option ${data.codeType === v ? 'selected' : ''}`}
                      onClick={() => setData({ ...data, codeType: v, qrAction: undefined })}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginTop: 10, cursor: 'pointer' }}>
                  <input type="checkbox" checked={Boolean(data.syncBarcode)} onChange={(e) => setData({ ...data, syncBarcode: e.target.checked })} />
                  Sync barcode with Auto-Number — each label encodes its own unique barcode
                </label>
                <div style={{ marginTop: 12 }}>
                  <span style={{ fontSize: 13, fontWeight: 600 }}>Auto-Numbered Batch / Serial IDs</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                    {AUTO_NUMBER_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className="btn-tactile"
                        style={{ padding: '7px 12px', fontSize: 12 }}
                        onClick={() => {
                          setSerialPrefix(p.prefix);
                          setSerialStart(p.start);
                          setSerialEnabled(true);
                        }}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
                    <label style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                      Prefix:{' '}
                      <input value={serialPrefix} onChange={(e) => setSerialPrefix(e.target.value)} style={{ width: 72, padding: '4px 8px', borderRadius: 8, border: '1px solid #ccc' }} />
                    </label>
                    <label style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                      Start #:{' '}
                      <input type="number" min={0} value={serialStart} onChange={(e) => setSerialStart(parseInt(e.target.value, 10) || 1)} style={{ width: 70, padding: '4px 8px', borderRadius: 8, border: '1px solid #ccc' }} />
                    </label>
                    <label style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                      Digits:{' '}
                      <input type="number" min={1} max={6} value={4} onChange={() => undefined} style={{ width: 52, padding: '4px 8px', borderRadius: 8, border: '1px solid #ccc' }} />
                    </label>
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-secondary)' }}>
                      {serialEnabled && serializedBatch.length > 0
                        ? `e.g. ${serializedBatch[0].serialNumber} → ${serializedBatch[serializedBatch.length - 1].serialNumber}`
                        : 'e.g. #0001 → #0030'}
                    </span>
                  </div>
                  <button
                    className="btn-tactile"
                    style={{ padding: '8px 14px', fontSize: 12, marginTop: 10 }}
                    onClick={() => {
                      const next = serialStart + totalSlots;
                      setSerialStart(next);
                      setExportNote(`Advanced to the next sheet — serials now start at ${serialPrefix}${String(next).padStart(4, '0')}.`);
                    }}
                  >
                    <ArrowRight size={14} /> Advance to Next Sheet (+{totalSlots})
                  </button>
                  <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 8 }}>
                    CSV rows still win over auto-number when present — a batch row&apos;s own code is never overwritten.
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'style' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Style section */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Style</div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={Boolean(data.inkSaver || data.monochromeThermal)}
                    onChange={(e) => setData({ ...data, inkSaver: e.target.checked, monochromeThermal: e.target.checked })}
                  />
                  Ink-Saver / Thermal B&amp;W — pure white background + black ink only, for laser &amp; thermal printers
                </label>
                <div>
                  <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Colour Palette — overrides the category accent (default stays the template&apos;s accent)</span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
                    {PALETTES.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={data.palette === p.id}
                        onClick={() => setData({ ...data, palette: data.palette === p.id ? undefined : p.id })}
                        style={{
                          display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 10px', borderRadius: 9999,
                          border: `1.5px solid ${data.palette === p.id ? p.color : 'rgba(17,18,21,0.12)'}`,
                          background: '#FFFFFF', cursor: 'pointer', fontSize: 12, fontWeight: 600,
                        }}
                      >
                        <span style={{ width: 14, height: 14, borderRadius: '50%', background: p.color, display: 'inline-block' }} />
                        {p.name}
                      </button>
                    ))}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
                    <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Custom Brand #HEX</label>
                    <input
                      type="color"
                      value={data.paletteColor || '#111215'}
                      onChange={(e) => setData({ ...data, palette: 'custom', paletteColor: e.target.value })}
                      style={{ width: 40, height: 32, padding: 2, borderRadius: 8, border: '1px solid #ccc', background: '#FFFFFF' }}
                    />
                    <input
                      className="input-recessed-box"
                      style={{ maxWidth: 110, fontFamily: 'var(--font-mono)', fontSize: 12 }}
                      placeholder="#111215"
                      value={data.paletteColor || ''}
                      onChange={(e) => setData({ ...data, palette: 'custom', paletteColor: e.target.value })}
                    />
                  </div>
                </div>
                <div>
                  <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Typography Style</span>
                  <div className="segmented-group" style={{ marginTop: 6 }}>
                    {([
                      ['editorial', 'Editorial (Serif)'],
                      ['modern', 'Modern (Inter)'],
                      ['mono', 'Mono'],
                    ] as const).map(([v, label]) => (
                      <button
                        key={v}
                        type="button"
                        className={`segmented-option ${(data.typography || 'modern') === v ? 'selected' : ''}`}
                        onClick={() => setData({ ...data, typography: v })}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Card Alignment</span>
                  <div className="segmented-group" style={{ marginTop: 6 }}>
                    {([
                      ['split', 'Split QR'],
                      ['left', 'Left'],
                      ['center', 'Centered'],
                    ] as const).map(([v, label]) => (
                      <button
                        key={v}
                        type="button"
                        className={`segmented-option ${(data.alignment || 'split') === v ? 'selected' : ''}`}
                        onClick={() => setData({ ...data, alignment: v as LabelData['alignment'] })}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                    Text Scale — {Math.round((data.textScale || 1) * 100)}%
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6 }}>
                    <input
                      type="range"
                      min={80}
                      max={130}
                      step={5}
                      value={Math.round((data.textScale || 1) * 100)}
                      onChange={(e) => setData({ ...data, textScale: parseInt(e.target.value, 10) / 100 })}
                      style={{ flex: 1 }}
                    />
                    <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, minWidth: 44, textAlign: 'right' }}>
                      {Math.round((data.textScale || 1) * 100)}%
                    </span>
                  </div>
                </div>
              </div>
              <hr className="dotted-divider" />
              {/* Finish section */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>Finish</div>
                <div>
                  <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Full-Bleed Pattern &amp; Watermark</span>
                  <div className="segmented-group" style={{ marginTop: 6, flexWrap: 'wrap' }}>
                    {PATTERNS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={`segmented-option ${(data.pattern || 'none') === p.id ? 'selected' : ''}`}
                        onClick={() => setData({ ...data, pattern: p.id })}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Diagonal Text Watermark (optional — e.g. SMALL BATCH, PROOF)</label>
                  <input
                    className="input-recessed-box"
                    placeholder="PROOF"
                    value={data.watermark || ''}
                    onChange={(e) => setData({ ...data, watermark: e.target.value })}
                  />
                </div>
                <div>
                  <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Border, Bleed &amp; Cut Marks</span>
                  <div className="segmented-group" style={{ marginTop: 6, flexWrap: 'wrap' }}>
                    {BORDER_STYLES.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        className={`segmented-option ${(data.borderStyle || 'none') === b.id ? 'selected' : ''}`}
                        onClick={() => setData({ ...data, borderStyle: b.id })}
                      >
                        {b.name}
                      </button>
                    ))}
                  </div>
                  <div className="segmented-group" style={{ marginTop: 8 }}>
                    {([0, 2, 3] as const).map((mm) => (
                      <button
                        key={mm}
                        type="button"
                        className={`segmented-option ${(data.bleedMm ?? 0) === mm ? 'selected' : ''}`}
                        onClick={() => setData({ ...data, bleedMm: mm })}
                      >
                        Bleed {mm === 0 ? 'None' : `${mm}mm`}
                      </button>
                    ))}
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginTop: 10, cursor: 'pointer' }}>
                    <input type="checkbox" checked={Boolean(data.cropMarks ?? showCutGuides)} onChange={(e) => setData({ ...data, cropMarks: e.target.checked })} />
                    Include corner crop / cut marks in PDF
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, marginTop: 8, cursor: 'pointer' }}>
                    <input type="checkbox" checked={data.showMarginBoundary !== false} onChange={(e) => setData({ ...data, showMarginBoundary: e.target.checked })} />
                    Show margin boundary on screen (preview only, never print / PDF)
                  </label>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'sheet' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Paper / Roll Format</span>
                <div className="segmented-group" style={{ marginTop: 6, flexWrap: 'wrap' }}>
                  {(['Letter', 'A4', 'Thermal', 'Custom'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      className={`segmented-option ${paperFilter === f ? 'selected' : ''}`}
                      onClick={() => setPaperFilter(paperFilter === f ? 'all' : f)}
                    >
                      {f}
                    </button>
                  ))}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 10 }}>
                  <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Display Units</span>
                  <div className="segmented-group">
                    {(['mm', 'in'] as const).map((u) => (
                      <button key={u} type="button" className={`segmented-option ${units === u ? 'selected' : ''}`} onClick={() => setUnits(u)}>
                        {u === 'mm' ? 'Millimetres' : 'Inches'}
                      </button>
                    ))}
                  </div>
                </div>
                <div style={{ fontSize: 12, marginTop: 8 }}>
                  <button type="button" className="btn-tactile" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => document.getElementById('custom-grid-builder')?.scrollIntoView({ behavior: 'smooth' })}>
                    Custom Sheet Builder ↓
                  </button>
                </div>
              </div>
              <div>
                <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }} id="preset-label">
                  Physical Paper / Thermal Preset
                </span>
                <div className="preset-listbox" role="listbox" aria-labelledby="preset-label" style={{ marginTop: 6 }}>
                  {presetGroups
                    .filter((group) => {
                      if (paperFilter === 'all') return true;
                      if (paperFilter === 'Letter') return group.cat === 'Avery US Letter';
                      if (paperFilter === 'A4') return group.cat === 'Oddy A4 India' || group.cat === 'A4 Standard';
                      if (paperFilter === 'Thermal') return group.cat === 'Direct Thermal';
                      return group.cat === 'A4 Standard';
                    })
                    .map((group) => (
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
                            setStartSlot(0);
                          }}
                        >
                          <span>{s.name}</span>
                          <span className="preset-size">
                            {formatDim(s.labelWidthMm, units)}×{formatDim(s.labelHeightMm, units)} · {s.cols * s.rows} per sheet · {s.code}
                          </span>
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
              <div style={{ background: 'var(--bg-surface-recessed)', padding: 14, borderRadius: 14, fontFamily: 'var(--font-mono)', fontSize: 12, lineHeight: 1.6 }}>
                <div>Page: {formatDim(preset.pageWidthMm, units)} × {formatDim(preset.pageHeightMm, units)}</div>
                <div>Grid: {preset.cols} cols × {preset.rows} rows ({totalSlots}/sheet)</div>
                <div>Slot: {formatDim(preset.labelWidthMm, units)} × {formatDim(preset.labelHeightMm, units)}</div>
                <div>Margins: T {formatDim(preset.marginTopMm, units)} · L {formatDim(preset.marginLeftMm, units)}</div>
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
              <hr className="dotted-divider" />
              {/* Grid Dimensions editor (in current display units) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>Grid Dimensions — {units === 'in' ? 'inches' : 'mm'}</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  {(
                    [
                      ['cols', 'Columns'],
                      ['rows', 'Rows'],
                      ['labelW', `Item Width (${units})`],
                      ['labelH', `Item Height (${units})`],
                      ['gapX', `Col Gap (${units})`],
                      ['gapY', `Row Gap (${units})`],
                      ['marginTop', `Top Margin (${units})`],
                      ['marginLeft', `Left Margin (${units})`],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key}>
                      <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>{label}</label>
                      <input
                        type="number"
                        step={key === 'cols' || key === 'rows' ? 1 : units === 'in' ? 0.02 : 0.5}
                        min={0}
                        className="input-recessed-box"
                        placeholder={
                          key === 'cols' ? String(preset.cols)
                            : key === 'rows' ? String(preset.rows)
                            : key === 'labelW' ? (units === 'in' ? (preset.labelWidthMm / 25.4).toFixed(2) : String(preset.labelWidthMm))
                            : key === 'labelH' ? (units === 'in' ? (preset.labelHeightMm / 25.4).toFixed(2) : String(preset.labelHeightMm))
                            : key === 'gapX' ? (units === 'in' ? (preset.gapXMm / 25.4).toFixed(2) : String(preset.gapXMm))
                            : key === 'gapY' ? (units === 'in' ? (preset.gapYMm / 25.4).toFixed(2) : String(preset.gapYMm))
                            : key === 'marginTop' ? (units === 'in' ? (preset.marginTopMm / 25.4).toFixed(2) : String(preset.marginTopMm))
                            : (units === 'in' ? (preset.marginLeftMm / 25.4).toFixed(2) : String(preset.marginLeftMm))
                        }
                        value={gridForm[key] || ''}
                        onChange={(e) => setGridForm({ ...gridForm, [key]: parseFloat(e.target.value) || 0 })}
                      />
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    className="btn-tactile"
                    onClick={() => {
                      const toMm = (v: number, fallback: number) => (v > 0 ? (units === 'in' ? v * 25.4 : v) : fallback);
                      const cols = Math.max(1, Math.floor(gridForm.cols) || preset.cols);
                      const rows = Math.max(1, Math.floor(gridForm.rows) || preset.rows);
                      const labelW = Math.round(toMm(gridForm.labelW, preset.labelWidthMm) * 10) / 10;
                      const labelH = Math.round(toMm(gridForm.labelH, preset.labelHeightMm) * 10) / 10;
                      const gapX = toMm(gridForm.gapX, preset.gapXMm);
                      const gapY = toMm(gridForm.gapY, preset.gapYMm);
                      const marginTop = toMm(gridForm.marginTop, preset.marginTopMm);
                      const marginLeft = toMm(gridForm.marginLeft, preset.marginLeftMm);
                      const needW = marginLeft * 2 + cols * labelW + (cols - 1) * gapX;
                      const needH = marginTop * 2 + rows * labelH + (rows - 1) * gapY;
                      if (cols * rows <= 0) {
                        setGridMsg('Columns × rows must be at least 1 — nothing changed.');
                        return;
                      }
                      if (needW > preset.pageWidthMm + 0.5 || needH > preset.pageHeightMm + 0.5) {
                        setGridMsg(
                          `That grid needs ${Math.round(needW)}×${Math.round(needH)} mm — bigger than the ${preset.pageWidthMm}×${preset.pageHeightMm} mm page. Reduce columns, rows or label size.`
                        );
                        return;
                      }
                      const custom: SheetPreset = {
                        ...preset,
                        id: `custom-grid-${Date.now()}`,
                        name: `Custom Grid ${cols}×${rows}`,
                        code: 'CUSTOM',
                        cols, rows, labelWidthMm: labelW, labelHeightMm: labelH,
                        gapXMm: Math.round(gapX * 10) / 10, gapYMm: Math.round(gapY * 10) / 10,
                        marginTopMm: Math.round(marginTop * 10) / 10, marginLeftMm: Math.round(marginLeft * 10) / 10,
                      };
                      setCustomPreset(custom);
                      setPreset(custom);
                      setSkippedSlots(new Set());
                      setGridMsg(`Grid applied — ${cols}×${rows}, ${labelW}×${labelH} mm labels. Sheet preview + PDF update live.`);
                    }}
                  >
                    Apply Grid
                  </button>
                  <button
                    className="btn-tactile"
                    onClick={() => {
                      // Center Grid: recompute margins to centre the grid.
                      const gapX = preset.gapXMm;
                      const gapY = preset.gapYMm;
                      const ml = Math.max(0, (preset.pageWidthMm - (preset.cols * preset.labelWidthMm + (preset.cols - 1) * gapX)) / 2);
                      const mt = Math.max(0, (preset.pageHeightMm - (preset.rows * preset.labelHeightMm + (preset.rows - 1) * gapY)) / 2);
                      const custom: SheetPreset = {
                        ...preset,
                        id: `custom-grid-${Date.now()}`,
                        name: `Custom Grid ${preset.cols}×${preset.rows} (centred)`,
                        code: 'CUSTOM',
                        marginLeftMm: Math.round(ml * 10) / 10,
                        marginTopMm: Math.round(mt * 10) / 10,
                      };
                      setCustomPreset(custom);
                      setPreset(custom);
                      setGridMsg(`Grid centred — margins T ${Math.round(mt * 10) / 10} mm · L ${Math.round(ml * 10) / 10} mm.`);
                    }}
                  >
                    Center Grid
                  </button>
                </div>
                {gridMsg && <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>{gridMsg}</div>}
                {/* Die-Cut Shape: Sharp / Rounded / Circle + radius slider (mm). */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, background: 'var(--bg-surface-recessed)', borderRadius: 14, padding: 12 }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>Die-Cut Shape</div>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label="Die-cut shape">
                    {(['sharp', 'rounded', 'circle'] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={(data.dieCutShape || 'rounded') === s}
                        onClick={() => setData({ ...data, dieCutShape: s, dieCutRadiusMm: s === 'rounded' ? data.dieCutRadiusMm ?? 3 : data.dieCutRadiusMm })}
                        style={{
                          minHeight: 44, padding: '8px 14px', borderRadius: 999, border: '1px solid #ccc', cursor: 'pointer', textTransform: 'capitalize',
                          background: (data.dieCutShape || 'rounded') === s ? 'var(--ink-primary)' : '#FFFFFF',
                          color: (data.dieCutShape || 'rounded') === s ? '#FFFFFF' : 'var(--ink-primary)',
                        }}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                  {(data.dieCutShape || 'rounded') === 'rounded' && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12 }}>
                      Radius (mm):
                      <input
                        type="range"
                        min={0}
                        max={10}
                        step={0.5}
                        value={data.dieCutRadiusMm ?? 3}
                        onChange={(e) => setData({ ...data, dieCutShape: 'rounded', dieCutRadiusMm: parseFloat(e.target.value) })}
                        style={{ flex: 1, minWidth: 120 }}
                      />
                      <span style={{ fontFamily: 'var(--font-mono)', minWidth: 48 }}>{data.dieCutRadiusMm ?? 3} mm</span>
                    </label>
                  )}
                  <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                    {data.dieCutShape === 'circle'
                      ? 'Circle — corner radius is half the short side (round presets).'
                      : data.dieCutShape === 'sharp'
                        ? 'Sharp — square corners, no radius.'
                        : `Rounded — ${data.dieCutRadiusMm ?? 3} mm corners (clamped to half the short side). Preview + PDF.`}
                  </div>
                </div>
              </div>
              <hr className="dotted-divider" />
              {/* Printer Calibration & Pages */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>Printer Calibration &amp; Pages</div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <label style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                    Nudge X ({units}):{' '}
                    <input
                      type="number"
                      step={0.5}
                      value={units === 'in' ? Math.round((calibration.xMm / 25.4) * 100) / 100 : calibration.xMm}
                      onChange={(e) => setCalibration({ ...calibration, xMm: units === 'in' ? (parseFloat(e.target.value) || 0) * 25.4 : parseFloat(e.target.value) || 0 })}
                      style={{ width: 68, padding: '4px 8px', borderRadius: 8, border: '1px solid #ccc' }}
                    />
                  </label>
                  <label style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>
                    Nudge Y ({units}):{' '}
                    <input
                      type="number"
                      step={0.5}
                      value={units === 'in' ? Math.round((calibration.yMm / 25.4) * 100) / 100 : calibration.yMm}
                      onChange={(e) => setCalibration({ ...calibration, yMm: units === 'in' ? (parseFloat(e.target.value) || 0) * 25.4 : parseFloat(e.target.value) || 0 })}
                      style={{ width: 68, padding: '4px 8px', borderRadius: 8, border: '1px solid #ccc' }}
                    />
                  </label>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-secondary)' }}>
                    Pages (PDF): {pagesCount}
                  </span>
                  <button className="btn-tactile" style={{ padding: '7px 12px', fontSize: 12 }} onClick={handleTestGridPdf}>
                    <Printer size={14} /> Test Sheet PDF
                  </button>
                </div>
                <div>
                  <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Saved Printer Profiles</span>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6, alignItems: 'center' }}>
                    {printerProfiles.length === 0 ? (
                      <span style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>No profiles saved yet.</span>
                    ) : (
                      printerProfiles.map((p) => (
                        <button
                          key={p.name}
                          type="button"
                          className="btn-tactile"
                          style={{ padding: '7px 12px', fontSize: 12, background: activeProfile === p.name ? 'var(--bg-surface-recessed)' : undefined }}
                          onClick={() => applyPrinterProfile(p.name)}
                        >
                          {p.name} ({p.xMm}, {p.yMm}mm)
                        </button>
                      ))
                    )}
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                    <input
                      className="input-recessed-box"
                      style={{ maxWidth: 180, padding: '7px 10px', fontSize: 12 }}
                      placeholder="Printer name, e.g. HP LaserJet"
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                    />
                    <button className="btn-tactile" style={{ padding: '7px 12px', fontSize: 12 }} onClick={savePrinterProfile} disabled={!profileName.trim()}>
                      <Save size={14} /> Save Current
                    </button>
                  </div>
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Start at slot on Page 1 (skip already-used stickers)</label>
                  <select
                    className="input-recessed-box"
                    style={{ marginTop: 6 }}
                    value={startSlot}
                    onChange={(e) => applyStartSlot(parseInt(e.target.value, 10))}
                  >
                    <option value={0}>Full fresh sheet</option>
                    {Array.from({ length: totalSlots - 1 }, (_, i) => (
                      <option key={i + 1} value={i + 1}>
                        Start at Slot #{i + 2} (skip {i + 1} used)
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          )}

          {batchActive && (
            <div style={{ background: 'var(--bg-surface-recessed)', borderRadius: 14, padding: 12, fontSize: 12, color: 'var(--ink-secondary)' }}>
              Batch active: {serializedBatch.length} row(s) — fills sequential slots across multi-page PDFs. CSV rows win over auto-number; skipped slots apply to page 1 only.
              <button className="btn-tactile" style={{ padding: '6px 12px', fontSize: 12, marginLeft: 8 }} onClick={() => setBatchRows([])}>
                <X size={13} /> Clear batch
              </button>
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
            /* Sticky preview: stays at the top while the long inspector
               scrolls, so the label/sheet is visible on first paint. */
            position: 'sticky',
            top: 12,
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
                /* 20% padding rule: the label occupies at most 80% of its
                   inspector frame (720×608 of the 900×760 box), centred
                   both axes with equal padding all round — large tall or
                   wide labels never touch the frame edge. Full preview:
                   contain-fit, never cropped (singleFit shrinks content
                   inside the fixed label box). */
                width:
                  preset.labelWidthMm *
                  Math.min(576 / preset.labelWidthMm, 486.4 / preset.labelHeightMm),
                height:
                  preset.labelHeightMm *
                  Math.min(576 / preset.labelWidthMm, 486.4 / preset.labelHeightMm),
                borderRadius: 14,
                overflow: 'hidden',
                boxShadow: '0 14px 34px rgba(17,18,21,0.12)',
                border: '1px solid var(--border-hairline)',
                flexShrink: 0,
                /* Print exact scale: --single-print-zoom scales this whole
                   card (px geometry + inner transform) to true 96dpi size. */
                '--single-print-zoom': singlePrintZoom,
              } as React.CSSProperties}
            >
              <div
                style={{
                  width: preset.labelWidthMm * 4.6,
                  height: preset.labelHeightMm * 4.6,
                  transform: `scale(${
                    Math.min(576 / preset.labelWidthMm, 486.4 / preset.labelHeightMm) / 4.6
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
              className="sheet-grid"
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
                /* Print exact scale: --sheet-print-zoom scales this whole
                   sheet (px labels, % padding/gaps) to true 96dpi size,
                   and --sheet-print-width/height/pad/gap pin the print
                   layout to the measured screen layout so the zoom ratio
                   is exact (see the state comments above). */
                '--sheet-print-zoom': sheetPrintZoom,
                '--sheet-print-width': `${sheetPrintWidth}px`,
                '--sheet-print-height': `${sheetPrintHeight}px`,
                '--sheet-pad-x': `${sheetPrintPad.x}px`,
                '--sheet-pad-y': `${sheetPrintPad.y}px`,
                '--sheet-gap-x': `${sheetPrintGap.x}px`,
                '--sheet-gap-y': `${sheetPrintGap.y}px`,
              } as React.CSSProperties}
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

      {/* Footer spacer — the fixed footer below would otherwise cover the
         last sheet row + checklist at the bottom of the scroll. Its height
         is measured from the real footer (see footerHeight above), so it
         stays correct however many rows the footer wraps to. Hidden in
         print. */}
      <div
        className="studio-footer-spacer"
        aria-hidden="true"
        style={footerHeight > 0 ? { height: footerHeight + 34 } : undefined}
      />

      {/* Merged bottom footer — the old sticky export bar and sticky
         Quick-Edit bar both pinned to bottom: 0 and overlapped by 69px,
         hiding the export bar behind the Quick-Edit bar. One fixed dock
         now holds both rows: row 1 = export actions, row 2 = Quick-Edit.
         Every button / input / badge and its handler is re-housed
         unchanged — only the container moved. Rows wrap on narrow widths
         and never clip; the footer stays reachable at every scroll
         position. bottom: 26px clears the fixed bottom ruler, left: 24px
         clears the fixed left ruler. */}
      <footer id="export-bar" className="studio-footer" ref={footerRef}>
        <div className="studio-footer-inner">
          <div className="studio-footer-row studio-footer-row--export">
            <span className="export-summary">
              {preset.name} · {formatDim(preset.labelWidthMm, units)}×{formatDim(preset.labelHeightMm, units)} · {pagesCount} page{pagesCount === 1 ? '' : 's'}
            </span>
            <button className="btn-vermilion" onClick={handlePrint} title="Print this sheet now — one tap">
              <Printer size={16} /> Print
            </button>
            <button className="btn-tactile" onClick={() => void handleTestRowPdf()} disabled={isExporting} title="Print/export only the first row">
              Test Row 1
            </button>
            <button className="btn-tactile" onClick={() => void handleExportPng()} disabled={isExporting}>
              <ImageIcon size={15} /> PNG 300 DPI
            </button>
            <button className="btn-tactile" onClick={() => void handleExportSvg()} disabled={isExporting}>
              <FileText size={15} /> SVG
            </button>
            <button className="btn-tactile" onClick={() => void handleExportZip()} disabled={isExporting} title="All labels as 300 DPI PNGs in one .zip">
              ZIP
            </button>
            <button className="btn-tactile" onClick={handleTestGridPdf} title="Low-ink alignment test grid PDF">
              <Grid size={15} /> Test Grid
            </button>
            <button className="btn-tactile" onClick={() => setShowShareModal(true)} title="Open this exact sheet on PC or phone — no login">
              <Share2 size={15} /> Open on PC
            </button>
            <button className="btn-tactile" onClick={() => void handleExportPdf()} disabled={isExporting}>
              <Download size={15} />
              {isExporting ? 'Rendering…' : `Export 100% PDF (${exactQty || (batchActive ? serializedBatch.length : activeCount)})`}
            </button>
          </div>
          <div className="studio-footer-row studio-footer-row--quickedit">
        <span style={{ fontWeight: 600, fontSize: 13 }}>Quick-Edit ({exactQty || (batchActive ? serializedBatch.length : activeCount)} labels)</span>
        <input
          className="input-recessed-box"
          style={{ maxWidth: 150, padding: '7px 10px', fontSize: 12 }}
          placeholder="BRAND"
          value={data.brandName}
          onChange={(e) => setData({ ...data, brandName: e.target.value })}
        />
        <input
          className="input-recessed-box"
          style={{ maxWidth: 150, padding: '7px 10px', fontSize: 12 }}
          placeholder="TITLE"
          value={data.title}
          onChange={(e) => setData({ ...data, title: e.target.value })}
        />
        <input
          className="input-recessed-box"
          style={{ maxWidth: 110, padding: '7px 10px', fontSize: 12 }}
          placeholder="MRP / SPEC"
          value={data.mrp}
          onChange={(e) => setData({ ...data, mrp: e.target.value })}
        />
        <button
          className="btn-tactile"
          style={{ padding: '7px 12px', fontSize: 12 }}
          onClick={() => {
            const chips = randomSampleChips(1);
            if (chips[0]) setData({ ...data, brandName: chips[0].brand, title: chips[0].title, mrp: chips[0].mrp });
          }}
        >
          <Shuffle size={13} /> Try sample
        </button>
        <button className="btn-tactile" style={{ padding: '7px 12px', fontSize: 12 }} onClick={() => setViewMode('single')}>
          Zoom Single Label →
        </button>
        <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', marginLeft: 'auto' }}>
          <span style={{ fontSize: 11, fontWeight: 700, background: '#15803D', color: '#FFFFFF', borderRadius: 999, padding: '3px 9px' }}>✓ 100% Scale ({preset.pageWidthMm > 200 ? 'A4' : 'Letter'})</span>
          <span style={{ fontSize: 11, fontWeight: 700, background: marginsSafe ? '#15803D' : '#B45309', color: '#FFFFFF', borderRadius: 999, padding: '3px 9px' }}>{marginsSafe ? '✓ Margins Safe' : '! Grid exceeds page'}</span>
          <span style={{ fontSize: 11, fontWeight: 700, background: data.codeType.startsWith('qr-') && buildSmartQrPayload(data) ? '#15803D' : '#B45309', color: '#FFFFFF', borderRadius: 999, padding: '3px 9px' }}>
            {data.codeType.startsWith('qr-') && buildSmartQrPayload(data) ? '✓ Scannable QR' : '! QR empty'}
          </span>
        </span>
        <button className="btn-tactile" style={{ padding: '7px 12px', fontSize: 12 }} onClick={() => void handleTestRowPdf()} disabled={isExporting}>
          Test Row 1
        </button>
        <button className="btn-vermilion" style={{ padding: '8px 16px' }} onClick={() => void handleExportPdf()} disabled={isExporting}>
          <Download size={15} /> Download Print-Ready PDF ({exactQty || (batchActive ? serializedBatch.length : activeCount)} Labels)
        </button>
          </div>
        </div>
      </footer>

      {/* Modals */}
      {showBatchModal && (
        <BatchModal
          template={initialTemplate}
          base={data}
          slotsPerPage={totalSlots}
          onClose={() => setShowBatchModal(false)}
          onApply={(rows) => {
            setBatchRows(rows);
            setExportNote(`${rows.length} label(s) applied from the batch table.`);
          }}
        />
      )}
      {showShareModal && (
        <ShareModal templateId={initialTemplate.id} preset={preset} data={data} exactQty={exactQty || undefined} onClose={() => setShowShareModal(false)} />
      )}
      {showCalibrationModal && (
        <CalibrationModal
          preset={preset}
          offset={calibration}
          units={units}
          labelCount={exactQty || (batchActive ? serializedBatch.length : activeCount)}
          activeProfileName={activeProfile || undefined}
          onNudge={handleNudge}
          onExportPdf={() => { setShowCalibrationModal(false); void handleExportPdf(); }}
          onPrintRow1={() => { setShowCalibrationModal(false); void handleTestRowPdf(); }}
          onClose={() => setShowCalibrationModal(false)}
        />
      )}
      {showPrintGuide && (
        <div
          role="dialog"
          aria-label="Print Guide"
          style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(17,18,21,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 12px', overflowY: 'auto' }}
          onClick={(e) => { if (e.target === e.currentTarget) setShowPrintGuide(false); }}
        >
          <div className="tactile-card" style={{ width: 'min(560px, 100%)', padding: 24 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div style={{ fontWeight: 700, fontSize: 17 }}>How printing works</div>
              <button className="btn-tactile" style={{ padding: '6px 10px' }} onClick={() => setShowPrintGuide(false)} aria-label="Close">
                <X size={15} />
              </button>
            </div>
            <div style={{ fontSize: 14, lineHeight: 1.7, color: 'var(--ink-secondary)', marginTop: 12 }}>
              <p><strong>1. Print at 100% / Actual Size.</strong> Never &ldquo;Fit to page&rdquo; — the PDF is already at true size.</p>
              <p><strong>2. Match the paper size.</strong> In the print dialog, set the paper size to your sheet — e.g. 4&times;6&Prime; for thermal shipping labels, A4 for A4 sheets. If the dialog stays on A4, a 4&times;6&Prime; label prints true-size but small in the middle of the page. Under More settings, set Margins to Default and turn OFF &ldquo;Headers and footers&rdquo; — otherwise the date, title and URL print on your label sheet.</p>
              <p><strong>3. One-tap print.</strong> Tap Print and your phone or computer&apos;s print dialog does the rest — it lists AirPrint printers on iPhone and Android system printers, including portable Bluetooth / Wi-Fi printers. Browsers can&apos;t talk to a Bluetooth printer directly, so the system dialog is the route.</p>
              <p><strong>4. Test first.</strong> Print Row 1 only, or download the Test Grid PDF and hold it over your sticker sheet against a window. If it drifts, nudge X/Y by 0.5 mm in calibration.</p>
              <p><strong>5. Nothing uploads.</strong> Every label, barcode and QR is generated on this device.</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
