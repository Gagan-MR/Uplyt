import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowDown,
  ArrowLeftRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  Copy,
  Download,
  FileText,
  Grid,
  Image as ImageIcon,
  Languages,
  Link2,
  LogIn,
  LogOut,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Printer,
  RotateCcw,
  RotateCw,
  Save,
  ScanLine,
  Scissors,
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
  computeBestBefore,
  effectiveCodeValue,
  effectiveCornerRadiusMm,
  formatDisplayDate,
} from '../engine/sheetPresets';
import {
  applySerialization,
} from '../engine/batchCsv';
import {
  buildSmartQrPayload,
  generateBarcodeDataUrl,
  generateQrDataUrl,
  isSampleQrPayload,
} from '../engine/barcodeVector';
import {
  CalibrationOffset,
  exportAlignmentTestPdf,
  exportCalibrationTestPdf,
  exportSheetToPdf,
  exportTestRowPdf,
} from '../engine/pdfExporter';
import {
  exportKissCutDxf,
  exportKissCutSvg,
  labelOutlinePath,
} from '../engine/kissCutExport';
import {
  LabelImageFormat,
  exportLabelFormat,
  exportLabelPng,
  exportLabelSvg,
  exportLabelsToZip,
  exportMiniThermalPng,
  miniThermalDotSize,
  renderLabelPngBlob,
} from '../engine/imageExporter';
import { randomSampleForTemplate, randomSampleChips } from '../engine/randomSamples';
import { translateText } from '../engine/translations';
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
  validateCode128,
  validateEan13,
  validateQrPayload,
  validateUpcA,
} from '../engine/labelExtras';
import type { EmblemId, LabelLanguage } from '../engine/labelExtras';
import { SafetyIcon } from './SafetyIcons';
import { Emblem } from './Emblems';
import { LabelPreview, InlineEditField, InlineEditHandlers } from './LabelPreview';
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


/**
 * Truthful page/format name for the 100%-scale badge. Width alone cannot
 * distinguish A4 from US Letter, and it mislabels every thermal preset
 * as Letter, so derive the label from the preset's category, stock type
 * and exact page dimensions (with dimensions as the custom-size fallback).
 */
function presetFormatLabel(preset: SheetPreset): string {
  const trim = (value: number) => String(Math.round(value * 100) / 100);
  const near = (value: number, target: number) => Math.abs(value - target) < 0.25;

  if (preset.miniThermal) {
    return preset.continuousRoll
      ? `${trim(preset.pageWidthMm)}mm Roll`
      : `${trim(preset.pageWidthMm)}×${trim(preset.pageHeightMm)}mm Mini Thermal`;
  }
  if (preset.category === 'Direct Thermal') {
    return `${trim(preset.pageWidthMm / 25.4)}×${trim(preset.pageHeightMm / 25.4)} Thermal`;
  }
  if (near(preset.pageWidthMm, 215.9) && near(preset.pageHeightMm, 279.4)) return 'Letter';
  if (near(preset.pageWidthMm, 210) && near(preset.pageHeightMm, 297)) return 'A4';
  return `${trim(preset.pageWidthMm)}×${trim(preset.pageHeightMm)}mm`;
}

interface FooterMenuItem {
  label: string;
  description: string;
  icon: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
}

interface FooterMenuGroup {
  label: string;
  items: FooterMenuItem[];
}

/**
 * One compact footer dropdown. This replaces the old wall of export
 * pills (and their copies in the header, toolbar and Print panel):
 * every file format lives in Download, every secondary action in More.
 */
const FooterActionMenu: React.FC<{
  label: string;
  icon: React.ReactNode;
  groups: FooterMenuGroup[];
  note?: string;
  disabled?: boolean;
  className?: string;
  /** Footer menus open up; the header overflow menu opens down. */
  placement?: 'up' | 'down';
  /** Icon-only trigger (label becomes the accessible name). */
  iconOnly?: boolean;
}> = ({ label, icon, groups, note, disabled = false, className = '', placement = 'up', iconOnly = false }) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const onMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('.footer-menu-item:not(:disabled)')
    );
    if (items.length === 0) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : event.key === 'ArrowDown'
            ? (current + 1) % items.length
            : (current - 1 + items.length) % items.length;
    items[next].focus();
  };

  return (
    <div className={`footer-action-menu ${className}`} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="btn-tactile footer-menu-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={iconOnly ? label : undefined}
        title={iconOnly ? label : undefined}
        disabled={disabled}
        onClick={() => setOpen((value) => !value)}
      >
        {icon}
        {!iconOnly && label}
        {!iconOnly && <ChevronDown size={14} className="footer-menu-chevron" aria-hidden="true" />}
      </button>
      {open && (
        <div
          className={`footer-menu-popover${placement === 'down' ? ' footer-menu-popover--down' : ''}`}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKeyDown}
        >
          {groups.map((group) => (
            <div className="footer-menu-group" key={group.label}>
              <div className="footer-menu-heading">{group.label}</div>
              {group.items.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  className="footer-menu-item"
                  disabled={item.disabled}
                  onClick={() => {
                    setOpen(false);
                    item.onClick();
                  }}
                >
                  <span className="footer-menu-item-icon">{item.icon}</span>
                  <span className="footer-menu-item-copy">
                    <strong>{item.label}</strong>
                    <small>{item.description}</small>
                  </span>
                </button>
              ))}
            </div>
          ))}
          {note && <p className="footer-menu-note">{note}</p>}
        </div>
      )}
    </div>
  );
};

// Picker order is a product choice, not the data order in labelExtras:
// English first, Kannada immediately after it (the owner's home language),
// then the remaining languages in their existing order.
const ORDERED_LANGUAGES = (['en', 'kn', 'hi', 'mr', 'gu', 'ta', 'bn'] as const)
  .map((code) => LANGUAGES.find((l) => l.code === code))
  .filter((l): l is (typeof LANGUAGES)[number] => Boolean(l));

export const StudioWorkspace: React.FC<StudioWorkspaceProps> = ({
  initialTemplate,
  autoPrint = false,
  onBackHome,
}) => {
  const autoPrintedRef = useRef(false);
  // Footer spacer height (measured, not guessed): the compact 2-row
  // footer is ~120px at 1920px (~320px at 390px where it wraps). A
  // ResizeObserver keeps the spacer at footer height + the 26px bottom
  // ruler + 8px air, so the last sheet row and the checklist always
  // scroll fully into view. Until the first measurement the CSS
  // fallback (150px / 320px mobile) applies.
  const footerRef = useRef<HTMLElement | null>(null);
  const [footerHeight, setFooterHeight] = useState(0);
  // Footer hide/show: collapsed = a slim strip (toggle + summary + the
  // two essential actions) that never blocks content. Default expanded.
  // The ResizeObserver below measures the footer in both states, so the
  // spacer always matches the real height.
  const [footerCollapsed, setFooterCollapsed] = useState(false);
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
  // Deterministic print: wait for webfonts AND the next two animation
  // frames before opening the dialog — never a fixed setTimeout. The old
  // 800ms timer raced font loading and the @page/layout settle, so in
  // real Chrome the sheet sometimes printed half-set (wrong scale, header
  // / footer present). fonts.ready + double rAF means the @page size /
  // margins and the measured sheet zoom are applied before print().
  const printWhenReady = () => {
    void (async () => {
      try {
        await document.fonts.ready;
      } catch {
        /* fonts API unavailable — fall through to the frames below */
      }
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      window.print();
    })();
  };
  useEffect(() => {
    if (!autoPrint || autoPrintedRef.current) return;
    autoPrintedRef.current = true;
    setViewMode('sheet');
    printWhenReady();
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  // True when the last language switch left some text untranslated
  // (custom text with no table entry — kept exactly as-is, see picker).
  const [langUntranslated, setLangUntranslated] = useState(false);
  // On labels too short to display safety icons, keep their optional
  // picker collapsed until the user explicitly asks to add/edit icons.
  const [safetyIconsOpen, setSafetyIconsOpen] = useState(false);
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
  // Click-to-edit on the label (single view): one transaction per
  // in-place edit. Start snapshots the data, typing streams live
  // (panel fields stay in sync, no undo flood), commit pushes ONE
  // undo entry, Esc restores the snapshot.
  const dataRef = useRef(data);
  useEffect(() => {
    dataRef.current = data;
  }, [data]);
  const inlineOriginalRef = useRef<LabelData | null>(null);
  const inlineEdit: InlineEditHandlers = {
    onStart: () => {
      if (!inlineOriginalRef.current) inlineOriginalRef.current = dataRef.current;
    },
    onChange: (field: InlineEditField, value: string) => {
      setCustomized(true);
      dataRef.current = { ...dataRef.current, [field]: value };
      setDataRaw((prev) => (prev[field] === value ? prev : { ...prev, [field]: value }));
    },
    onCommit: () => {
      const orig = inlineOriginalRef.current;
      inlineOriginalRef.current = null;
      if (orig && JSON.stringify(orig) !== JSON.stringify(dataRef.current)) {
        setUndoStack((prev) => [...prev.slice(-19), orig]);
        setRedoStack([]);
      }
    },
    onCancel: () => {
      const orig = inlineOriginalRef.current;
      inlineOriginalRef.current = null;
      if (orig) {
        dataRef.current = orig;
        setDataRaw(orig);
      }
    },
  };
  // Inspector steps: Sheet / Content / Style / Print. Print is a real
  // inspector panel (not a scroll to the always-visible footer), and
  // Sheet contains the Layout chooser (ready-made vs custom layout).
  const [activeTab, setActiveTab] = useState<'content' | 'style' | 'sheet' | 'print'>('content');
  const [layoutMode, setLayoutMode] = useState<'ready' | 'custom'>('ready');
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
  // Per-slot sheet state, keyed `${page}:${slot}` — a slot's design, skip
  // and removal live on its own sheet page, so added sheets and batch
  // pages never share (or clobber) each other's slots.
  const [skippedSlots, setSkippedSlots] = useState<Set<string>>(new Set());
  const [removedSlots, setRemovedSlots] = useState<Set<string>>(new Set());
  const [addedSlots, setAddedSlots] = useState<Set<string>>(new Set());
  const [extraSheets, setExtraSheets] = useState(0);
  const [currentPage, setCurrentPage] = useState(0);
  const [showCutGuides, setShowCutGuides] = useState<boolean>(true);
  /** Kiss Cut: red cut outlines over every active label on the sheet
   * (plotter preview) + SVG/DXF export in the footer. Default OFF. */
  const [showKissCut, setShowKissCut] = useState<boolean>(false);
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
  // Single-label inspector: fit the card to the preview panel's width.
  // The card's width budget was a fixed 576px — on a 390px phone the
  // panel is ~324px wide, so the 576px card overflowed both sides and
  // the left edge (brand start, title start, barcode) sat unreachable
  // behind overflow:auto at scrollLeft 0 (measured: card x -93, w 576).
  // Measure the panel's content width and cap the budget at it; desktop
  // panels are wider than 576px, so the desktop render is unchanged.
  const previewSectionRef = useRef<HTMLElement>(null);
  const [previewW, setPreviewW] = useState(576);
  useLayoutEffect(() => {
    const el = previewSectionRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const measure = () => {
      const cs = getComputedStyle(el);
      const w = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      if (w > 0) setPreviewW(w);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Width budget for the single-label card: 576px on desktop, the panel's
  // content width on narrow screens.
  const singleFitW = Math.min(576, previewW);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportNote, setExportNote] = useState<string>('');

  // --- Batch CSV ---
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

  /* ---- Sheet pages + per-slot add/remove ---------------------------------
     The Studio shows one sheet page at a time. Page 1 is the base sheet;
     batch rows flow across the batch pages; sheets the user adds start
     filled with the current design (same as page 1's default). */
  const totalSlots = preset.rows * preset.cols;
  const batchPages = batchActive ? Math.ceil(serializedBatch.length / totalSlots) : 0;
  const totalPages = (batchActive ? batchPages : 1) + extraSheets;
  const page = Math.min(currentPage, totalPages - 1);
  const slotKey = (p: number, i: number) => `${p}:${i}`;
  const underlyingForSlot = (p: number, idx: number): LabelData | null => {
    if (batchActive) {
      if (p < batchPages) return serializedBatch[p * totalSlots + idx] ?? null;
      return data; // manually added sheet: filled with the current design
    }
    return data;
  };
  const itemForSlot = (p: number, idx: number): LabelData | null => {
    const k = slotKey(p, idx);
    if (removedSlots.has(k)) return null;
    if (addedSlots.has(k)) return data;
    return underlyingForSlot(p, idx);
  };
  const printableOnPage = (p: number) => {
    let n = 0;
    for (let i = 0; i < totalSlots; i++) {
      if (skippedSlots.has(slotKey(p, i))) continue;
      if (itemForSlot(p, i) !== null) n++;
    }
    return n;
  };
  const activeCount = printableOnPage(page);
  const printableCount = Array.from({ length: totalPages }, (_, p) => printableOnPage(p)).reduce((a, b) => a + b, 0);
  const labelCount = exactQty || printableCount;
  const pagesCount = totalPages * (duplexEnabled ? 2 : 1);
  // Kiss-cut exports cover page 1 only — pass page 1's skipped + removed slots as numbers.
  const pageZeroSkipped = () =>
    new Set([...skippedSlots, ...removedSlots].filter((k) => k.startsWith('0:')).map((k) => Number(k.split(':')[1])));
  const handleAddSlot = (idx: number) => {
    const k = slotKey(page, idx);
    setRemovedSlots((prev) => {
      const next = new Set(prev);
      next.delete(k);
      return next;
    });
    // Only mark the slot as added when it has no underlying design
    // (batch ran out on the last batch page) — otherwise clearing the
    // removal restores the design that was there.
    if (underlyingForSlot(page, idx) === null) {
      setAddedSlots((prev) => new Set(prev).add(k));
    }
  };
  const handleRemoveSlot = (idx: number) => {
    const k = slotKey(page, idx);
    setRemovedSlots((prev) => new Set(prev).add(k));
    setSkippedSlots((prev) => {
      const next = new Set(prev);
      next.delete(k);
      return next;
    });
    setAddedSlots((prev) => {
      const next = new Set(prev);
      next.delete(k);
      return next;
    });
  };
  const addSheet = () => {
    const next = totalPages;
    setExtraSheets((n) => n + 1);
    setCurrentPage(next);
  };
  const removeLastSheet = () => {
    if (extraSheets === 0) return;
    const last = totalPages - 1;
    const dropPage = (s: Set<string>) => new Set([...s].filter((k) => !k.startsWith(`${last}:`)));
    setRemovedSlots((prev) => dropPage(prev));
    setAddedSlots((prev) => dropPage(prev));
    setSkippedSlots((prev) => dropPage(prev));
    setExtraSheets((n) => n - 1);
    setCurrentPage((p) => Math.min(p, totalPages - 2));
  };

  // --- Custom Layout builder ---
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
        const url = generateBarcodeDataUrl(data.codeValue, 'CODE128', ink, { wide: data.layoutStyle === 'barcode-bottom' });
        if (active) setLiveCodeImg(url);
        return;
      }
      if (data.codeType === 'ean13') {
        const url = generateBarcodeDataUrl(data.codeValue, 'EAN13', ink, { wide: data.layoutStyle === 'barcode-bottom' });
        if (active) setLiveCodeImg(url);
        return;
      }
      if (data.codeType === 'upc-a') {
        const url = generateBarcodeDataUrl(data.codeValue, 'UPCA', ink, { wide: data.layoutStyle === 'barcode-bottom' });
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
    data.layoutStyle,
  ]);

  const toggleSlotSkip = (idx: number) => {
    const k = slotKey(page, idx);
    setSkippedSlots((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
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
        registrationMarks: showKissCut,
        exactQty: exactQty || undefined,
        removedSlots,
        addedSlots,
        pageCount: totalPages,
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

  /** Mini thermal: exact 203-dpi dot-size PNG for the printer's phone
   * app (NIIMBOT / Phomemo / Nelko-style minis, 58mm Bluetooth). Web
   * Share where available, download elsewhere — the note says exactly
   * which happened; a download is never reported as sent. */
  const handleExportMiniThermalPng = async () => {
    if (!preset.miniThermal) {
      setPaperFilter('Thermal');
      setLayoutMode('ready');
      setActiveTab('sheet');
      setExportNote(
        'Choose a Mini Thermal size first (50×30, 40×30, 50×40, 40×60, 50×80 or 57mm continuous), then tap Mini Thermal PNG.'
      );
      return;
    }
    setIsExporting(true);
    setExportNote('');
    try {
      const result = await exportMiniThermalPng(preset, data);
      if (result.status === 'shared') {
        setExportNote(
          `Mini Thermal PNG shared (${result.width}×${result.height}px, 203 dpi, pure black/white) — in your printer app, print it at 100% / actual size.`
        );
      } else if (result.status === 'downloaded') {
        setExportNote(
          `Mini Thermal PNG downloaded (${result.width}×${result.height}px, 203 dpi, pure black/white) — open or share it in your printer app. It was not sent automatically.`
        );
      } else {
        setExportNote('Mini Thermal PNG share was cancelled — nothing was sent or downloaded.');
      }
    } catch {
      setExportNote('Mini Thermal PNG export failed in this browser — please try again.');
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

  /** Extra single-label formats (JPEG/WebP/AVIF/GIF/TIFF/HTML) at
   * 300 DPI through the shared canvas renderer. A format this browser
   * cannot encode fails with an honest note — never a renamed PNG. */
  const handleExportFormat = async (format: LabelImageFormat) => {
    setIsExporting(true);
    setExportNote('');
    try {
      const result = await exportLabelFormat(preset, data, format);
      const kb = Math.max(1, Math.round(result.bytes / 1024));
      setExportNote(
        format === 'html'
          ? `HTML label downloaded (${preset.labelWidthMm}×${preset.labelHeightMm}mm, ${kb} KB) — opens offline in any browser and prints at true size.`
          : `${format.toUpperCase()} label downloaded (${result.width}×${result.height}px at 300 DPI, ${kb} KB).`
      );
    } catch (err) {
      setExportNote(
        err instanceof Error && err.message.includes('not supported')
          ? err.message
          : `${format.toUpperCase()} export failed in this browser — please try again.`
      );
    } finally {
      setIsExporting(false);
    }
  };

  /** Kiss-cut exports: cut outlines for a plotter at true mm scale.
   * Same sheet, same slots, same calibration as the PDF — the blade
   * cuts where the ink is. SVG for Cricut/Silhouette, DXF for
   * Brother/LightBurn/any CAD-style cutter. */
  const kissCutOptions = {
    skippedSlots,
    calibration,
    exactQty: exactQty || undefined,
    batch: batchActive ? serializedBatch : undefined,
    bleedMm: data.bleedMm ?? (duplexEnabled ? 2 : 0),
  };

  const handleExportKissSvg = () => {
    setIsExporting(true);
    setExportNote('');
    try {
      const n = exportKissCutSvg(preset, data, { ...kissCutOptions, skippedSlots: pageZeroSkipped() });
      setExportNote(`Kiss-cut SVG exported — ${n} outline(s) at true mm scale, registration marks included. Cut only the red outlines; the green marks are for plotter alignment.`);
    } catch {
      setExportNote('Kiss-cut SVG export failed in this browser — please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleExportKissDxf = () => {
    setIsExporting(true);
    setExportNote('');
    try {
      const n = exportKissCutDxf(preset, data, { ...kissCutOptions, skippedSlots: pageZeroSkipped() });
      setExportNote(`Kiss-cut DXF exported — ${n} outline(s) at true mm scale (mm units), registration marks included. Cut only the CUT layer; the REG layer is for plotter alignment.`);
    } catch {
      setExportNote('Kiss-cut DXF export failed in this browser — please try again.');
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
        const sample = isSampleQrPayload(payload);
        const ok = validateQrPayload(payload) && !sample;
        return { label, ok, detail: sample ? `QR is a SAMPLE — scans to demo data (${payload.slice(0, 48)}${payload.length > 48 ? '…' : ''}) — replace with your own link/number` : ok ? `QR payload parses — ${payload.slice(0, 48)}${payload.length > 48 ? '…' : ''}` : 'QR payload is empty or invalid' };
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
    // Re-rolling sample content should not silently add or remove icons
    // the user deliberately chose; generated samples start with none.
    setData({
      ...randomSampleForTemplate(initialTemplate, seed, data.language),
      safetyIcons: data.safetyIcons || [],
    });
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
    setSkippedSlots(new Set(Array.from({ length: n }, (_, i) => `0:${i}`)));
  };

  const applyCustomGrid = () => {
    const labelW = customForm.autoLabel ? Math.round(computedLabelW * 10) / 10 : customForm.labelW;
    const labelH = customForm.autoLabel ? Math.round(computedLabelH * 10) / 10 : customForm.labelH;
    const custom: SheetPreset = {
      id: 'custom-grid',
      name: `Custom Layout ${customForm.cols}×${customForm.rows} (${labelW}×${labelH}mm)`,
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
    setLayoutMode('custom');
    setExportNote(`Custom layout applied — ${custom.cols}×${custom.rows}, ${labelW}×${labelH} mm labels. Sheet preview, PDF and print update live.`);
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
  const calibrationDone = calibration.xMm !== 0 || calibration.yMm !== 0;
  const handlePrint = () => printWhenReady();
  const applyExactQuantity = () => {
    const n = parseInt(exactQtyInput, 10);
    if (n > 0) {
      setExactQty(n);
      setExportNote(`Exact quantity set: ${n} label(s). The sheet + PDF contain exactly ${n} — last page partial, no duplicates.`);
    } else {
      setExportNote('Enter a quantity greater than 0, or use full sheets.');
    }
  };
  const bestBefore = computeBestBefore(data.mfgDate, data.shelfLifeMonths);
  const mfgFormatted = formatDisplayDate(data.mfgDate);


  // The real generated barcode/QR image for a slot — only when the slot's
  // code is the current label's code (liveCodeImg is generated for the
  // edited label). Otherwise the shared renderer shows the code value as
  // plain text, never a fake barcode.
  const codeImgFor = (item: LabelData): string | undefined =>
    liveCodeImg !== '' && item.codeValue === data.codeValue && item.codeType === data.codeType
      ? liveCodeImg
      : undefined;


  /* Print exact-scale zoom for the single-label card: the card is drawn
     on screen at labelWidthMm × singleCardScale px; true print is 96dpi
     (3.7795 px/mm), so zoom by (labelWidthMm × 96/25.4) / cardScreenWidth.
     Same zoom approach as the sheet — the screen geometry stays whole
     and is scaled, never flattened to width/height auto (that broke the
     transform geometry and clipped text in print). */
  const singleCardScale = Math.min(576 / preset.labelWidthMm, 486.4 / preset.labelHeightMm);
  const singlePrintZoom = (preset.labelWidthMm * 96) / 25.4 / (preset.labelWidthMm * singleCardScale);
  const selectedSafetyIcons = data.safetyIcons || [];
  const safetyIconsVisible = preset.labelHeightMm >= SAFETY_ICON_MIN_HEIGHT_MM;
  const safetyPickerOpen = safetyIconsVisible || safetyIconsOpen;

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
      {/* ONE header line: identity, the 4 steps, the view dock and the
          secondary actions (overflow menu) share a single sticky bar.
          The dock is one recessed segmented control — Single/Sheet,
          Front/Back, Guides — no icons, no orange outlines. */}
      <header className="studio-header">
        <div className="studio-header-id">
          <button className="btn-tactile studio-header-key" onClick={onBackHome} aria-label="Back to templates">
            <ArrowLeft size={15} /> Back
          </button>
          <div
            className="studio-title-wrap"
            title={`${initialTemplate.title} — ${preset.name} · ${preset.pageWidthMm}×${preset.pageHeightMm}mm · ${activeCount}/${totalSlots} active slots`}
          >
            <span className="studio-title">{initialTemplate.title}</span>
            <span className="studio-subtitle">
              {preset.name} · {activeCount}/{totalSlots} slots
              {batchActive ? ` · Batch ${serializedBatch.length}` : ''}
              {duplexEnabled ? ' · Duplex' : ''}
            </span>
          </div>
        </div>

        <nav className="studio-steps" aria-label="Studio steps">
          {(
            [
              ['1', 'Sheet', 'sheet'],
              ['2', 'Content', 'content'],
              ['3', 'Style', 'style'],
              ['4', 'Print', 'print'],
            ] as const
          ).map(([num, label, tab]) => (
            <button
              key={num}
              type="button"
              className="studio-step"
              aria-current={activeTab === tab ? 'step' : undefined}
              onClick={() => setActiveTab(tab)}
            >
              <span className="step-num">{num}</span>
              {label}
            </button>
          ))}
        </nav>

        <div className="hardware-dock" role="group" aria-label="Preview view">
          <div className="dock-group" role="group" aria-label="Single label or full sheet">
            <button
              type="button"
              className={`dock-btn ${viewMode === 'single' ? 'selected' : ''}`}
              aria-pressed={viewMode === 'single'}
              onClick={() => setViewMode('single')}
              title="Single label zoom view"
            >
              Single
            </button>
            <button
              type="button"
              className={`dock-btn ${viewMode === 'sheet' ? 'selected' : ''}`}
              aria-pressed={viewMode === 'sheet'}
              onClick={() => setViewMode('sheet')}
              title="Full sheet view"
            >
              Sheet
            </button>
          </div>
          <span className="dock-divider" aria-hidden="true" />
          <div className="dock-group" role="group" aria-label="Front or back side">
            <button
              type="button"
              className={`dock-btn ${side === 'front' ? 'selected' : ''}`}
              aria-pressed={side === 'front'}
              onClick={() => setSide('front')}
              title="Front side"
            >
              Front
            </button>
            <button
              type="button"
              className={`dock-btn ${side === 'back' ? 'selected' : ''}`}
              aria-pressed={side === 'back'}
              onClick={() => setSide('back')}
              title="Back side (duplex)"
            >
              Back
            </button>
          </div>
          <span className="dock-divider" aria-hidden="true" />
          <button
            type="button"
            className={`dock-btn ${showCutGuides ? 'selected' : ''}`}
            aria-pressed={showCutGuides}
            onClick={() => setShowCutGuides((v) => !v)}
            title="Toggle cut guidelines"
          >
            Guides
          </button>
        </div>

        <div className="studio-header-actions">
          <button
            className="btn-tactile studio-header-key studio-header-icon"
            onClick={undo}
            disabled={undoStack.length === 0}
            title="Undo last edit"
            aria-label="Undo"
          >
            <Undo2 size={15} />
          </button>
          <button
            className="btn-tactile studio-header-key studio-header-icon"
            onClick={redo}
            disabled={redoStack.length === 0}
            title="Redo"
            aria-label="Redo"
          >
            <Redo2 size={15} />
          </button>
          <button
            className="btn-tactile studio-header-key"
            onClick={() => setShowBatchModal(true)}
            title="CSV batch mail-merge, mix & match and auto-sequence"
          >
            <FileText size={15} /> Batch{batchActive ? ` (${serializedBatch.length})` : ''}
          </button>
          <FooterActionMenu
            label="More studio actions"
            icon={<MoreHorizontal size={16} />}
            iconOnly
            placement="down"
            className="studio-header-menu"
            groups={[
              {
                label: 'Studio',
                items: [
                  {
                    label: 'Shuffle sample',
                    description: 'Fill this label with new random sample content',
                    icon: <Shuffle size={16} />,
                    onClick: () =>
                      setData({
                        ...randomSampleForTemplate(
                          initialTemplate,
                          (Math.random() * 0xffffffff) >>> 0,
                          data.language,
                        ),
                        safetyIcons: data.safetyIcons || [],
                      }),
                  },
                  ...(authUser
                    ? []
                    : [
                        {
                          label: 'Sign in',
                          description: isFirebaseConfigured
                            ? 'Sign in with Google to sync presets'
                            : 'Sign in is not set up yet',
                          icon: <LogIn size={16} />,
                          onClick: () => void handleSignIn(),
                        },
                      ]),
                  {
                    label: `Library${cloudPresets.length > 0 ? ` (${cloudPresets.length})` : ''}`,
                    description: authUser
                      ? `Saved presets · ${authUser.email || 'signed in'}`
                      : 'Saved cloud presets',
                    icon: <Cloud size={16} />,
                    onClick: () => {
                      setShowCloud((v) => !v);
                      if (!showCloud) void loadCloudPresets();
                    },
                  },
                  {
                    label:
                      calibration.xMm !== 0 || calibration.yMm !== 0
                        ? `Calibrate · offset (${calibration.xMm}, ${calibration.yMm}mm)`
                        : 'Calibrate',
                    description: 'Printer alignment offset',
                    icon: <Sliders size={16} />,
                    onClick: () => setShowCalibration((v) => !v),
                  },
                ],
              },
            ]}
          />
        </div>
      </header>

      {firebaseNote && (
        <div className="studio-note" style={{ background: 'var(--bg-surface-primary)', borderBottom: '1px solid var(--border-hairline)', padding: '6px 20px', fontSize: 13, color: 'var(--ink-secondary)', display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
          <span>{firebaseNote}</span>
          <button className="btn-tactile" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => setFirebaseNote('')}>
            <X size={13} /> Dismiss
          </button>
        </div>
      )}
      {exportNote && (
        <div className="studio-note" style={{ background: 'var(--bg-surface-primary)', borderBottom: '1px solid var(--border-hairline)', padding: '6px 20px', fontSize: 13, color: 'var(--ink-secondary)' }}>
          {exportNote}
        </div>
      )}

      {/* Studio top toolbar — sheet summary + quick actions (all working). */}
      <div
        className="studio-toolbar"
        style={{
          background: 'var(--bg-surface-primary)',
          borderBottom: '1px solid var(--border-hairline)',
          padding: '5px 16px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          alignItems: 'center',
          justifyContent: 'flex-start',
        }}
      >
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-secondary)' }}>
          {preset.cols}×{preset.rows} · {totalSlots}/pg · {formatDim(preset.labelWidthMm, units)} × {formatDim(preset.labelHeightMm, units)}
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="btn-tactile" style={{ padding: '5px 10px', fontSize: 12 }} onClick={handleMixFlavors} title="Re-randomise samples across all labels on the sheet">
            <Shuffle size={13} /> Mix Flavors
          </button>
          <button className="btn-tactile" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => setActiveTab('content')} title="Open the auto-number panel">
            #{serialEnabled && serializedBatch.length > 0 ? `${serializedBatch[0].serialNumber}→${serializedBatch[serializedBatch.length - 1].serialNumber}` : '001→030'}
          </button>
          <button className="btn-tactile" style={{ padding: '5px 10px', fontSize: 12 }} onClick={handleScanTest} title="Validate every barcode checksum + QR payload on this sheet">
            <ScanLine size={13} /> Scan-Test
          </button>
          <button
            className="btn-tactile"
            style={{ padding: '5px 10px', fontSize: 12, background: data.cropMarks ? 'var(--bg-surface-recessed)' : undefined }}
            onClick={() => setData({ ...data, cropMarks: !(data.cropMarks ?? showCutGuides) })}
            title="Toggle corner crop marks in the PDF"
          >
            Crop Marks {data.cropMarks ?? showCutGuides ? 'On' : 'Off'}
          </button>
          <button
            className="btn-tactile"
            style={{ padding: '5px 10px', fontSize: 12, background: showKissCut ? 'var(--bg-surface-recessed)' : undefined }}
            onClick={() => setShowKissCut((v) => !v)}
            title="Show the plotter cut outlines on the sheet — export them as SVG or DXF from the footer"
          >
            <Scissors size={13} /> Kiss Cut {showKissCut ? 'On' : 'Off'}
          </button>
          <button
            className="btn-tactile"
            style={{ padding: '5px 10px', fontSize: 12 }}
            onClick={() => (skippedSlots.size > 0 ? setSkippedSlots(new Set()) : applyStartSlot(1))}
            title="Skip already-used stickers on page 1"
          >
            Skip Used Slots{skippedSlots.size > 0 ? ` (${skippedSlots.size})` : ''}
          </button>
          <button className="btn-tactile" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => void handleWhatsAppProof()} title="Share a proof PNG of this label on WhatsApp">
            <MessageCircle size={13} /> WhatsApp Proof
          </button>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginLeft: 'auto' }}>
          {[
            { done: true, label: '1. Sheet Ready' },
            { done: customized, label: '2. Text Customized' },
          ].map((s) => (
            <span key={s.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: s.done ? '#15803D' : 'var(--ink-secondary)' }}>
              <span style={{ width: 18, height: 18, borderRadius: '50%', background: s.done ? '#15803D' : 'var(--bg-surface-recessed)', color: s.done ? '#FFFFFF' : 'var(--ink-secondary)', display: 'inline-grid', placeItems: 'center', fontSize: 10 }}>
                {s.done ? '✓' : '·'}
              </span>
              {s.label}
            </span>
          ))}
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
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
              style={{ padding: '5px 10px', fontSize: 12 }}
              onClick={applyExactQuantity}
            >
              Set
            </button>
            {exactQty && (
              <button className="btn-tactile" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => { setExactQty(null); setExactQtyInput(''); }}>
                Clear
              </button>
            )}
          </span>
        </div>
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
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <input
                  className="input-recessed-box"
                  style={{ maxWidth: 280 }}
                  placeholder="Preset name, e.g. Roasted Almond Butter 250g"
                  value={cloudName}
                  onChange={(e) => setCloudName(e.target.value)}
                />
                <button className="btn-tactile" style={{ padding: '6px 13px' }} onClick={() => void handleSaveCloud()}>
                  <Save size={15} /> Save current as cloud preset
                </button>
                <button className="btn-tactile" style={{ padding: '6px 13px' }} onClick={() => void loadCloudPresets()}>
                  Refresh
                </button>
                <button className="btn-tactile" style={{ padding: '6px 13px' }} onClick={() => void logOutUser()}>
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
                    <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', background: 'var(--bg-surface-recessed)', borderRadius: 14, padding: '10px 14px' }}>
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
            padding: '6px 20px',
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
            <button className="btn-tactile" style={{ padding: '5px 10px', fontSize: 12 }} onClick={exportCalibrationTestPdf}>
              <Printer size={14} /> Download 20mm Ruler Test PDF
            </button>
            <button className="btn-tactile" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => setShowCalibration(false)}>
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
          gap: 16,
          padding: 16,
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
        <aside className="tactile-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* (No tab row here — the progress strip above is the Studio's
              only navigation; it sets activeTab. The panels below switch
              on the same state.) */}

          {activeTab === 'content' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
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
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Net Weight / Qty</label>
                  <input className="input-recessed-box" placeholder="250g" value={data.netWeight} onChange={(e) => setData({ ...data, netWeight: e.target.value })} />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>MRP (Rs.)</label>
                  <input className="input-recessed-box" placeholder="299" value={data.mrp} onChange={(e) => setData({ ...data, mrp: e.target.value })} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Mfg Date</label>
                  <input type="date" className="input-recessed-box" value={data.mfgDate} onChange={(e) => setData({ ...data, mfgDate: e.target.value })} />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Shelf Life (Months)</label>
                  <input type="number" min={0} max={60} className="input-recessed-box" value={data.shelfLifeMonths} onChange={(e) => setData({ ...data, shelfLifeMonths: parseInt(e.target.value, 10) || 0 })} />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 8 }}>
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
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                      <div style={{ flex: 1, minWidth: 140 }}>
                        <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Mfg / Packed Date</label>
                        <input type="date" className="input-recessed-box" value={data.mfgDate} onChange={(e) => setData({ ...data, mfgDate: e.target.value })} />
                      </div>
                      <button
                        className="btn-tactile"
                        style={{ padding: '6px 12px', fontSize: 12 }}
                        onClick={() => setData({ ...data, mfgDate: new Date().toISOString().slice(0, 10) })}
                      >
                        Today
                      </button>
                    </div>
                    <div>
                      <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Best Before / Shelf Life — auto-computes Exp from Mfg</span>
                      <div className="segmented-group" style={{ marginTop: 6 }}>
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
                            className={`segmented-option ${shelfChip === label ? 'selected' : ''}`}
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
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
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
                <div className="content-field-heading">
                  <span id="language-label">
                    <Languages size={12} aria-hidden="true" /> Label Language
                  </span>
                  <span className="content-field-heading-note">PDF-ready</span>
                </div>
                <div className="segmented-group language-picker" role="radiogroup" aria-labelledby="language-label">
                  {ORDERED_LANGUAGES.map((l) => {
                    const selected = (data.language || 'en') === l.code;
                    // Single-line picker: only the selected language shows
                    // its full name; the rest show their first letter
                    // (first written syllable for Indic scripts).
                    const initial: Record<string, string> = {
                      en: 'E', hi: 'हि', mr: 'म', gu: 'ગુ', ta: 'த', bn: 'বাং', kn: 'ಕ',
                    };
                    return (
                    <button
                      key={l.code}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      aria-label={l.label}
                      title={l.label}
                      className="segmented-option"
                      style={{ fontFamily: l.fontVar }}
                      onClick={() => {
                        const lang = l.code as LabelLanguage;
                        const fromLang = (data.language || 'en') as LabelLanguage | 'en';
                        if (lang === fromLang) return;
                        // Translate the label's CURRENT words into the new
                        // language (English as the pivot) — the product
                        // stays the same, only the script changes. Brand,
                        // MRP, dates, FSSAI and codes are untouched.
                        // Text with no translation (e.g. user-typed custom
                        // text) is kept exactly as-is, never re-sampled.
                        const next = { ...data, language: lang };
                        const title = translateText(data.title || '', fromLang, lang);
                        const subtitle = translateText(data.subtitle || '', fromLang, lang);
                        const body = translateText(data.bodyText || '', fromLang, lang);
                        next.title = title.text;
                        next.subtitle = subtitle.text;
                        next.bodyText = body.text;
                        setLangUntranslated(title.untranslated || subtitle.untranslated || body.untranslated);
                        setData(next);
                      }}
                    >
                      {selected ? l.native : initial[l.code]}
                    </button>
                    );
                  })}
                </div>
                {(data.language || 'en') !== 'en' && (
                  <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 6 }}>
                    {languageDef(data.language).label} — on-screen uses {languageDef(data.language).googleFont} (OFL); the PDF embeds the same font so glyphs render, not boxes.
                    {langUntranslated && (
                      <> Some text has no translation yet, so it stays in its original language — edit it to translate it yourself.</>
                    )}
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
                          className={`chip-option${on ? ' is-selected' : ''}`}
                          style={{ flexShrink: 0 }}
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
              {/* Safety icons are opt-in only: generated samples start with
                  none. On short labels the picker stays collapsed because
                  selected icons cannot appear in preview or PDF. */}
              <div className="safety-icons-field">
                <div className="content-field-heading">
                  <span id="safety-icons-label">Vector Care &amp; Safety Icons</span>
                  <span className="content-field-heading-note">
                    Optional · {selectedSafetyIcons.length}/{MAX_SAFETY_ICONS}
                  </span>
                </div>
                <div className="safety-icons-summary">
                  <span>
                    {safetyIconsVisible
                      ? 'None are added unless you select them.'
                      : selectedSafetyIcons.length > 0
                        ? `${selectedSafetyIcons.length} selected, but hidden on labels under ${SAFETY_ICON_MIN_HEIGHT_MM} mm tall.`
                        : `Not shown on labels under ${SAFETY_ICON_MIN_HEIGHT_MM} mm tall.`}
                  </span>
                  <span className="safety-icons-actions">
                    {selectedSafetyIcons.length > 0 && (
                      <button
                        type="button"
                        className="safety-icons-text-button"
                        onClick={() => setData({ ...data, safetyIcons: [] })}
                      >
                        Clear
                      </button>
                    )}
                    {!safetyIconsVisible && (
                      <button
                        type="button"
                        className="safety-icons-text-button"
                        aria-expanded={safetyIconsOpen}
                        aria-controls="safety-icons-picker"
                        onClick={() => setSafetyIconsOpen((open) => !open)}
                      >
                        {safetyIconsOpen ? 'Hide' : selectedSafetyIcons.length > 0 ? 'Edit' : 'Add'}
                      </button>
                    )}
                  </span>
                </div>
                {safetyPickerOpen && (
                  <div id="safety-icons-picker" className="safety-icons-picker" role="group" aria-labelledby="safety-icons-label">
                    {SAFETY_ICONS.map((icon) => {
                      const on = selectedSafetyIcons.includes(icon.id);
                      const replacesDietaryMark =
                        (icon.id === 'veg' && selectedSafetyIcons.includes('non-veg')) ||
                        (icon.id === 'non-veg' && selectedSafetyIcons.includes('veg'));
                      const full = selectedSafetyIcons.length >= MAX_SAFETY_ICONS && !replacesDietaryMark;
                      return (
                        <button
                          key={icon.id}
                          type="button"
                          aria-pressed={on}
                          disabled={!on && full}
                          title={!on && full ? 'Maximum 4 safety icons — remove one to add another' : icon.label}
                          onClick={() => {
                            let next: string[];
                            if (on) {
                              next = selectedSafetyIcons.filter((k) => k !== icon.id);
                            } else {
                              // Veg and Non-Veg are mutually exclusive.
                              const withoutOpposite = selectedSafetyIcons.filter(
                                (k) =>
                                  !(icon.id === 'veg' && k === 'non-veg') &&
                                  !(icon.id === 'non-veg' && k === 'veg'),
                              );
                              next = [...withoutOpposite, icon.id].slice(0, MAX_SAFETY_ICONS);
                            }
                            setData({ ...data, safetyIcons: next });
                          }}
                          className={`safety-icon-option${on ? ' is-selected' : ''}`}
                        >
                          <SafetyIcon id={icon.id} size={16} />
                          {icon.label}
                        </button>
                      );
                    })}
                  </div>
                )}
                {safetyPickerOpen && selectedSafetyIcons.length >= MAX_SAFETY_ICONS && (
                  <div className="safety-icons-note">4 selected — remove one to add another.</div>
                )}
                {safetyPickerOpen && !safetyIconsVisible && (
                  <div className="safety-icons-note safety-icons-note--warning">
                    Selections stay hidden on this label. They will appear only if you switch to a layout at least {SAFETY_ICON_MIN_HEIGHT_MM} mm tall.
                  </div>
                )}
              </div>
              {/* Brand logo & artwork */}
              <div>
                <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Brand Logo &amp; Custom Artwork</span>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 6, alignItems: 'center' }}>
                  <button className="btn-tactile" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => logoInputRef.current?.click()}>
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
                    <button className="btn-tactile" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => setData({ ...data, logoDataUrl: '' })}>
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
                        className={`choice-card ${data.emblem === em.id ? 'selected' : ''}`}
                        style={{
                          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
                          padding: '10px 12px',
                        }}
                      >
                        <span style={{ color: 'var(--accent-orange-solid)' }}>
                          <Emblem id={em.id} size={30} strokeWidth={1.5} />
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
                {data.codeType.startsWith('qr-') && isSampleQrPayload(buildSmartQrPayload(data)) && (
                  <div style={{ marginTop: 8, background: '#FEF3C7', border: '1px solid #F59E0B', color: '#92400E', borderRadius: 8, padding: '8px 10px', fontSize: 12, lineHeight: 1.4 }}>
                    Sample QR — this still points to demo data, so a scan won&apos;t reach your shop. Enter your own link / WhatsApp number below.
                  </div>
                )}
                <div className="segmented-group" style={{ marginTop: 8 }}>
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
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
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
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr', gap: 8 }}>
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
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                        <div>
                          <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>UPI ID (VPA)</label>
                          <input className="input-recessed-box" placeholder="yourname@okhdfcbank" value={data.codeValue} onChange={(e) => setData({ ...data, codeValue: e.target.value })} />
                          {data.codeValue && !vpaOk && (
                            <div style={{ fontSize: 12, color: '#B91C1C', marginTop: 4 }}>
                              Enter a valid UPI ID with @ (works with GPay, PhonePe, Paytm &amp; BHIM)
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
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
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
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
                        style={{ padding: '5px 10px', fontSize: 12 }}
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
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 10 }}>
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
                    style={{ padding: '6px 12px', fontSize: 12, marginTop: 10 }}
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
                        className="chip-option palette-option"
                        style={{ '--chip-accent': p.color } as React.CSSProperties}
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
                  <div className="segmented-group segmented-group--cols-3" style={{ marginTop: 6 }}>
                    {([
                      ['editorial', 'Editorial (Serif)'],
                      ['modern', 'Modern (Inter)'],
                      ['mono', 'Mono'],
                      ['dawning', 'Dawning'],
                      ['great-vibes', 'Great Vibes'],
                      ['send-flowers', 'Send Flowers'],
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
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}>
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
                  <div className="segmented-group segmented-group--cols-3" style={{ marginTop: 6 }}>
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
                  <div className="segmented-group" style={{ marginTop: 6 }}>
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
              <div className="studio-panel-heading">
                <div>
                  <h2>Layout</h2>
                  <p>Choose a ready-made sheet layout, or build a custom layout for your exact paper, label size and grid.</p>
                </div>
                <div className="layout-choice-grid" role="group" aria-label="Layout type">
                  <button
                    type="button"
                    className={`layout-choice ${layoutMode === 'ready' ? 'selected' : ''}`}
                    aria-pressed={layoutMode === 'ready'}
                    onClick={() => setLayoutMode('ready')}
                  >
                    <strong>Ready-made Layout</strong>
                    <span>A4, Letter and thermal presets</span>
                  </button>
                  <button
                    type="button"
                    className={`layout-choice ${layoutMode === 'custom' ? 'selected' : ''}`}
                    aria-pressed={layoutMode === 'custom'}
                    onClick={() => setLayoutMode('custom')}
                  >
                    <strong>Custom Layout</strong>
                    <span>Your page, grid, gaps and margins</span>
                  </button>
                </div>
                <div className="studio-current-layout" aria-live="polite">
                  <span>Current layout</span>
                  <strong>{preset.name}</strong>
                  <span>{preset.cols} × {preset.rows} · {formatDim(preset.labelWidthMm, units)} × {formatDim(preset.labelHeightMm, units)} labels</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Display Units</span>
                  <div className="segmented-group" style={{ flex: 1 }}>
                    {(['mm', 'in'] as const).map((u) => (
                      <button
                        key={u}
                        type="button"
                        className={`segmented-option ${units === u ? 'selected' : ''}`}
                        aria-pressed={units === u}
                        onClick={() => setUnits(u)}
                      >
                        {u === 'mm' ? 'Millimetres' : 'Inches'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {layoutMode === 'ready' && (
                <section className="studio-panel-section" aria-label="Ready-made layout">
                  <div>
                    <h3>Ready-made Layout</h3>
                    <p>Pick the physical sheet or roll you are printing on.</p>
                  </div>
              <div>
                <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Paper / Roll Format</span>
                <div className="segmented-group" style={{ marginTop: 6 }}>
                  {(['Letter', 'A4', 'Thermal'] as const).map((f) => (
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
              </div>
              <div>
                <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }} id="preset-label">
                  Layout presets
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
                            {s.miniThermal
                              ? `${formatDim(s.labelWidthMm, units)}×${formatDim(s.labelHeightMm, units)} · ${miniThermalDotSize(s).width}×${miniThermalDotSize(s).height}px @203dpi · 1 label/page · ${s.code}`
                              : `${formatDim(s.labelWidthMm, units)}×${formatDim(s.labelHeightMm, units)} · ${s.cols * s.rows} per sheet · ${s.code}`}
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
                {preset.miniThermal && (
                  <div>
                    Mini thermal: {miniThermalDotSize(preset).width}×{miniThermalDotSize(preset).height}px
                    at 203 dpi (8 dots/mm), pure black/white. Tap “Mini Thermal PNG” in Print or the footer to share it
                    into your printer app.
                  </div>
                )}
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
                </section>
              )}

              {layoutMode === 'custom' && (
                <section id="custom-layout" className="studio-panel-section" aria-label="Custom layout">
                  <div>
                    <h3>Custom Layout</h3>
                    <p>Set the page size, columns, rows, label size, gaps and margins. Apply it and the sheet preview, PDF and print layout update together.</p>
                  </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>Page &amp; Grid</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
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
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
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
                <button type="button" className="btn-vermilion studio-panel-primary" onClick={applyCustomGrid}>
                  Apply Custom Layout
                </button>
              </div>
              <hr className="dotted-divider" />
              {/* Grid Dimensions editor (in current display units) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>Adjust Current Layout — {units === 'in' ? 'inches' : 'mm'}</div>
                <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
                  Fine-tune the active layout without rebuilding the page. Leave a field blank to keep its current value.
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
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
                        name: `Custom Layout ${cols}×${rows}`,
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
                        name: `Custom Layout ${preset.cols}×${preset.rows} (centred)`,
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
                  <div className="segmented-group" role="group" aria-label="Die-cut shape">
                    {(['sharp', 'rounded', 'circle'] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={(data.dieCutShape || 'rounded') === s}
                        onClick={() => setData({ ...data, dieCutShape: s, dieCutRadiusMm: s === 'rounded' ? data.dieCutRadiusMm ?? 3 : data.dieCutRadiusMm })}
                        className={`segmented-option ${(data.dieCutShape || 'rounded') === s ? 'selected' : ''}`}
                        style={{ textTransform: 'capitalize' }}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                  {(data.dieCutShape || 'rounded') === 'rounded' && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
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
                </section>
              )}
              <hr className="dotted-divider" />
              {/* Printer Calibration & Pages */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontWeight: 600, fontSize: 13 }}>Printer Calibration &amp; Pages</div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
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
                          style={{ padding: '5px 10px', fontSize: 12, background: activeProfile === p.name ? 'var(--bg-surface-recessed)' : undefined }}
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
                    <button className="btn-tactile" style={{ padding: '5px 10px', fontSize: 12 }} onClick={savePrinterProfile} disabled={!profileName.trim()}>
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

          {activeTab === 'print' && (
            <div className="studio-print-panel">
              <div className="studio-panel-heading">
                <div>
                  <h2>Print</h2>
                  <p>Set quantity, duplex, marks and calibration here. Use Print, Download and More in the footer for every action — no duplicate buttons.</p>
                </div>
                <div className="print-summary-grid" aria-label="Print summary">
                  <div><span>Layout</span><strong>{preset.name}</strong></div>
                  <div><span>Labels</span><strong>{labelCount}</strong></div>
                  <div><span>Pages</span><strong>{pagesCount}</strong></div>
                  <div><span>Label size</span><strong>{formatDim(preset.labelWidthMm, units)} × {formatDim(preset.labelHeightMm, units)}</strong></div>
                </div>
                <div className={`print-status ${marginsSafe ? 'is-safe' : 'is-warning'}`}>
                  {marginsSafe ? '✓ Margins safe — this layout fits the page.' : '! Grid exceeds the page — adjust the layout before printing.'}
                </div>
              </div>

              <section className="studio-panel-section" aria-label="Print now">
                <div>
                  <h3>Print Now</h3>
                  <p>Print opens your device dialog at true size. Choose 100% / Actual Size, never “Fit to page”.</p>
                </div>
                <p className="studio-panel-note">Use the orange <strong>Print</strong> button in the footer. Test Row 1 and the Print Guide are under footer <strong>More</strong>.</p>
                <label className="studio-check-row">
                  <input type="checkbox" checked={duplexEnabled} onChange={(e) => setDuplexEnabled(e.target.checked)} />
                  <span><strong>Double-sided (Duplex)</strong><small>Paired front + mirrored back pages for Flip on Long Edge.</small></span>
                </label>
              </section>

              <section className="studio-panel-section" aria-label="Quantity and copies">
                <div>
                  <h3>Quantity &amp; Copies</h3>
                  <p>{exactQty ? `Exact quantity is on: ${exactQty} label(s), with a partial final page and no duplicates.` : `Full-sheet mode: ${labelCount} label(s) across ${totalPages} sheet(s).`}</p>
                </div>
                <label className="studio-field-label" htmlFor="print-exact-qty">Exact label quantity</label>
                <div className="studio-inline-controls">
                  <input
                    id="print-exact-qty"
                    type="number"
                    min={1}
                    max={9999}
                    value={exactQtyInput}
                    placeholder={String(exactQty || totalSlots)}
                    onChange={(e) => setExactQtyInput(e.target.value)}
                    className="input-recessed-box"
                  />
                  <button type="button" className="btn-tactile" onClick={applyExactQuantity}>Set Quantity</button>
                  {exactQty && (
                    <button type="button" className="btn-tactile" onClick={() => { setExactQty(null); setExactQtyInput(''); }}>
                      Use Full Sheets
                    </button>
                  )}
                </div>
                <div className="studio-inline-controls">
                  <span className="studio-inline-summary">{totalPages} sheet{totalPages === 1 ? '' : 's'} · {pagesCount} PDF page{pagesCount === 1 ? '' : 's'}</span>
                  <button type="button" className="btn-tactile" onClick={addSheet}>
                    <Plus size={14} /> Add Sheet
                  </button>
                  <button type="button" className="btn-tactile" onClick={removeLastSheet} disabled={extraSheets === 0}>
                    Remove Added Sheet
                  </button>
                </div>
                {exactQty && <p className="studio-panel-note">Exact quantity wins over added sheets, so extra sheets will not add labels beyond {exactQty}.</p>}
              </section>

              <section className="studio-panel-section" aria-label="Export files">
                <div>
                  <h3>Export Files</h3>
                  <p>PDF is the print-ready sheet. Image formats export the single label artwork at 300 DPI; SVG and HTML are vector at true millimetre size.</p>
                </div>
                <p className="studio-panel-note">Open <strong>Download</strong> in the footer for PDF, PNG, JPEG, WebP, AVIF, GIF, SVG, TIFF, HTML, ZIP, Mini Thermal PNG, Kiss SVG and Kiss DXF.</p>
                <p className="studio-panel-note">No RAW download: RAW is camera sensor data and a generated label has none — TIFF is the lossless archival equivalent.</p>
              </section>

              <section className="studio-panel-section" aria-label="Mini thermal printer">
                <div>
                  <h3>Mini Thermal Printer</h3>
                  <p>
                    {preset.miniThermal
                      ? `${miniThermalDotSize(preset).width}×${miniThermalDotSize(preset).height}px at 203 dpi, pure black/white — ready to share into your printer app.`
                      : 'Choose a Mini Thermal size in Sheet → Layout → Ready-made Layout → Thermal, then export the exact dot-size PNG from the footer Download menu.'}
                  </p>
                </div>
                <p className="studio-panel-note">Export it from footer <strong>Download → Mini Thermal PNG</strong>.</p>
              </section>

              <section className="studio-panel-section" aria-label="Crop marks and kiss cut">
                <div>
                  <h3>Crop Marks &amp; Kiss Cut</h3>
                  <p>Control the marks printed in the PDF and export true-millimetre cut outlines for a plotter.</p>
                </div>
                <label className="studio-check-row">
                  <input
                    type="checkbox"
                    checked={Boolean(data.cropMarks ?? showCutGuides)}
                    onChange={(e) => setData({ ...data, cropMarks: e.target.checked })}
                  />
                  <span><strong>Crop marks</strong><small>Corner marks in the PDF{showKissCut ? '; registration circles added while Kiss Cut is on' : ''}.</small></span>
                </label>
                <label className="studio-check-row">
                  <input type="checkbox" checked={showCutGuides} onChange={(e) => setShowCutGuides(e.target.checked)} />
                  <span><strong>Cut guides</strong><small>Dashed slot guides on screen and in the PDF.</small></span>
                </label>
                <label className="studio-check-row">
                  <input type="checkbox" checked={showKissCut} onChange={(e) => setShowKissCut(e.target.checked)} />
                  <span><strong>Kiss Cut outlines</strong><small>Red plotter cut outlines over the sheet preview.</small></span>
                </label>
                <p className="studio-panel-note">Export outlines from footer <strong>Download → Kiss SVG / Kiss DXF</strong>.</p>
                <p className="studio-panel-note">Kiss-cut files cover page 1 at true mm scale. Cut only the red outlines / CUT layer; green registration marks are for alignment.</p>
              </section>

              <section className="studio-panel-section" aria-label="Printer calibration">
                <div>
                  <h3>Printer Calibration</h3>
                  <p>
                    {calibrationDone
                      ? `Current offset: X ${calibration.xMm} mm, Y ${calibration.yMm} mm${activeProfile ? ` (${activeProfile})` : ''}.`
                      : 'Offsets are 0, 0 mm. Use the test files if prints drift on your sheet.'}
                  </p>
                </div>
                <div className="studio-action-grid">
                  <label className="studio-number-field">
                    <span>Nudge X (mm)</span>
                    <input
                      type="number"
                      step={0.5}
                      value={calibration.xMm}
                      onChange={(e) => setCalibration({ ...calibration, xMm: parseFloat(e.target.value) || 0 })}
                      className="input-recessed-box"
                    />
                  </label>
                  <label className="studio-number-field">
                    <span>Nudge Y (mm)</span>
                    <input
                      type="number"
                      step={0.5}
                      value={calibration.yMm}
                      onChange={(e) => setCalibration({ ...calibration, yMm: parseFloat(e.target.value) || 0 })}
                      className="input-recessed-box"
                    />
                  </label>
                </div>
                <div className="studio-action-grid">
                  <button type="button" className="btn-tactile" onClick={() => setShowCalibrationModal(true)}>
                    <Sliders size={14} /> Guided Calibration
                  </button>
                  <button type="button" className="btn-tactile" onClick={exportCalibrationTestPdf}>
                    <Printer size={14} /> 20mm Ruler Test
                  </button>
                </div>
              </section>

              <p className="studio-panel-note">Alignment Test Grid is under footer <strong>More</strong>. The footer stays visible in every step.</p>
            </div>
          )}

          {batchActive && (
            <div style={{ background: 'var(--bg-surface-recessed)', borderRadius: 14, padding: 12, fontSize: 12, color: 'var(--ink-secondary)' }}>
              Batch active: {serializedBatch.length} row(s) — fills sequential slots across multi-page PDFs. CSV rows win over auto-number; skipped slots stay skipped on every page, removed slots print as empty.
              <button className="btn-tactile" style={{ padding: '6px 12px', fontSize: 12, marginLeft: 8 }} onClick={() => setBatchRows([])}>
                <X size={13} /> Clear batch
              </button>
            </div>
          )}
        </aside>

        <section
          ref={previewSectionRef}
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
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-secondary)', marginBottom: 14 }}>
            <span>
              {viewMode === 'sheet'
                ? side === 'back'
                  ? 'BACK SIDE — MIRRORED FOR FLIP ON LONG EDGE'
                  : 'CLICK A SLOT TO SKIP IT · DOUBLE-CLICK A LABEL TO EDIT IT · × REMOVES · + FILLS AN EMPTY SLOT'
                : `SINGLE LABEL INSPECTOR · ${preset.labelWidthMm} × ${preset.labelHeightMm} MM${side === 'back' ? ' · BACK SIDE' : ''}`}
            </span>
            {viewMode === 'single' && (
              <button className="btn-tactile" style={{ padding: '5px 10px', fontSize: 12, fontFamily: 'var(--font-sans)', flexShrink: 0 }} onClick={() => setViewMode('sheet')} title="Back to the full sheet of labels">
                <Grid size={13} /> Show full sheet
              </button>
            )}
            {viewMode === 'sheet' && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0, fontFamily: 'var(--font-sans)' }}>
                <button className="btn-tactile" style={{ padding: '4px 8px', fontSize: 12 }} onClick={() => setCurrentPage((p) => Math.max(0, page - 1))} disabled={page === 0} aria-label="Previous sheet">‹</button>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, whiteSpace: 'nowrap' }}>Page {page + 1} of {totalPages}</span>
                <button className="btn-tactile" style={{ padding: '4px 8px', fontSize: 12 }} onClick={() => setCurrentPage((p) => Math.min(totalPages - 1, page + 1))} disabled={page === totalPages - 1} aria-label="Next sheet">›</button>
                <button className="btn-tactile" style={{ padding: '4px 8px', fontSize: 12 }} onClick={addSheet} title="Add another sheet of labels">+ Add sheet</button>
                {extraSheets > 0 && (
                  <button className="btn-tactile" style={{ padding: '4px 8px', fontSize: 12 }} onClick={removeLastSheet} title="Remove the last sheet">Remove sheet</button>
                )}
              </span>
            )}
          </div>
          {viewMode === 'single' ? (
            <>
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
                  Math.min(singleFitW / preset.labelWidthMm, 486.4 / preset.labelHeightMm),
                height:
                  preset.labelHeightMm *
                  Math.min(singleFitW / preset.labelWidthMm, 486.4 / preset.labelHeightMm),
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
                    Math.min(singleFitW / preset.labelWidthMm, 486.4 / preset.labelHeightMm) / 4.6
                  })`,
                  transformOrigin: 'top left',
                }}
              >
                {<LabelPreview data={data} preset={preset} variant="studio" isBack={side === 'back'} codeImg={liveCodeImg || undefined} contentRef={singleInnerRef} contentFit={singleFit} inlineEdit={inlineEdit} />}
              </div>
            </div>
                        <div className="inline-edit-hint">Click any text on the label to edit it · Enter saves · Esc cancels</div>
            </>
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
                const isSkipped = skippedSlots.has(slotKey(page, idx));
                const item = itemForSlot(page, idx);
                const isEmpty = !item;
                return (
                  <div
                    key={idx}
                    onClick={() => {
                      if (isEmpty) handleAddSlot(idx);
                      else toggleSlotSkip(idx);
                    }}
                    onDoubleClick={() => {
                      // Double-click opens the label in Single view,
                      // ready for click-to-edit. The two clicks toggle
                      // skip off/on again, so the slot state is unchanged.
                      if (item) setViewMode('single');
                    }}
                    title={isEmpty ? 'Click to add a design to this empty slot' : isSkipped ? 'Click to restore slot · double-click to edit' : 'Click to skip used slot · double-click to edit · hover the × to remove the design'}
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
                        {<LabelPreview data={item} preset={preset} variant="studio" isBack={side === 'back'} compact={preset.labelHeightMm < 40} codeImg={codeImgFor(item)} />}
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="slot-add"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAddSlot(idx);
                        }}
                        title="Add a design to this empty slot"
                        aria-label={`Add a design to slot ${idx + 1} on page ${page + 1}`}
                      >
                        <Plus size={18} />
                      </button>
                    )}
                    {item && (
                      <button
                        type="button"
                        className="slot-remove"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRemoveSlot(idx);
                        }}
                        title="Remove the design from this slot"
                        aria-label={`Remove design from slot ${idx + 1} on page ${page + 1}`}
                      >
                        <X size={13} />
                      </button>
                    )}
                    {/* Kiss-cut overlay: the plotter cut outline, drawn
                        over the rendered label with the SAME box the
                        label wrapper uses (same width/height/scale), so
                        it hugs the label exactly on screen. Stroke-only,
                        no fill, pointer-events none — it never blocks
                        clicking a slot to skip it. */}
                    {showKissCut && item && !isSkipped && (
                      <div
                        aria-hidden="true"
                        style={{
                          position: 'absolute',
                          inset: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          pointerEvents: 'none',
                          zIndex: 3,
                        }}
                      >
                        <div
                          style={{
                            width: preset.labelWidthMm * 4.6,
                            height: preset.labelHeightMm * 4.6,
                            transform: `scale(${sheetScale})`,
                            transformOrigin: 'center center',
                            flexShrink: 0,
                          }}
                        >
                          <svg
                            width="100%"
                            height="100%"
                            viewBox={`0 0 ${preset.labelWidthMm} ${preset.labelHeightMm}`}
                            preserveAspectRatio="none"
                          >
                            <path
                              d={labelOutlinePath(0, 0, preset.labelWidthMm, preset.labelHeightMm, effectiveCornerRadiusMm(item, preset))}
                              fill="none"
                              stroke="#C22E00"
                              strokeWidth={1.5}
                              vectorEffect="non-scaling-stroke"
                            />
                          </svg>
                        </div>
                      </div>
                    )}
                    {isSkipped && (
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          pointerEvents: 'none',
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
            <span style={{ fontWeight: 600, fontSize: 15, letterSpacing: '-0.01em' }}>Print-Ready Checklist</span>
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
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
            {[
              { ok: true, text: 'PDF exports at 100% scale — print “Actual Size”, never “Fit to page”.' },
              { ok: calibrationDone, text: calibrationDone ? `Calibration set: X ${calibration.xMm} mm, Y ${calibration.yMm} mm.` : 'Calibration not set — offsets are 0, 0 mm. Run the 20 mm ruler test if prints drift.' },
              { ok: showCutGuides, text: showCutGuides ? 'Cut guides on — dashed lines show where to cut.' : 'Cut guides off — turn them on to see cut lines.' },
              { ok: showKissCut, text: showKissCut ? 'Kiss Cut on — red outlines show the plotter cut path; export SVG/DXF from the footer.' : 'Kiss Cut off — turn it on in the toolbar to preview the plotter cut path.' },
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

      {/* Simplified fixed footer: one action row (Print + Download +
         More) and one collapsible Quick-Edit row. Every export format
         is listed in Download; secondary actions live in More. The
         same actions were deleted from the header, toolbar and Print
         panel so each button exists once. bottom: 26px clears the
         fixed bottom ruler; left: 24px clears the left ruler. */}
      <footer id="export-bar" className={`studio-footer${footerCollapsed ? ' studio-footer--collapsed' : ''}`} ref={footerRef}>
        <div className="studio-footer-inner">
          <div className="studio-footer-row studio-footer-row--export">
            <span className="export-summary">
              {preset.name} · {formatDim(preset.labelWidthMm, units)}×{formatDim(preset.labelHeightMm, units)} · {pagesCount} page{pagesCount === 1 ? '' : 's'}
            </span>
            <button type="button" className="btn-vermilion" onClick={handlePrint} title="Print this sheet now — one tap">
              <Printer size={15} /> Print
            </button>
            <FooterActionMenu
              label={isExporting ? 'Rendering…' : 'Download'}
              icon={<Download size={15} />}
              note="No RAW: RAW is camera sensor data. TIFF is the lossless archival equivalent."
              groups={[
                {
                  label: 'Sheet / bulk',
                  items: [
                    {
                      label: `Export 100% PDF (${labelCount})`,
                      description: 'Print-ready sheet at true size',
                      icon: <FileText size={16} />,
                      disabled: isExporting,
                      onClick: () => void handleExportPdf(),
                    },
                    {
                      label: 'ZIP',
                      description: 'All labels as 300 DPI PNGs',
                      icon: <Download size={16} />,
                      disabled: isExporting,
                      onClick: () => void handleExportZip(),
                    },
                  ],
                },
                {
                  label: 'Single label · 300 DPI',
                  items: [
                    { label: 'PNG', description: 'Transparent background', icon: <ImageIcon size={16} />, disabled: isExporting, onClick: () => void handleExportPng() },
                    { label: 'JPEG', description: 'White background', icon: <ImageIcon size={16} />, disabled: isExporting, onClick: () => void handleExportFormat('jpeg') },
                    { label: 'WebP', description: 'Compact web image', icon: <ImageIcon size={16} />, disabled: isExporting, onClick: () => void handleExportFormat('webp') },
                    { label: 'AVIF', description: 'Where this browser can encode it', icon: <ImageIcon size={16} />, disabled: isExporting, onClick: () => void handleExportFormat('avif') },
                    { label: 'GIF', description: '256 colours', icon: <ImageIcon size={16} />, disabled: isExporting, onClick: () => void handleExportFormat('gif') },
                    { label: 'SVG', description: 'Vector, true millimetre size', icon: <FileText size={16} />, disabled: isExporting, onClick: () => void handleExportSvg() },
                    { label: 'TIFF', description: 'Lossless archival file', icon: <ImageIcon size={16} />, disabled: isExporting, onClick: () => void handleExportFormat('tiff') },
                    { label: 'HTML', description: 'Standalone, opens offline', icon: <FileText size={16} />, disabled: isExporting, onClick: () => void handleExportFormat('html') },
                  ],
                },
                {
                  label: 'Printer / cutter',
                  items: [
                    {
                      label: `Mini Thermal PNG${preset.miniThermal ? ` ${miniThermalDotSize(preset).width}×${miniThermalDotSize(preset).height}` : ''}`,
                      description: preset.miniThermal ? 'Exact 203-dpi dots, pure black/white' : 'Choose a Mini Thermal size first',
                      icon: <Printer size={16} />,
                      disabled: isExporting,
                      onClick: () => void handleExportMiniThermalPng(),
                    },
                    { label: 'Kiss SVG', description: 'Plotter outlines, true mm scale', icon: <Scissors size={16} />, disabled: isExporting, onClick: handleExportKissSvg },
                    { label: 'Kiss DXF', description: 'Plotter outlines, true mm scale', icon: <Scissors size={16} />, disabled: isExporting, onClick: handleExportKissDxf },
                  ],
                },
              ]}
            />
            <FooterActionMenu
              label="More"
              icon={<MoreHorizontal size={15} />}
              groups={[
                {
                  label: 'Actions',
                  items: [
                    { label: 'Test Row 1', description: 'Export only the first row', icon: <Printer size={16} />, disabled: isExporting, onClick: () => void handleTestRowPdf() },
                    { label: 'Test Grid', description: 'Alignment test PDF + calibration', icon: <Grid size={16} />, onClick: handleTestGridPdf },
                    { label: 'Open on PC', description: 'Open this sheet on PC or phone', icon: <Share2 size={16} />, onClick: () => setShowShareModal(true) },
                    { label: 'Print Guide', description: '100% scale and printer help', icon: <BookOpen size={16} />, onClick: () => setShowPrintGuide(true) },
                  ],
                },
              ]}
            />
            <button
              type="button"
              className="studio-footer-toggle"
              onClick={() => setFooterCollapsed((v) => !v)}
              aria-expanded={!footerCollapsed}
              aria-label={footerCollapsed ? 'Show Quick-Edit' : 'Hide Quick-Edit'}
              title={footerCollapsed ? 'Show Quick-Edit' : 'Hide Quick-Edit'}
            >
              {footerCollapsed ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
              <span>{footerCollapsed ? 'Show' : 'Hide'}</span>
            </button>
          </div>
          <div className="studio-footer-collapse">
            <div className="studio-footer-collapse-inner">
          <div className="studio-footer-row studio-footer-row--quickedit">
        <span style={{ fontWeight: 600, fontSize: 13 }}>Quick-Edit ({labelCount} labels)</span>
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
          style={{ padding: '5px 10px', fontSize: 12 }}
          onClick={() => {
            const chips = randomSampleChips(1);
            if (chips[0]) setData({ ...data, brandName: chips[0].brand, title: chips[0].title, mrp: chips[0].mrp });
          }}
        >
          <Shuffle size={13} /> Try sample
        </button>
        <button className="btn-tactile" style={{ padding: '5px 10px', fontSize: 12 }} onClick={() => setViewMode('single')}>
          Zoom Single Label →
        </button>
        <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'nowrap', marginLeft: 'auto' }}>
          <span style={{ fontSize: 11, fontWeight: 700, background: '#15803D', color: '#FFFFFF', borderRadius: 999, padding: '3px 9px' }}>✓ 100% Scale ({presetFormatLabel(preset)})</span>
          <span style={{ fontSize: 11, fontWeight: 700, background: marginsSafe ? '#15803D' : '#B45309', color: '#FFFFFF', borderRadius: 999, padding: '3px 9px' }}>{marginsSafe ? '✓ Margins Safe' : '! Grid exceeds page'}</span>
          <span style={{ fontSize: 11, fontWeight: 700, background: data.codeType.startsWith('qr-') && buildSmartQrPayload(data) ? (isSampleQrPayload(buildSmartQrPayload(data)) ? '#B45309' : '#15803D') : '#B45309', color: '#FFFFFF', borderRadius: 999, padding: '3px 9px' }}>
            {data.codeType.startsWith('qr-') && buildSmartQrPayload(data) ? (isSampleQrPayload(buildSmartQrPayload(data)) ? '! Sample QR — replace link' : '✓ Scannable QR') : '! QR empty'}
          </span>
        </span>
          </div>
            </div>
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
          labelCount={labelCount}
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
              <div className="modal-title">How printing works</div>
              <button className="btn-tactile" style={{ padding: '6px 10px' }} onClick={() => setShowPrintGuide(false)} aria-label="Close">
                <X size={15} />
              </button>
            </div>
            <div style={{ fontSize: 14, lineHeight: 1.7, color: 'var(--ink-secondary)', marginTop: 12 }}>
              <p><strong>1. Print at 100% / Actual Size.</strong> Never &ldquo;Fit to page&rdquo; — the sheet is already at true size.</p>
              <p><strong>2. Paper size, margins &amp; headers are set for you.</strong> Uplyt tells the browser the exact sheet size — A4, Letter, or 4&times;6&Prime; thermal — with zero margins, and waits for fonts to load before opening the dialog. No date, title or URL prints on your sheet, and there is nothing to set under More settings. Just check the dialog&rsquo;s paper size matches your sheet (a 4&times;6&Prime; label on A4 paper prints true-size but small in the middle of the page).</p>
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
