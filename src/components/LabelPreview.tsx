import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  LabelData,
  SheetPreset,
  careSymbolsText,
  computeBestBefore,
  effectiveCodeValue,
  effectiveCornerRadiusMm,
  formatDisplayDate,
} from '../engine/sheetPresets';
import { buildSmartQrPayload, generateBarcodeDataUrl, generateQrDataUrl } from '../engine/barcodeVector';
import { languageDef, paletteColor, SAFETY_ICON_MIN_HEIGHT_MM } from '../engine/labelExtras';
import { SafetyIconRow } from './SafetyIcons';
import { Emblem } from './Emblems';

/**
 * The ONE shared label renderer — pure CSS/divs plus real generated code images.
 * Used by landing cards, the hero preview, and the Studio (sheet +
 * single view, variant='studio'). Field order everywhere:
 * brand + FSSAI mark → title → subtitle / Net / MRP → body → footer + code.
 * The Studio's old separate renderLabelCard was deleted in the 2026-12-12
 * merge (fix pass 3): same layout, colours, icons, barcode/QR placement
 * and text for a given template + data, everywhere. Deliberate surface
 * differences only: frame (92% contain in cards/hero, 100% fill in the
 * Studio), body/title clamps (hero 4 / card 2 / Studio single 6 /
 * compact 2), and the code source (a CSS stand-in barcode in cards/hero,
 * the real generated QR <img> everywhere — the Studio passes one in and
 * cards/hero generate it here, so a QR that looks scannable IS scannable;
 * plain code text only when no image exists yet, never a fake QR).
 *
 * SIZING (learned from live screenshots — do not reintroduce JS measuring):
 * - The label is sized with PURE CSS, no ResizeObserver: the label is in
 *   the DOM on first paint. (The old RO-gated render left empty frames
 *   whenever the observer callback had not fired yet — reproduced at
 *   1440/1600px, and the live browser saw the same empty hero.)
 * - Template CARDS use CONTAIN at 92% — the WHOLE label visible,
 *   centred in its frame, never cropped, equal padding all round
 *   (width = min(92% of zone width, 0.92 × frameH × aspect)): the 8%
 *   padding rule, the same rule the Studio uses. Tall labels show whole,
 *   wide labels show whole, round labels show the whole circle with
 *   padding. COVER was removed 2026-12-11: it centre-cropped tall
 *   labels to their middle band and sliced wide labels at the edges.
 *   Studio sheet / single view, PDF and print also use contain and
 *   must NEVER crop. (Fill was 80% until 2026-12-12: the labels read
 *   as small in their big dotted frames — 92% keeps the whole label
 *   visible with a 4% margin each side.)
 * - HERO labels use the same CONTAIN at 92% (width = min(92% of zone
 *   width, 0.92 × frameH × aspect)): the 8% padding rule — the label
 *   occupies at most 92% of the frame, centred, equal padding all
 *   round. Round labels keep contain — a circle must stay whole.
 * - cqw DEFENSIVE FALLBACKS: every cqw-based padding and font-size in
 *   the label is declared TWICE — a px value first, then the cqw value
 *   (React renders both declarations; the later valid one wins). If
 *   container-query units misbehave in a browser, the px fallback
 *   stands instead of collapsing padding/type to zero. The label's
 *   horizontal padding additionally uses max(16px, …) so its effective
 *   left inset never computes below 16px.
 * - PADDING MUST CLEAR THE SAFE-MARGIN BOUNDARY: the dashed boundary
 *   sits at 4% inset, and text starting at 4.5cqw padding sat only
 *   0.5% inside it — the dashed line struck through the first glyph
 *   of every line (the "I" of Ingredients and the "M" of Mfg read as
 *   cut off, live and in print). Padding is now 10cqw horizontal /
 *   10cqh vertical (16px floors), so text starts ~6% of the width and
 *   ~6% of the height inside the dashed line on every side — the green
 *   dashed border no longer hugs the content. The Studio uses the same
 *   shared renderer, so the same 10% applies at true scale (4.6px/mm).
 *   Never let padding drop below the 4% boundary inset.
 * - CORNER RADIUS: never use % — a % radius is elliptical on a
 *   non-square label (7% of a 468×200 label = 33px across, 14px down).
 *   Radius is set in cqw (1cqw = 1% of the label width, the same px
 *   value on both axes), so corners stay truly circular at any aspect.
 * - HERO and CARD labels use CONTAIN at 92% (width = min(92% of zone
 *   width, 0.92 × frameH × aspect)): the 8% padding rule — the label
 *   occupies at most 92% of the frame, centred, equal padding all
 *   round. Round labels keep contain — a circle must stay whole.
 * - Fonts use clamp() over container-query units, so text stays legible
 *   even on narrow labels — never 5–6px type.
 * - The code block (QR / barcode) is sized against label HEIGHT (cqh),
 *   never width alone: a 24cqw QR on a 99×42mm label ate 56% of the
 *   label height and the flex column then shrank the title to zero.
 *   That was the first hero empty-middle bug. The QR cap is ALSO bound
 *   by the middle row it sits in: at 46cqh the QR was 49px in a 40px
 *   card row and the row's overflow:hidden sliced its top and bottom
 *   rows of modules (measured 2026-12-12: 4.8px clipped each side).
 *   Wide-layout QR is now min(26cqw, 38cqh) in the hero and
 *   min(24cqw, 30cqh) in cards — inside the row, never sliced.
 * - Wide labels (aspect >= 1.4) use a side-by-side layout in the HERO,
 *   in CARDS and in the STUDIO: text left, code right, footer full-width
 *   at the bottom — the middle fills. (Before the merge the Studio
 *   stacked wide labels instead; the merge unified on side-by-side so
 *   card and Studio match.)
 * - Tall labels stack: title/meta/body, then a height-capped code row.
 * - ROUND labels (60mm lid): content lives in an absolutely positioned
 *   inset box (19% each side — inside the inscribed square), with
 *   smaller type, so no text can cross the curved edge even with a
 *   wider fallback font. Rectangular labels keep the normal 4cqw padding.
 * - Hero body clamp is 4 lines (the 2-line clamp cut the candle's 2nd bullet
 *   mid-sentence, hidden behind the QR); card body clamp stays 2.
 */

/** LabelData fields that can be edited in place on the label (Studio
 * single view). Only fields backed by real data are listed — computed
 * text (Best Before / Exp stamp, "MRP Rs." prefix, barcode digits)
 * is never directly editable. */
export type InlineEditField =
  | 'brandName' | 'title' | 'subtitle' | 'netWeight' | 'mrp'
  | 'bodyText' | 'backText' | 'fssaiNumber' | 'mfgDate'
  | 'footerNote' | 'serialNumber' | 'stripLabel'
  | 'statValue' | 'statLabel' | 'qrCaption';

/** Transaction callbacks for click-to-edit. The Studio snapshots the
 * data on start, applies changes live, pushes ONE undo entry on
 * commit, and restores the snapshot on cancel (Esc). */
export interface InlineEditHandlers {
  onStart: () => void;
  onChange: (field: InlineEditField, value: string) => void;
  onCommit: () => void;
  onCancel: () => void;
}

interface LabelPreviewProps {
  data: LabelData;
  preset: SheetPreset;
  /** 'card' = 200px frame for template grids. 'hero' = taller, roomier frame.
   * 'studio' = the Studio renderer: no frame, the label fills its parent
   * (the Studio sizes the parent at true scale, 4.6px/mm) — this is the
   * ONE shared renderer for cards, hero and Studio (sheet + single). */
  variant?: 'card' | 'hero' | 'studio';
  /** Frame height in px. Defaults: card 200, hero 264. Ignored in studio. */
  frameHeight?: number;
  /** Studio only: real generated barcode/QR data URL — rendered as an <img>
   * instead of the CSS stand-in codes. When absent in studio mode the code
   * value renders as plain text (never a fake barcode — a printed fake
   * would look scannable and isn't). */
  codeImg?: string;
  /** Duplex back side: body = backText, BACK chip, no FSSAI/strip/code. */
  isBack?: boolean;
  /** Studio sheet-slot density (compact slots, smaller code/icons). */
  compact?: boolean;
  /** Studio single-view content-fit measurement (ref + scale factor). */
  contentRef?: React.Ref<HTMLDivElement>;
  contentFit?: number;
  /** Studio single view only: click any text on the label to edit it
   * in place. Absent everywhere else (cards, hero, sheet slots), so
   * those surfaces render exactly as before. */
  inlineEdit?: InlineEditHandlers;
}

const clampLines = (n: number): React.CSSProperties => ({
  display: '-webkit-box',
  WebkitLineClamp: n,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
  overflowWrap: 'anywhere',
});

// Flatten a fragment tree into its leaf blocks, dropping the null /
// false slots the conditionals leave behind. React.Children.toArray
// does NOT do this — it treats a fragment as a single child — so the
// midcol spacers below must use this helper instead.
const flattenBlocks = (node: React.ReactNode): React.ReactNode[] => {
  const out: React.ReactNode[] = [];
  React.Children.forEach(node, (child) => {
    if (React.isValidElement(child) && child.type === React.Fragment) {
      out.push(...flattenBlocks((child.props as { children?: React.ReactNode }).children));
    } else if (child !== null && child !== undefined && typeof child !== 'boolean') {
      out.push(child);
    }
  });
  return out;
};

/**
 * px FALLBACKS for every cqw/cqh-based padding and font-size in the label.
 * Rendered as a <style> tag by the hero instance only (it always exists
 * on the landing page); the rules apply document-wide, so card labels
 * use them too. Why a stylesheet: React cannot emit two declarations of
 * one property from an inline style object — an array value is
 * comma-joined into one INVALID declaration (verified in React 18.3.1:
 * padding:['16px 18px','4cqw 4.5cqw'] renders as
 * `padding:16px 18px,4cqw 4.5cqw`, which the browser drops, leaving
 * padding 0). So the cqw values stay inline and the px values live here.
 * Cascade order does the fallback: a VALID inline cqw declaration
 * always beats these rules, and an INVALID inline declaration is dropped
 * by the CSS parser, so the px rule underneath applies. Same semantics
 * as "px first, cqw second" — split across the two places the cascade
 * allows. The label's inline padding additionally uses max(16px, …), so
 * its effective horizontal padding never computes below 16px.
 * Short labels: the body is line-clamped to 2 lines when the label is
 * <=165px tall and hidden when <=130px tall (container queries on the
 * label itself, which is container-type:size) — a 4-line body cannot fit
 * a 105px-tall phone hero label, and the overflow read as clipped text.
 * Cards never render the safety-icon / care-symbols rows: on a 107px
 * card the icon row (24px) overflowed the 40px middle row and was
 * sliced mid-icon, leaving green fragments colliding with the Mfg
 * footer line. Those rows live in the hero and the Studio only.
 */
const LP_FALLBACK_CSS = `
.lp-label{padding:16px 24px}
.lp-band{padding:16px 24px 10px}
.lp-strip{padding:5px 8px;font-size:11px}
.lp-brand{font-size:11px}
.lp-title{font-size:15px}
.lp-meta{font-size:10px}
.lp-stat{font-size:26px}
.lp-care{font-size:10px}
.lp-body{font-size:10px}
.lp-footer{font-size:9px}
.lp-qrcap{font-size:8px}
.lp-code{font-size:9px}
.lp-barcodenum{font-size:8px}
.lp-logo{height:20px}
.lp-mark{font-size:18px}
.lp-fssai{width:16px;height:16px}
.lp-stamp{padding:2px 6px;margin-top:3px}
.lp-hairline{padding-top:4px}
@container (max-height:165px){.lp-body{-webkit-line-clamp:2 !important}}
@container (max-height:130px){.lp-body{display:none !important}}
`;

function FssaiMark({ data, size, light }: { data: LabelData; size: string; light?: boolean }) {
  // Undefined means "no mark" — only render when a mark is explicitly set.
  if (!data.dietaryMark || data.dietaryMark === 'none') return null;
  // On the accent colour band the mark renders white (regulatory geometry,
  // same circle / triangle — only the ink changes).
  const color = light
    ? '#FFFFFF'
    : data.monochromeThermal
      ? '#000000'
      : data.dietaryMark === 'veg'
        ? '#15803D'
        : '#9A3412';
  return (
    <span
      className="lp-fssai"
      aria-label={data.dietaryMark === 'veg' ? 'Vegetarian mark' : 'Non-vegetarian mark'}
      style={{
        width: size,
        height: size,
        aspectRatio: '1 / 1',
        border: `1.5px solid ${color}`,
        display: 'inline-grid',
        placeItems: 'center',
        flexShrink: 0,
        boxSizing: 'border-box',
      }}
    >
      {data.dietaryMark === 'veg' ? (
        <span style={{ width: '55%', height: '55%', aspectRatio: '1 / 1', borderRadius: '50%', background: color }} />
      ) : (
        <span
          style={{
            width: '62%',
            height: '62%',
            background: color,
            clipPath: 'polygon(50% 0, 100% 100%, 0 100%)',
          }}
        />
      )}
    </span>
  );
}

/** Cache of generated QR/barcode data URLs — the landing page renders
 * ~100 coded labels; identical codes generate once per page load.
 * (The old fake CSS QR grid and CSS barcode lived here; both are gone —
 * a code that only LOOKS real but never scans is worse than none.) */
const qrImageCache = new Map<string, string>();
const barcodeImageCache = new Map<string, string>();

export const LabelPreview: React.FC<LabelPreviewProps> = ({ data, preset, variant = 'card', frameHeight, codeImg, isBack = false, compact = false, contentRef, contentFit, inlineEdit }) => {
  const isStudio = variant === 'studio';
  const w = preset.labelWidthMm;
  const h = preset.labelHeightMm;
  const aspect = w / h;
  const frameH = frameHeight ?? (variant === 'hero' ? 264 : 200);
  // Duplex back: the body is the back text (falling back to the front
  // body when no back text is set).
  const bodyText = isBack ? (data.backText || '').trim() || data.bodyText : data.bodyText;
  // Effective ink / accent: Ink-Saver (or the old monochrome flag) forces
  // pure black ink; a palette override wins over the category accent.
  const inkSaver = data.inkSaver || data.monochromeThermal;
  const ink = inkSaver ? '#000000' : data.textColor || '#111215';
  const accent =
    inkSaver
      ? '#000000'
      : paletteColor(data.palette, data.paletteColor) || data.accentColor || '#FF4D00';
  // Language font (Indic scripts): the label's title/body use the Noto
  // font for the label language; English keeps Inter / the typography pick.
  const langDef = languageDef(data.language);
  const langFont = langDef.fontVar;
  const isIndic = (data.language || 'en') !== 'en';
  const layout = data.layoutStyle || 'standard';
  // Compact retail/SKU labels (65-up, ST-40, 2×1 thermal) get a strict
  // four-row hierarchy — brand/code, title, one meta line, full-width
  // barcode, then only a quiet legal/tax footer. The generic stack put
  // brand, title, meta, body, footer and a fixed-pixel barcode at
  // near-equal weight; on a 21.2mm label the fit loop then hid the
  // meta/body and left the least important rows dominant.
  const retailCompact = layout === 'barcode-bottom' && h <= 32;
  const retailTopCode = retailCompact
    ? (data.serialNumber || (data.codeType.startsWith('qr-') ? '' : effectiveCodeValue(data))).trim()
    : '';
  // Tall-label fill: type is cqw-based — width only — so a tall label
  // (99x139 PPE) renders the same small type as a short one (99x42
  // honey) and 50-70% of the label sits empty. Both gap models were
  // rejected by the user: uncapped space-evenly scattered the blocks,
  // and capped gaps pooled one giant void above the footer. The only
  // fix that fills a tall label is bigger content: fillScale grows
  // type + code + gap cap (measured, never guessed) until the content
  // fills the label. It only grows when the fit loop hasn't shrunk or
  // hidden anything and there is no overflow right now; on overflow it
  // backs off fast and records a ceiling it will not grow past again
  // for this content (reset on content change / big resize), so it can
  // never hunt around a title-wrap threshold.
  const FILL_MAX = 2.5;
  const [fillScale, setFillScale] = useState(1);
  // Click-to-edit (Studio single view): which element is being edited
  // in place, and its draft text. Changes stream to the Studio live;
  // Enter / click-away commits (one undo entry), Esc cancels.
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const editCancelledRef = useRef(false);
  const fillScaleRef = useRef(1);
  const fillCeilRef = useRef(FILL_MAX);
  const fillAvailRef = useRef(0);
  // Text scale 80–130%: scale every clamp() numeric value so type grows
  // or shrinks uniformly (the PDF fit loop applies the same factor).
  const textScale = Math.min(1.3, Math.max(0.8, data.textScale || 1));
  const sc = (clamp: string): string =>
    textScale === 1 ? clamp : clamp.replace(/[\d.]+/g, (n) => String(Math.round(parseFloat(n) * textScale * 100) / 100));
  // Fill multiplier for tall labels (see the state above): wraps a size
  // string in calc(* fillScale). fillScale === 1 is a no-op string, so
  // short labels render byte-identically to before.
  const effectiveFillScale = retailCompact ? 1 : fillScale;
  const fill = (size: string): string =>
    effectiveFillScale === 1 ? size : `calc(${size} * ${effectiveFillScale})`;
  // Numeric fill for plain px sizes (code images, emblems).
  const fillN = (n: number): number =>
    effectiveFillScale === 1 ? n : Math.round(n * effectiveFillScale * 10) / 10;
  // px FALLBACKS for the cqw declarations below live in LP_FALLBACK_CSS
  // (rendered as a <style> tag by the hero instance, document-wide):
  // React CANNOT emit two declarations of one property from an inline
  // style object — an array value is comma-joined into one INVALID
  // declaration (verified: padding:['16px 18px','4cqw 4.5cqw'] renders
  // as `padding:16px 18px,4cqw 4.5cqw`, which the browser drops, leaving
  // padding 0). So the cqw values stay inline, and the px values live
  // in the stylesheet. Cascade order does the fallback: a VALID inline
  // cqw declaration always beats the stylesheet, and an INVALID inline
  // declaration (cqw unsupported) is dropped by the parser, so the
  // stylesheet px rule applies. Same semantics as "px first, cqw
  // second" — just split across the two places the cascade allows.
  const mfgFormatted = formatDisplayDate(data.mfgDate);
  const bestBefore = computeBestBefore(data.mfgDate, data.shelfLifeMonths);

  // Meta line: drop the Net part when the subtitle already states the
  // same weight (e.g. subtitle "Lemon Pickle · 250g" + Net "250g" printed
  // "250g" twice and made the line needlessly long on round labels).
  // "MRP Rs. 220" and "Net: 250g" use non-breaking spaces so the value
  // never wraps alone onto its own line ("MRP Rs." / "220" read as a
  // broken price); wraps happen at the ' · ' separators instead.
  const genericNet = /^(1\s*(n|pc|pcs|piece|pair)|one)$/i.test((data.netWeight || '').trim());
  const netPart =
    data.netWeight &&
    !(retailCompact && genericNet) &&
    !(data.subtitle || '').includes(data.netWeight)
      ? `Net:\u00A0${data.netWeight}`
      : '';
  // Compact retail leads with the price: it is the one meta fact that
  // must never be the part lost to ellipsis. Subtitle/size follows.
  const metaLine = retailCompact
    ? [data.mrp ? `MRP Rs.\u00A0${data.mrp}` : '', data.subtitle, netPart].filter(Boolean).join(' · ')
    : [data.subtitle, netPart, data.mrp ? `MRP Rs.\u00A0${data.mrp}` : ''].filter(Boolean).join(' · ');
  const retailLegalFooter = Boolean(data.fssaiNumber || (data.dietaryMark && data.dietaryMark !== 'none'));
  const footerParts = [
    mfgFormatted ? `Mfg: ${mfgFormatted}` : '',
    bestBefore ? `Exp: ${bestBefore}` : '',
    data.fssaiNumber ? `FSSAI: ${data.fssaiNumber}` : '',
    // Compact retail puts the serial/code in the brand row; repeating
    // it in the footer is exactly the clutter the hierarchy removes.
    retailCompact ? '' : data.serialNumber ? `Serial: ${data.serialNumber}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const retailFooterNote = (() => {
    const note = (data.footerNote || '').trim();
    if (!note) return '';
    // "MRP Rs. 299 · Incl. of all taxes" duplicates the meta price;
    // keep only the tax clause in the quiet footer.
    const withoutPrice = note.replace(/^MRP(?:\s+Rs\.?)?\s*[\d,.]+\s*(?:·|-)?\s*/i, '').trim();
    return withoutPrice || (data.mrp && note.includes(data.mrp) ? '' : note);
  })();
  const footerLine =
    retailCompact && !retailLegalFooter ? retailFooterNote : footerParts || data.footerNote;

  const isQr = data.codeType.startsWith('qr-');
  const isBarcode = data.codeType === 'code128' || data.codeType === 'ean13' || data.codeType === 'upc-a';
  const qrPayload = isQr ? buildSmartQrPayload(data) : '';
  const qrCaptionText =
    data.qrCaption ||
    (data.qrAction === 'upi' ? 'Scan to pay via UPI' : data.qrAction === 'whatsapp' ? 'WhatsApp to reorder' : data.qrAction === 'instagram' ? 'Follow on Instagram' : '');
  // Wide labels get the side-by-side layout (code beside the text);
  // tall/square labels stack the code under the text.
  const wide = aspect >= 1.4;
  // Real QR on every surface: the Studio passes a generated codeImg, but
  // cards/hero get none — and a QR that only LOOKS real but never scans
  // is worse than none (a user scans it and nothing happens). So when no
  // codeImg is supplied, generate the real QR here with the same
  // generator the Studio uses; while it generates, the code slot holds
  // a blank box of the same size so the layout never shifts.
  const [generatedQr, setGeneratedQr] = useState<string>(() =>
    isQr && !codeImg ? qrImageCache.get(`${qrPayload}|${ink}`) ?? '' : '',
  );
  useEffect(() => {
    if (!isQr || codeImg || !qrPayload) return;
    const key = `${qrPayload}|${ink}`;
    const hit = qrImageCache.get(key);
    if (hit) {
      if (hit !== generatedQr) setGeneratedQr(hit);
      return;
    }
    let active = true;
    generateQrDataUrl(qrPayload, ink).then((url) => {
      if (!active || !url) return;
      qrImageCache.set(key, url);
      setGeneratedQr(url);
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isQr, codeImg, qrPayload, ink]);
  // Real barcode on every surface too. Cards/hero used a seeded CSS
  // stand-in whose bars did not encode the value; generate the same
  // JsBarcode image the Studio/PDF use (wide geometry for the
  // barcode-bottom retail layout) and cache it by value+ink+geometry.
  const barcodeValue = isBarcode ? effectiveCodeValue(data) : '';
  const barcodeFormat =
    data.codeType === 'ean13' ? 'EAN13' : data.codeType === 'upc-a' ? 'UPCA' : 'CODE128';
  const barcodeWide = layout === 'barcode-bottom';
  const [generatedBarcode, setGeneratedBarcode] = useState<string>(() =>
    isBarcode && !codeImg
      ? barcodeImageCache.get(`${barcodeFormat}|${barcodeValue}|${ink}|${barcodeWide ? 'wide' : 'std'}`) ?? ''
      : '',
  );
  useEffect(() => {
    if (!isBarcode || codeImg || !barcodeValue) return;
    const key = `${barcodeFormat}|${barcodeValue}|${ink}|${barcodeWide ? 'wide' : 'std'}`;
    const hit = barcodeImageCache.get(key);
    if (hit) {
      if (hit !== generatedBarcode) setGeneratedBarcode(hit);
      return;
    }
    const url = generateBarcodeDataUrl(barcodeValue, barcodeFormat, ink, { wide: barcodeWide });
    if (url) {
      barcodeImageCache.set(key, url);
      setGeneratedBarcode(url);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBarcode, codeImg, barcodeValue, barcodeFormat, barcodeWide, ink]);
  // Effective code image: the Studio's live one wins; otherwise the
  // locally generated real QR/barcode. A code never shows a fake grid.
  const codeImgEff = codeImg || generatedQr || generatedBarcode;
  // QR size on cards/hero (the Studio uses fixed px instead — see the
  // code block below).
  const qrStandaloneSize = fill(
    wide
      ? variant === 'hero'
        ? 'min(26cqw, 38cqh)'
        : 'min(24cqw, 30cqh)'
      : 'min(24cqw, 30cqh)',
  );
  // Body shows when the label is tall enough to hold it, or in the hero
  // where the frame is roomier and the side-by-side layout leaves room.
  // Studio shows it too (single view always; compact slots only when the
  // label is >= 40mm tall — tiny slots stay top-only so they cannot
  // overflow). The body-fit loop below shrinks/clamps it if it still
  // doesn't fit.
  const showBody =
    !retailCompact &&
    Boolean(bodyText) &&
    (isStudio ? !compact || h >= 40 : h / w >= 0.45 || variant === 'hero');
  // Body clamp per surface: hero 4, cards 2, Studio single 6 / compact 2.
  // The Studio single view has room for the full body; the card is a
  // thumbnail. (Deliberate surface difference — same layout otherwise.)
  const bodyClamp = isStudio ? (compact ? 2 : 6) : variant === 'hero' ? 4 : 2;

  // --- Body-fit: a label body must NEVER hide a wrapped line ---------------
  // A line-clamp alone cannot know the label's height: on a long body the
  // middle column ran out of room and the last wrapped line was sliced
  // mid-glyph (the 2026-12-12 hero bug: "preservatives." showed only its
  // letter tops). After paint, measure the middle column: if its content
  // is taller than the column, shrink the body type in 10% steps (floor
  // 0.7), then clamp the body to 2 clean lines, then hide it — each step
  // re-measures, so the loop always terminates with no half-cut glyphs.
  const middleRef = useRef<HTMLDivElement | null>(null);
  const [bodyScale, setBodyScale] = useState(1);
  const [bodyClampOverride, setBodyClampOverride] = useState<number | null>(null);
  // Last resorts when the middle column overflows and there is no body
  // left to shrink (e.g. a ruled-grid card whose big stat + title alone
  // exceed the column): hide the stat, then the meta line. The title
  // and footer always stay.
  const [hideStat, setHideStat] = useState(false);
  const [hideMeta, setHideMeta] = useState(false);
  // Content key (logo data URLs excluded — they can be megabytes).
  const dataKey = [
    data.brandName, data.title, data.subtitle, bodyText, data.codeValue, data.codeType,
    data.mfgDate, data.shelfLifeMonths, data.netWeight, data.mrp, data.fssaiNumber,
    data.serialNumber, data.footerNote, data.qrCaption, data.language, data.layoutStyle,
    data.alignment, data.typography, data.textScale, data.emblem, data.dietaryMark,
    (data.careSymbols || []).join(','), (data.safetyIcons || []).join(','),
    w, h, variant, compact, isBack, frameHeight,
  ].join('|');
  // Reset the fit ONLY when the content actually changes — never on
  // mount (a mount reset would undo the layout-effect cascade below).
  const prevKeyRef = useRef(dataKey);
  useEffect(() => {
    if (prevKeyRef.current !== dataKey) {
      prevKeyRef.current = dataKey;
      setBodyScale(1);
      setBodyClampOverride(null);
      setHideStat(false);
      setHideMeta(false);
      setFillScale(1);
      fillScaleRef.current = 1;
      fillCeilRef.current = FILL_MAX;
      fillAvailRef.current = 0;
    }
  }, [dataKey]);
  useLayoutEffect(() => {
    const el = middleRef.current;
    if (!el) return undefined;
    let cancelled = false;
    const check = () => {
      if (cancelled) return;
      if (el.scrollHeight > el.clientHeight + 1) {
        if (bodyScale > 0.7) setBodyScale((s) => Math.max(0.7, Math.round((s - 0.1) * 10) / 10));
        else if (bodyClampOverride === null) setBodyClampOverride(2);
        else if (bodyClampOverride === 2) setBodyClampOverride(0);
        else if (!hideStat) setHideStat(true);
        else if (!hideMeta) setHideMeta(true);
      }
    };
    // Tall-label fill (see the state above): when the column fits with
    // room to spare, grow the type until the content fills it. Only
    // grows when the fit loop hasn't shrunk or hidden anything and
    // there is no overflow right now (live measurement, not state, so
    // it can't race a fit step in the same pass). On overflow it backs
    // off fast and records a ceiling it won't grow past again for this
    // content — the title-wrap threshold is discrete, so without the
    // ceiling the scale would hunt around it forever. The ceiling
    // resets on content change and when the column height changes a
    // lot (resize), so a bigger window can grow again.
    const fillCheck = () => {
      if (cancelled) return;
      const cur = fillScaleRef.current;
      if (el.scrollHeight > el.clientHeight + 1) {
        if (cur > 1) {
          const next = Math.max(1, Math.round((cur - 0.2) * 10) / 10);
          fillCeilRef.current = Math.min(fillCeilRef.current, next);
          fillScaleRef.current = next;
          setFillScale(next);
        }
        return;
      }
      if (bodyScale !== 1 || bodyClampOverride !== null || hideStat || hideMeta) return;
      const availH = el.clientHeight;
      if (Math.abs(availH - fillAvailRef.current) > Math.max(20, fillAvailRef.current * 0.05)) {
        fillCeilRef.current = FILL_MAX;
        fillAvailRef.current = availH;
      }
      const blocks = Array.from(el.querySelectorAll(':scope > *:not(.lp-gap)')) as HTMLElement[];
      const spacers = el.querySelectorAll(':scope > .lp-gap');
      if (blocks.length === 0 || spacers.length === 0 || availH <= 0) return;
      const root = el.closest('.lp-label') as HTMLElement | null;
      const rootH = root ? root.clientHeight : 0;
      if (!(rootH > 0)) return;
      // Spacer cap at scale 1: 6% of the label height (the stylesheet
      // cap is 6cqh, and the query container is the label itself).
      const cap1 = 0.06 * rootH;
      let blockH = 0;
      for (const b of blocks) {
        blockH += b.offsetHeight + parseFloat(getComputedStyle(b).marginTop || '0');
      }
      // Scale-1 natural height: measured heights are at the current
      // scale, so divide out. If the title wrapped to an extra line at
      // the current scale this overestimates naturalH — safe direction
      // (under-grows, never overflows).
      const naturalH = blockH / cur;
      if (!(naturalH > 0)) return;
      const target = availH / (naturalH + spacers.length * cap1);
      if (target > cur + 0.05) {
        const next = Math.min(fillCeilRef.current, Math.floor(target * 10) / 10);
        if (next > cur) {
          fillScaleRef.current = next;
          setFillScale(next);
        }
      }
    };
    check();
    fillCheck();
    // Re-check whenever the column's size changes: font loading changes
    // the brand/footer heights (hence this column's height) after the
    // first paint, and a one-shot fonts.ready check races that. The
    // observer also catches resizes. Each fit step re-runs this effect
    // via its deps, so the loop always re-measures after a step.
    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        check();
        fillCheck();
      });
      ro.observe(el);
    }
    return () => {
      cancelled = true;
      ro?.disconnect();
    };
  }, [bodyScale, bodyClampOverride, hideStat, hideMeta, dataKey, fillScale]);
  const effBodyClamp = bodyClampOverride !== null ? bodyClampOverride : bodyClamp;
  // Round when the effective corner radius (die-cut override wins over
  // the preset) is (nearly) half the short side — a circle.
  const effRadiusMm = effectiveCornerRadiusMm(data, preset);
  const round = effRadiusMm >= Math.min(w, h) / 2 - 0.01;
  // Corner radius in cqw, NEVER %: a % radius is elliptical on a
  // non-square label (horizontal % of width, vertical % of height).
  // cqw is a length — the same px on both axes — so the corner is a
  // true circular arc: radiusMm × (label px width / labelWidthMm).
  const radiusCqw = (effRadiusMm / w) * 100;

  // CONTAIN (cards and hero alike — the 8% padding rule): the label
  // occupies at most 92% of the frame, centred, whole, never cropped.
  // Inner padding MUST clear the 4% safe-margin boundary on every side
  // (see the header note): 10cqw horizontal, 10cqh vertical, 16px floors.
  // padV/padH are complete max() values — the colour band and the
  // lp-band use them too (negative margins bleed the band to the edge).
  // 10% of the label on every side: the user asked for 10% padding, and
  // the green dashed border still hugged the content at 7cqw/6cqh
  // (measured 2026-12-12: hero gaps only ~15px top/bottom on a 206px
  // label — 7% of height — while the sides sat at 35px). The 16px
  // floors keep small labels from collapsing to zero inset if
  // container-query units misbehave; the cqw/cqh term does the work
  // at normal sizes. Never let padding drop below the 4% boundary inset.
  // Fragile strip bleed uses calc() negations of these, never a bare
  // unary minus (invalid before max()).
  // Compact retail uses reference-label proportions (~7% side padding,
  // ~8.5% top/bottom) with NO 16px floor: the floor was scale-dependent
  // — 16px is 3.5mm in a sheet slot but only 1.1mm in single view — so
  // the same label changed layout at every zoom and the title/meta
  // were squeezed out of the sheet slot entirely.
  const padV = retailCompact ? (retailLegalFooter ? '7.5cqh' : '8.5cqh') : 'max(16px, 10cqh)';
  const padH = retailCompact ? '7cqw' : 'max(16px, 10cqw)';
  // Hierarchy, not uniform type: brand/meta/body/footer previously sat
  // within 3.0–3.4cqw of each other with the title only at 5cqw, so
  // every row shouted at the same volume. Title now dominates, brand
  // is a firm eyebrow, meta/body step back, footer is quietest.
  // Compact retail goes further (reference proportions): brand ~5.6cqw,
  // title ~8.2cqw, meta ~5.4cqw, footer ~4.2cqw.
  const brandSize = fill(
    sc(
      retailCompact
        ? retailLegalFooter
          ? data.brandName.length > 15
            ? 'clamp(7px, 3.9cqw, 24px)'
            : 'clamp(7px, 5cqw, 31px)'
          : data.brandName.length > 15
            ? 'clamp(7px, 3.9cqw, 24px)'
            : 'clamp(7px, 5.3cqw, 33px)'
        : round
          ? 'clamp(7px, 3cqw, 11px)'
          : 'clamp(8px, 3.1cqw, 13px)',
    ),
  );
  const titleSize = fill(
    sc(
      retailCompact
        ? data.title.length > 26
          ? 'clamp(9px, 5.9cqw, 36px)'
          : data.title.length > 22
            ? 'clamp(9px, 6.7cqw, 41px)'
            : data.title.length > 18
              ? 'clamp(10px, 7.5cqw, 46px)'
              : retailLegalFooter
                ? 'clamp(10px, 7.8cqw, 48px)'
                : 'clamp(10px, 8.2cqw, 50px)'
        : round
          ? 'clamp(9px, 4.5cqw, 14px)'
          : 'clamp(10px, 5.6cqw, 23px)',
    ),
  );
  const metaSize = fill(
    sc(
      retailCompact
        ? retailLegalFooter ? 'clamp(7px, 4.8cqw, 29px)' : 'clamp(7px, 5.1cqw, 31px)'
        : round
          ? 'clamp(7px, 3cqw, 10px)'
          : 'clamp(8px, 3.15cqw, 12px)',
    ),
  );
  const bodySize = fill(sc(round ? 'clamp(7px, 3cqw, 10px)' : 'clamp(8px, 3cqw, 11px)'));
  const footerSize = fill(
    sc(
      retailCompact
        ? retailLegalFooter ? 'clamp(6px, 3.5cqw, 22px)' : 'clamp(6px, 4.2cqw, 26px)'
        : round
          ? 'clamp(6px, 2.6cqw, 9px)'
          : 'clamp(7px, 2.7cqw, 10px)',
    ),
  );
  // Body type, shrunk by the body-fit loop (calc() over the clamp()).
  const bodyFontSize = bodyScale === 1 ? bodySize : `calc(${bodySize} * ${bodyScale})`;
  // In card/round modes the brand must WRAP (2 lines), never ellipsis:
  // "EXPRESS DISPATCH · PREPAID" truncated to "EXPRESS DISPATCH · PR…"
  // at the old 132px label width. Compact retail is the exception: one
  // brand/code line, ellipsis only if the brand itself is over-long.
  const brandWrap = !retailCompact && (variant === 'card' || round);

  // --- Pinterest layout styles (V1.1) -------------------------------------
  // Fraunces (serif) + Caveat (script) from Google Fonts, OFL, via the
  // --font-serif / --font-script tokens; Georgia / cursive fallbacks.
  const serifFont = 'var(--font-serif)';
  const scriptFont = 'var(--font-script)';
  const monoFont = 'var(--font-mono)';
  // Typography style: Editorial (serif) / Modern (Inter) / Mono. The
  // label language wins for Indic scripts (no serif fallback exists).
  const typoFont =
    data.typography === 'editorial' ? serifFont : data.typography === 'mono' ? monoFont : 'var(--font-sans)';
  // Script display fonts (Dawning / Great Vibes / Send Flowers) — 400-only
  // Google families, applied to the title only. The brand stays mono
  // (an 11px uppercase eyebrow, where script would be illegible) and the
  // body/meta stays Inter, exactly as the existing script-rules layouts do.
  const scriptTypoFont =
    data.typography === 'dawning' ? 'var(--font-dawning)'
    : data.typography === 'great-vibes' ? 'var(--font-great-vibes)'
    : data.typography === 'send-flowers' ? 'var(--font-send-flowers)'
    : null;
  const titleFont = isIndic
    ? langFont
    : scriptTypoFont
      ? scriptTypoFont
      : layout === 'script-rules' || layout === 'qr-script'
        ? scriptFont
        : layout === 'centred-serif' || data.typography === 'editorial'
          ? serifFont
          : data.typography === 'mono'
            ? monoFont
            : 'var(--font-sans)';
  const titleSpacing = layout === 'centred-serif' ? '0.12em' : layout === 'script-rules' || scriptTypoFont ? '0.01em' : undefined;
  // Card alignment: Split QR (default side-by-side) / Left / Centered.
  const centreAll = data.alignment === 'center' || (layout === 'centred-serif' && data.alignment !== 'left');
  const ruled = layout === 'ruled-grid' || layout === 'script-rules';
  const showStat = !retailCompact && (layout === 'ruled-grid' || layout === 'stamp') && Boolean(data.statValue);
  const colourBand = layout === 'colour-block' && !round;
  // Category compositions — colour lives in the label artwork, flat
  // accents only, white base stays:
  //  - barcode-bottom: full-width barcode at the bottom (SKU / price tags)
  //  - qr-script: QR-forward pay/review card, big QR + CTA line
  //  - food (veg mark set): the Veg mark is prominent, expiry is a stamp
  const barcodeBottom = layout === 'barcode-bottom';
  const qrForward = layout === 'qr-script';
  const foodLabel = data.dietaryMark !== 'none' && (layout === 'ruled-grid' || layout === 'standard' || layout === 'script-rules');
  // QR frame: green for UPI pay, the label's own accent otherwise.
  const qrFrameColor = data.codeType === 'qr-upi' ? '#15803D' : accent;
  const fssaiSize = fill(foodLabel ? 'clamp(12px, 6cqw, 20px)' : 'clamp(10px, 5cqw, 16px)');
  const hairline: React.CSSProperties = ruled
    ? { borderTop: '1px solid rgba(17, 18, 21, 0.35)', paddingTop: '1cqh' }
    : {};
  // className helper for ruled (hairline) elements: the hairline's 1cqh
  // top padding gets a 4px stylesheet fallback (.lp-hairline) when cqh
  // fails in the browser.
  const hc = (base: string): string => (ruled ? `${base} lp-hairline` : base);
  const lightTitle = colourBand; // brand + title sit on the accent band

  // --- Click-to-edit -------------------------------------------------
  // Renders a text element exactly as before when inlineEdit is absent.
  // When present (Studio single view), the element is focusable, shows
  // a hover outline, and a click / Enter swaps it for an input (or
  // textarea) in the same place, same type. Typing streams live to
  // the Studio (panel fields stay in sync); Enter or click-away
  // commits, Esc restores. Validation mirrors the panel: FSSAI is
  // digits-only max 14, MRP numeric, Mfg date must be a real ISO date
  // (an invalid date draft never reaches the data and reverts).
  interface EditableOpts {
    id: string;
    field: InlineEditField;
    /** Raw data value the editor starts from (may differ from display,
     * e.g. brand shows uppercase, Mfg shows a formatted date). */
    value: string;
    display: React.ReactNode;
    label: string;
    style?: React.CSSProperties;
    className?: string;
    block?: boolean;
    multiline?: boolean;
    uppercase?: boolean;
    inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
    filter?: (v: string) => string;
    validLive?: (v: string) => boolean;
  }
  const renderEditable = (o: EditableOpts): React.ReactNode => {
    const Tag = (o.block ? 'div' : 'span') as 'div';
    if (!inlineEdit) {
      return (
        <Tag className={o.className} style={o.style} data-lp-field={o.id}>
          {o.display}
        </Tag>
      );
    }
    if (editingId === o.id) {
      const commit = () => {
        if (o.validLive && !o.validLive(editDraft)) {
          editCancelledRef.current = true;
          inlineEdit.onCancel();
        } else {
          inlineEdit.onCommit();
        }
        setEditingId(null);
      };
      const cancel = () => {
        editCancelledRef.current = true;
        inlineEdit.onCancel();
        setEditingId(null);
      };
      const shared = {
        className: `lp-edit-input${o.className ? ` ${o.className}` : ''}`,
        'data-lp-editing': o.id,
        'aria-label': `Edit ${o.label}`,
        value: editDraft,
        autoFocus: true,
        onFocus: (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => e.currentTarget.select(),
        onClick: (e: React.MouseEvent) => e.stopPropagation(),
        onDoubleClick: (e: React.MouseEvent) => e.stopPropagation(),
        onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
          const v = o.filter ? o.filter(e.target.value) : e.target.value;
          setEditDraft(v);
          if (!o.validLive || o.validLive(v)) inlineEdit.onChange(o.field, v);
        },
        onKeyDown: (e: React.KeyboardEvent) => {
          e.stopPropagation();
          if (e.key === 'Escape') {
            e.preventDefault();
            cancel();
            (e.currentTarget as HTMLElement).blur();
          } else if (e.key === 'Enter' && !(o.multiline && e.shiftKey)) {
            e.preventDefault();
            commit();
            (e.currentTarget as HTMLElement).blur();
          }
        },
        onBlur: () => {
          if (editCancelledRef.current) {
            editCancelledRef.current = false;
            return;
          }
          if (editingId === o.id) commit();
        },
        style: {
          ...o.style,
          display: o.block ? 'block' : 'inline-block',
          width: o.block ? '100%' : `${Math.min(42, Math.max(5, editDraft.length + 2))}ch`,
          maxWidth: '100%',
          minWidth: o.block ? undefined : '4ch',
          whiteSpace: o.multiline ? 'pre-wrap' : 'nowrap',
          overflow: 'visible',
          textOverflow: 'clip',
          WebkitLineClamp: undefined,
          textTransform: o.uppercase ? 'uppercase' : undefined,
        } as React.CSSProperties,
      };
      return o.multiline ? (
        <textarea {...shared} rows={Math.min(6, Math.max(2, editDraft.split('\n').length + 1))} />
      ) : (
        <input {...shared} type="text" inputMode={o.inputMode} />
      );
    }
    const start = () => {
      editCancelledRef.current = false;
      setEditDraft(o.value);
      setEditingId(o.id);
      inlineEdit.onStart();
    };
    return (
      <Tag
        className={`lp-editable${o.className ? ` ${o.className}` : ''}`}
        style={o.style}
        data-lp-field={o.id}
        role="button"
        tabIndex={0}
        title={`Click to edit ${o.label}`}
        aria-label={`Edit ${o.label}: ${o.value || 'empty'}`}
        onClick={(e: React.MouseEvent) => {
          e.stopPropagation();
          start();
        }}
        onKeyDown={(e: React.KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === 'F2' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            start();
          }
        }}
      >
        {o.display}
      </Tag>
    );
  };
  const mrpFilter = (v: string) =>
    v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1').slice(0, 12);
  const fssaiFilter = (v: string) => v.replace(/\D/g, '').slice(0, 14);
  const isValidIsoDate = (v: string) =>
    v === '' || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)));

  const titleOnly = (
    // Indic title line-height: Noto Sans Kannada's natural line box is
    // ~1.36em, taller than the 1.2 used for Latin — at 1.2 the tall vowel
    // signs (ೇ, ೂ) stick out above the line box and the clamp's
    // overflow:hidden slices their tops flat (measured: 20px font,
    // scrollHeight 25 vs clientHeight 24). 1.45 gives the marks room.
    renderEditable({
      id: 'title',
      field: 'title',
      value: data.title,
      label: 'title',
      block: true,
      className: 'lp-title',
      display: data.title || (inlineEdit ? <span className="lp-edit-placeholder">Product title</span> : ''),
      style: { fontFamily: titleFont, letterSpacing: titleSpacing ?? (retailCompact && !scriptTypoFont ? '-0.02em' : undefined), color: lightTitle ? '#FFFFFF' : undefined, fontWeight: scriptTypoFont ? 400 : 700, fontSize: titleSize, lineHeight: isIndic ? (retailCompact ? 1.35 : 1.45) : retailCompact ? 1.08 : 1.15, textAlign: centreAll ? 'center' : undefined, ...clampLines(retailCompact ? 1 : 2) },
    })
  );

  // Care steps (centred-serif): each line gets a small
  // accent-coloured square bullet instead of a plain "•".
  const careSteps =
    !retailCompact && centreAll && !compact && bodyText.includes('\n') ? (
      renderEditable({
        id: 'body',
        field: isBack ? 'backText' : 'bodyText',
        value: bodyText,
        label: isBack ? 'back text' : 'body text',
        block: true,
        multiline: true,
        className: hc('lp-care'),
        style: { marginTop: '1.2cqh', display: 'flex', flexDirection: 'column', gap: '0.9cqh', fontSize: bodySize, lineHeight: 1.4, textAlign: 'center', ...hairline },
        display: (
          <>
        {bodyText
          .split('\n')
          .map((l) => l.replace(/^[•\-]\s*/, '').trim())
          .filter(Boolean)
          .slice(0, 3)
          .map((l, i) => (
            <div key={i} style={{ display: 'flex', gap: '2cqw', alignItems: 'baseline', fontSize: bodySize, lineHeight: 1.4, textAlign: 'center', justifyContent: 'center' }}>
              <span style={{ width: '1.6cqw', height: '1.6cqw', minWidth: 5, minHeight: 5, background: accent, flexShrink: 0, display: 'inline-block' }} />
              <span>{l}</span>
            </div>
          ))}
          </>
        ),
      })
    ) : null;

  // Meta line as editable parts (single view): subtitle, net weight and
  // MRP each edit their own field; the "Net:" / "MRP Rs." prefixes and
  // separators are computed text and stay plain. Order matches metaLine.
  const metaPartNodes = ((): React.ReactNode[] => {
    const parts: React.ReactNode[] = [];
    const subtitleNode = data.subtitle
      ? renderEditable({ id: 'subtitle', field: 'subtitle', value: data.subtitle, label: 'subtitle', display: data.subtitle })
      : null;
    const netNode = netPart
      ? (<>Net:{'\u00A0'}{renderEditable({ id: 'netWeight', field: 'netWeight', value: data.netWeight, label: 'net weight', display: data.netWeight })}</>)
      : null;
    const mrpNode = data.mrp
      ? (<>MRP Rs.{'\u00A0'}{renderEditable({ id: 'mrp', field: 'mrp', value: data.mrp, label: 'MRP', display: data.mrp, inputMode: 'decimal', filter: mrpFilter })}</>)
      : null;
    const ordered = retailCompact ? [mrpNode, subtitleNode, netNode] : [subtitleNode, netNode, mrpNode];
    ordered.filter(Boolean).forEach((n, i) => {
      if (i > 0) parts.push(<span key={`meta-sep-${i}`}> · </span>);
      parts.push(<React.Fragment key={`meta-part-${i}`}>{n}</React.Fragment>);
    });
    return parts;
  })();

  const metaStatBody = (
    <>
      {!isBack && (retailCompact || !hideMeta) && metaLine && (
        <div className={hc('lp-meta')} style={{ fontSize: metaSize, fontWeight: retailCompact ? 500 : undefined, color: 'var(--ink-secondary)', lineHeight: isIndic ? 1.45 : retailCompact ? 1.15 : 1.3, marginTop: retailCompact ? '1.8cqh' : '0.8cqh', textAlign: centreAll ? 'center' : undefined, ...hairline, ...(editingId && ['subtitle', 'netWeight', 'mrp'].includes(editingId) ? { overflow: 'visible' as const } : clampLines(retailCompact ? 1 : 2)) }}>
          {inlineEdit ? metaPartNodes : metaLine}
        </div>
      )}
      {!isBack && !hideStat && showStat && (
        <div className={ruled ? 'lp-hairline' : undefined} style={{ display: 'flex', alignItems: 'baseline', gap: '2cqw', marginTop: '1.2cqh', justifyContent: centreAll ? 'center' : undefined, ...hairline }}>
          {renderEditable({ id: 'statValue', field: 'statValue', value: data.statValue || '', label: 'stat value', className: 'lp-stat', display: data.statValue, style: { fontSize: fill('clamp(18px, 10cqw, 34px)'), fontWeight: 700, lineHeight: 1, color: accent } })}
          {renderEditable({ id: 'statLabel', field: 'statLabel', value: data.statLabel || '', label: 'stat label', display: data.statLabel, style: { fontFamily: 'var(--font-mono)', fontSize: metaSize, letterSpacing: '0.08em', color: 'var(--ink-secondary)' } })}
        </div>
      )}
      {careSteps}
      {/* Care symbols + safety icons: hero / Studio only — in cards the
          icon row overflowed the short middle row and was sliced
          mid-icon into the footer (see LP_FALLBACK_CSS note). */}
      {!retailCompact && variant !== 'card' && !isBack && data.careSymbols && data.careSymbols.length > 0 && (
        <div className={hc('lp-care')} style={{ fontFamily: 'var(--font-mono)', fontSize: bodySize, lineHeight: 1.4, marginTop: '1.2cqh', color: 'var(--ink-secondary)', textAlign: centreAll ? 'center' : undefined, ...hairline, ...clampLines(2) }}>
          {careSymbolsText(data.careSymbols)}
        </div>
      )}
      {/* Safety icons: only on labels >= 38 mm tall (the >=38mm rule). */}
      {!retailCompact && variant !== 'card' && !isBack && h >= SAFETY_ICON_MIN_HEIGHT_MM && data.safetyIcons && data.safetyIcons.length > 0 && (
        <div style={{ display: 'flex', justifyContent: centreAll ? 'center' : 'flex-start' }}>
          <SafetyIconRow ids={data.safetyIcons} color={accent} size={isStudio && compact ? 14 : 18} />
        </div>
      )}
      {showBody && !careSteps && effBodyClamp > 0 &&
        renderEditable({
          id: 'body',
          field: isBack ? 'backText' : 'bodyText',
          value: bodyText,
          label: isBack ? 'back text' : 'body text',
          block: true,
          multiline: true,
          className: hc('lp-body'),
          display: bodyText.replace(/\n/g, ' '),
          style: { fontSize: bodyFontSize, lineHeight: 1.4, marginTop: '1.2cqh', color: 'var(--ink-primary)', textAlign: centreAll ? 'center' : undefined, ...hairline, ...(editingId === 'body' ? { overflow: 'visible' as const } : clampLines(effBodyClamp)) },
        })}
    </>
  );

  const titleBlock = (
    <>
      {titleOnly}
      {metaStatBody}
    </>
  );

  // Capped even gaps (supersedes bare space-evenly): the midcol's blocks
  // are interleaved with flexible spacers — one before the first,
  // between each pair, one after the last — which is exactly the
  // space-evenly model, except each spacer caps at 6cqh. space-evenly
  // has no cap, so on tall labels (4x6 / grain-sack) it stretched the
  // gaps to ~80-170px and the label read as scattered blocks with huge
  // voids. With the cap, gaps stay even up to 6% of the label height
  // (the honey label's approved ~15px gaps are ~6cqh, so it is
  // unchanged) and any leftover slack pools once at the bottom of the
  // midcol, above the footer — the same model the PDF exporter uses.
  // flattenBlocks flattens the titleBlock/metaStatBody fragments by
  // hand and drops hidden (null) blocks, so spacers only ever sit
  // between blocks that actually render — React.Children.toArray does
  // NOT flatten fragments (it treats one as a single child), so using
  // it here silently lost every middle spacer. The fit loop is
  // unaffected — spacers shrink to 0 (min-height 0) before any block
  // overflows.
  const midBlocks = flattenBlocks(colourBand && !isBack ? metaStatBody : titleBlock);
  const midColContent =
    midBlocks.length === 0 ? null : (
      <>
        {midBlocks.flatMap((b, i) => [
          <div key={`lp-gap-${i}`} aria-hidden="true" className="lp-gap" />,
          <React.Fragment key={`lp-blk-${i}`}>{b}</React.Fragment>,
        ])}
        <div key="lp-gap-end" aria-hidden="true" className="lp-gap" />
      </>
    );

  // The code block. The Studio passes the real generated barcode/QR as
  // an <img> (codeImg); cards/hero generate the real code here instead
  // (codeImgEff) — a code that looks scannable must BE scannable.
  // Without any image yet, the Studio shows the code value as plain
  // text and cards/hero hold a blank box of the same size until the
  // real code arrives a tick later. The back side has no code at all.
  const codeBlock = isBack ? null : (
    <>
      {codeImgEff ? (
        <span
          style={{
            display: 'inline-flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0.6cqh',
            flexShrink: 0,
            // Barcode-bottom spans the full content width (the retail
            // reference geometry); other codes stay capped at the row
            // width so a wide barcode cannot overflow a narrow row.
            width: barcodeBottom ? '100%' : undefined,
            maxWidth: '100%',
          }}
        >
          <span
            style={{
              display: 'inline-block',
              width: barcodeBottom ? '100%' : undefined,
              padding: qrForward ? '1.2cqw' : 0,
              border: qrForward ? `2px solid ${qrFrameColor}` : undefined,
              background: '#FFFFFF',
              flexShrink: 0,
              lineHeight: 0,
            }}
          >
            <img
              src={codeImgEff}
              alt="Generated Barcode or QR"
              style={
                barcodeBottom
                  ? {
                      // Proportional height, never fixed px: a 28/44px cap
                      // meant the barcode changed physical size between
                      // sheet slot and single view. Compact retail gets
                      // ~24% of label height; taller barcode-bottom
                      // labels (asset/equipment) get ~22%.
                      width: '100%',
                      height: retailCompact ? (retailLegalFooter ? '20cqh' : '24cqh') : '22cqh',
                      objectFit: 'fill',
                      flexShrink: 0,
                    }
                  : isQr
                    ? isStudio
                      ? { height: compact ? fillN(34) : fillN(48), maxWidth: compact ? 'min(34px, 100%)' : 'min(48px, 100%)', objectFit: 'contain', flexShrink: 0 }
                      : { width: qrStandaloneSize, height: qrStandaloneSize, objectFit: 'contain', flexShrink: 0, maxWidth: '100%' }
                    : { height: compact ? fillN(26) : fillN(34), maxWidth: compact ? 'min(96px, 100%)' : 'min(130px, 100%)', objectFit: 'contain', flexShrink: 0 }
              }
            />
          </span>
          {isQr &&
            (data.qrCaption ||
              (data.qrAction === 'upi' && 'Scan to pay via UPI') ||
              (data.qrAction === 'whatsapp' && 'WhatsApp to reorder') ||
              (data.qrAction === 'instagram' && 'Follow on Instagram')) && (
              renderEditable({ id: 'qrCaption', field: 'qrCaption', value: qrCaptionText, label: 'QR caption', uppercase: true, className: 'lp-qrcap', display: qrCaptionText.toUpperCase(), style: { fontFamily: 'var(--font-mono)', fontSize: fill('clamp(6px, 2.4cqw, 9px)'), fontWeight: 600, letterSpacing: '0.03em', color: accent, textAlign: 'center', lineHeight: 1.2, maxWidth: editingId === 'qrCaption' ? '100%' : '24cqw', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } })
            )}
        </span>
      ) : isStudio ? (
        data.codeValue && (
          <span className="lp-code" style={{ fontFamily: 'var(--font-mono)', fontSize: fill('clamp(7px, 2.8cqw, 11px)'), color: 'var(--ink-secondary)', flexShrink: 0 }}>
            {data.codeValue}
          </span>
        )
      ) : (
        <>
          {isBarcode && data.codeValue && (
            // Real barcode not generated yet (a tick after mount);
            // hold a blank box of the same size. Never fake bars.
            <span
              aria-hidden="true"
              style={{
                display: 'block',
                width: barcodeBottom ? '100%' : fill(wide ? 'min(40cqw, 60cqh)' : '42cqw'),
                height: barcodeBottom ? (retailCompact ? (retailLegalFooter ? '20cqh' : '24cqh') : '22cqh') : fill('min(10cqw, 13cqh)'),
                background: '#FFFFFF',
                flexShrink: 0,
              }}
            />
          )}
          {isQr && (
            <span
              style={{
                display: 'inline-flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.6cqh',
                flexShrink: 0,
              }}
            >
              <span
                style={{
                  display: 'inline-block',
                  padding: qrForward ? '1.2cqw' : 0,
                  border: qrForward ? `2px solid ${qrFrameColor}` : undefined,
                  background: '#FFFFFF',
                  flexShrink: 0,
                  lineHeight: 0,
                }}
              >
                {/* Real QR not generated yet (it arrives a tick after
                    mount — see the effect above); hold a blank box of
                    the same size so the layout never shifts. Never a
                    fake grid here — a QR that looks scannable must scan. */}
                <span aria-hidden="true" style={{ width: qrStandaloneSize, height: qrStandaloneSize, background: '#FFFFFF', flexShrink: 0 }} />
              </span>
              {(data.qrCaption || (data.qrAction === 'upi' && 'Scan to pay via UPI') || (data.qrAction === 'whatsapp' && 'WhatsApp to reorder') || (data.qrAction === 'instagram' && 'Follow on Instagram')) && (
                renderEditable({ id: 'qrCaption', field: 'qrCaption', value: qrCaptionText, label: 'QR caption', uppercase: true, className: 'lp-qrcap', display: qrCaptionText.toUpperCase(), style: { fontFamily: 'var(--font-mono)', fontSize: fill('clamp(6px, 2.4cqw, 9px)'), fontWeight: 600, letterSpacing: '0.03em', color: accent, textAlign: 'center', lineHeight: 1.2, maxWidth: editingId === 'qrCaption' ? '100%' : '24cqw', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } })
              )}
            </span>
          )}
          {!isBarcode && !isQr && data.codeValue && (
            <span className="lp-code" style={{ fontFamily: 'var(--font-mono)', fontSize: fill('clamp(7px, 2.8cqw, 11px)'), color: 'var(--ink-secondary)', flexShrink: 0 }}>
              {data.codeValue}
            </span>
          )}
        </>
      )}
    </>
  );

  const brandRow = (
    <div style={{ display: 'flex', justifyContent: centreAll && !retailCompact ? 'center' : 'space-between', alignItems: 'center', gap: '2cqw', flexShrink: 0, minWidth: 0 }}>
      {data.logoDataUrl ? (
        <img src={data.logoDataUrl} alt="" className="lp-logo" style={{ height: retailCompact ? '9cqh' : fill('clamp(14px, 7cqw, 26px)'), width: 'auto', maxWidth: '30cqw', objectFit: 'contain', flexShrink: 0 }} />
      ) : data.emblem && !retailCompact ? (
        <span style={{ color: accent, display: 'inline-flex', flexShrink: 0 }}>
          <Emblem id={data.emblem} size={fillN(isStudio ? (compact ? 18 : 24) : 22)} />
        </span>
      ) : null}
      {renderEditable({
        id: 'brandName',
        field: 'brandName',
        value: data.brandName,
        label: 'brand name',
        uppercase: true,
        className: 'lp-brand',
        display: data.brandName ? data.brandName.toUpperCase() : (inlineEdit ? <span className="lp-edit-placeholder">BRAND NAME</span> : ''),
        style: {
          fontFamily: retailCompact
            ? isIndic
              ? langFont
              : data.typography === 'mono'
                ? monoFont
                : 'var(--font-sans)'
            : 'var(--font-mono)',
          fontSize: brandSize,
          fontWeight: 600,
          letterSpacing: retailCompact ? '0.02em' : '0.05em',
          lineHeight: retailCompact ? 1.15 : undefined,
          color: lightTitle ? '#FFFFFF' : retailCompact ? ink : accent,
          textAlign: centreAll && !retailCompact ? 'center' : undefined,
          minWidth: 0,
          ...(editingId === 'brandName'
            ? { overflow: 'visible' as const }
            : brandWrap
              ? { ...clampLines(2) }
              : { whiteSpace: 'nowrap' as const, overflow: 'hidden' as const, textOverflow: 'ellipsis' as const }),
        },
      })}
      {isBack ? (
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: fill('clamp(7px, 2.8cqw, 10px)'), fontWeight: 600, color: 'var(--ink-secondary)', flexShrink: 0 }}>
          BACK
        </span>
      ) : retailCompact ? (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '1.5cqw', flexShrink: 0, marginLeft: 'auto' }}>
          {retailTopCode &&
            (data.serialNumber
              ? renderEditable({
                  id: 'serialNumber',
                  field: 'serialNumber',
                  value: data.serialNumber,
                  label: 'serial / code',
                  className: 'lp-topcode',
                  display: retailTopCode,
                  style: {
                    fontFamily: 'var(--font-mono)',
                    fontSize: fill(sc(retailTopCode.length > 9 ? 'clamp(7px, 3.3cqw, 20px)' : retailLegalFooter ? 'clamp(7px, 4.1cqw, 25px)' : 'clamp(7px, 4.3cqw, 27px)')),
                    fontWeight: 500,
                    letterSpacing: '0.03em',
                    color: 'var(--ink-secondary)',
                    whiteSpace: 'nowrap',
                  },
                })
              : (
                <span
                  className="lp-topcode"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: fill(sc(retailTopCode.length > 9 ? 'clamp(7px, 3.3cqw, 20px)' : retailLegalFooter ? 'clamp(7px, 4.1cqw, 25px)' : 'clamp(7px, 4.3cqw, 27px)')),
                    fontWeight: 500,
                    letterSpacing: '0.03em',
                    color: 'var(--ink-secondary)',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {retailTopCode}
                </span>
              ))}
          <FssaiMark data={data} size={retailCompact ? '7.5cqh' : fssaiSize} light={colourBand} />
        </span>
      ) : (
        <FssaiMark data={data} size={fssaiSize} light={colourBand} />
      )}
    </div>
  );

  // QR-forward CTA line (pay / review cards): the reorder/pay line in
  // the label's accent, under the code. Front side only.
  const qrCta =
    qrForward && !isBack && data.footerNote
      ? renderEditable({
          id: 'footerNote',
          field: 'footerNote',
          value: data.footerNote,
          label: 'footer note',
          block: true,
          uppercase: true,
          display: data.footerNote.toUpperCase(),
          style: {
            fontFamily: 'var(--font-mono)',
            fontSize: footerSize,
            fontWeight: 600,
            letterSpacing: '0.04em',
            color: accent,
            textAlign: 'center',
            marginTop: '1.2cqh',
            flexShrink: 0,
            overflow: 'hidden',
            whiteSpace: 'nowrap',
            textOverflow: 'ellipsis',
          },
        })
      : null;

  // FRAGILE strip — icon-shipping style: red handling strip above the brand.
  // Front side only.
  const fragileStrip =
    layout === 'icon-shipping' && !isBack ? (
      <div
        className="lp-strip"
        style={{
          background: '#B91C1C',
          color: '#FFFFFF',
          fontFamily: 'var(--font-mono)',
          fontSize: 'clamp(8px, 3.4cqw, 13px)',
          fontWeight: 600,
          letterSpacing: '0.06em',
          textAlign: 'center',
          padding: '1.2cqh 2cqw',
          // Bleeds to the label edges like the Studio's strip (which
          // uses negative margins); the label's own padding is padV/padH.
          // calc() negation: a bare "-max(...)" is invalid CSS.
          margin: `calc(${padV} * -1) calc(${padH} * -1) 0`,
          flexShrink: 0,
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          textOverflow: 'ellipsis',
        }}
      >
        {renderEditable({ id: 'stripLabel', field: 'stripLabel', value: data.stripLabel || 'FRAGILE · THIS SIDE UP ↑↑', label: 'handling strip', uppercase: true, display: (data.stripLabel || 'FRAGILE · THIS SIDE UP ↑↑').toUpperCase() })}
      </div>
    ) : null;

  const footerPartsSplit = footerLine.split('·').map((p) => p.trim()).filter(Boolean);
  // Expiry stamp (FSSAI food labels): the Best-Before date renders as a
  // dashed green stamp chip instead of a plain "Exp:" in the footer line.
  // The footer wraps inside the whole visible label, so the chip drops
  // to its own line rather than being sliced at an edge.
  const expPart = footerPartsSplit.find((p) => p.startsWith('Exp:'));
  const showExpStamp = Boolean(foodLabel && expPart && bestBefore);
  const footerOtherParts = showExpStamp ? footerPartsSplit.filter((p) => !p.startsWith('Exp:')) : footerPartsSplit;
  // Back side footer: serial + footer note only (no dates, no FSSAI).
  const footerLineBack = [data.serialNumber ? `Serial: ${data.serialNumber}` : '', data.footerNote]
    .filter(Boolean)
    .join(' · ');
  // Footer as editable parts (single view): Mfg date, FSSAI number and
  // serial edit their fields; Exp / Best Before is computed from Mfg +
  // shelf life, so it stays plain with an explanatory tooltip.
  const joinEditableParts = (parts: React.ReactNode[]): React.ReactNode[] => {
    const out: React.ReactNode[] = [];
    parts.filter(Boolean).forEach((n, i) => {
      if (i > 0) out.push(<span key={`foot-sep-${i}`}> · </span>);
      out.push(<React.Fragment key={`foot-part-${i}`}>{n}</React.Fragment>);
    });
    return out;
  };
  const footerEditableNodes = (): React.ReactNode => {
    if (isBack) {
      return joinEditableParts([
        data.serialNumber
          ? (<>Serial: {renderEditable({ id: 'serialNumber', field: 'serialNumber', value: data.serialNumber, label: 'serial / code', display: data.serialNumber })}</>)
          : null,
        data.footerNote
          ? renderEditable({ id: 'footerNote', field: 'footerNote', value: data.footerNote, label: 'footer note', display: data.footerNote })
          : null,
      ]);
    }
    if (retailCompact && !retailLegalFooter) {
      return retailFooterNote && retailFooterNote === (data.footerNote || '').trim()
        ? renderEditable({ id: 'footerNote', field: 'footerNote', value: data.footerNote, label: 'footer note', display: retailFooterNote })
        : footerLine;
    }
    if (!footerParts) {
      return data.footerNote
        ? renderEditable({ id: 'footerNote', field: 'footerNote', value: data.footerNote, label: 'footer note', display: data.footerNote })
        : footerLine;
    }
    return joinEditableParts([
      mfgFormatted
        ? (<>Mfg: {renderEditable({ id: 'mfgDate', field: 'mfgDate', value: data.mfgDate, label: 'manufacturing date (YYYY-MM-DD)', display: mfgFormatted, inputMode: 'numeric', validLive: isValidIsoDate })}</>)
        : null,
      bestBefore && !showExpStamp ? (
        <span title="Computed from the Mfg date + shelf life — edit those in the panel">Exp: {bestBefore}</span>
      ) : null,
      data.fssaiNumber
        ? (<>FSSAI: {renderEditable({ id: 'fssaiNumber', field: 'fssaiNumber', value: data.fssaiNumber, label: 'FSSAI number', display: data.fssaiNumber, inputMode: 'numeric', filter: fssaiFilter })}</>)
        : null,
      !retailCompact && data.serialNumber
        ? (<>Serial: {renderEditable({ id: 'serialNumber', field: 'serialNumber', value: data.serialNumber, label: 'serial / code', display: data.serialNumber })}</>)
        : null,
    ]);
  };
  const renderFooterBlock = (inRow = false) => (
    <div
      className="lp-footer"
      style={{
        fontFamily: 'var(--font-mono)',
        fontSize: footerSize,
        fontWeight: retailCompact ? 400 : 500,
        color: 'var(--ink-secondary)',
        lineHeight: retailCompact ? 1.25 : 1.35,
        marginTop: inRow ? 0 : retailCompact ? '1.2cqh' : '1.5cqh',
        flexShrink: 0,
        overflowWrap: 'anywhere',
        textAlign: centreAll ? 'center' : undefined,
      }}
    >
      {isBack ? (
        inlineEdit ? footerEditableNodes() : footerLineBack
      ) : centreAll && footerOtherParts.length === 3 ? (
        // Centred-serif footer: three columns, like the candle label's
        // "120G / SOY WAX / 20 HOURS" footer row.
        <span style={{ display: 'flex', justifyContent: 'space-between', gap: '2cqw' }}>
          {footerOtherParts.map((p, i) => (
            <span key={i} style={{ flex: 1, borderLeft: i === 0 ? undefined : '1px solid rgba(17, 18, 21, 0.25)', paddingLeft: i === 0 ? 0 : '2cqw' }}>
              {p}
            </span>
          ))}
        </span>
      ) : (
        <>
          {inlineEdit ? footerEditableNodes() : footerOtherParts.join(' · ')}
          {showExpStamp && (
            <span
              className="lp-stamp"
              style={{
                display: 'inline-block',
                border: '1.5px dashed #15803D',
                color: '#15803D',
                borderRadius: 2,
                padding: '0.7cqh 1.5cqw',
                // When the chip wraps to its own line it needs real air
                // above it: at 0.8cqh the gap was ~1px and the stamp read
                // as colliding with the Mfg line. 2.2cqh is ~0.5x the
                // footer font size at every label size.
                margin: '2.2cqh 0 0 2cqw',
                fontWeight: 600,
                whiteSpace: 'nowrap',
              }}
            >
              <span title="Computed from the Mfg date + shelf life — edit those in the panel">BEST BEFORE {bestBefore.toUpperCase()}</span>
            </span>
          )}
        </>
      )}
    </div>
  );

  // Colour-block: brand + title live INSIDE the accent band (flow, not
  // absolute) so meta/body below it can never land on the accent with the
  // wrong ink. Same as the Studio's colour-block band.
  const colourBandHead = colourBand ? (
    <div className="lp-band" style={{ background: accent, margin: `calc(${padV} * -1) calc(${padH} * -1) 0`, padding: `${padV} ${padH} 2.5cqh`, flexShrink: 0 }}>
      {brandRow}
      <div style={{ marginTop: '1cqh' }}>{titleOnly}</div>
    </div>
  ) : null;

  const content = (
    <>
      {fragileStrip}
      {colourBand && !isBack ? (
        colourBandHead
      ) : (
        <>
          {/* Brand row — never shrinks away. */}
          {brandRow}
        </>
      )}

      {/* Even vertical spacing: the middle text column is the flex:1
          grower, so ALL slack used to land in the one gap between the
          last text line and the footer (measured on the Kannada honey
          label: brand->title 6.2px, title->meta 2.0px, meta->footer
          37.7px). midColContent interleaves the blocks with flexible
          spacers (components.css .lp-gap, capped at 6cqh) — even gaps
          up to the cap, leftover slack pooled once above the footer.
          The small per-block marginTops stay as minimum gaps, so when
          there is no slack the layout is exactly as before. The
          .lp-midcol > *:not(.lp-gap) flex-shrink: 0 is load-bearing:
          without it the -webkit-box title (automatic minimum size 0)
          SQUASHED to half height with clipped glyphs whenever the
          column overflowed — first tried bare space-evenly, then grid
          align-content, both squashed it — and the distribution
          blinded the body-fit loop. With shrink 0, overflow is
          clipped at the bottom exactly as before and the fit loop
          keeps working. */}
      {retailCompact ? (
        <>
          {/* Compact retail hierarchy: brand/code (above) → title → one
              meta line → full-width barcode → quiet footer. No body,
              stat, care or safety rows, and no fit-loop hiding: the
              proportions are fixed to the label, so card, sheet slot
              and single view render the same design at every zoom. */}
          <div style={{ flex: '1 1 auto', minHeight: 0, marginTop: '2.2cqh', overflow: 'hidden' }}>
            {titleBlock}
          </div>
          {!isBack && (isBarcode || isQr || data.codeValue) && (
            <div style={{ flexShrink: 0, display: 'flex', justifyContent: 'center', marginTop: '2cqh' }}>{codeBlock}</div>
          )}
          {footerLine && renderFooterBlock()}
        </>
      ) : barcodeBottom ? (
        <>
          {/* Barcode-bottom: text up top, full-width barcode at the bottom. */}
          <div ref={middleRef} className="lp-midcol" style={{ flex: '1 1 auto', minHeight: 0, marginTop: '1.5cqh', overflow: 'hidden' }}>{midColContent}</div>
          {renderFooterBlock()}
          {!isBack && (isBarcode || isQr || data.codeValue) && (
            <div style={{ flexShrink: 0, display: 'flex', justifyContent: 'center', marginTop: '1.5cqh' }}>{codeBlock}</div>
          )}
          {qrCta}
        </>
      ) : wide ? (
        <>
          {/* Wide: text left, code right — the middle fills. (The Studio
              used to stack wide labels; the merge uses this side-by-side
              layout everywhere so card and Studio match.) */}
          <div style={{ flex: '1 1 auto', minHeight: 0, display: 'flex', gap: '3cqw', marginTop: '1.5cqh', overflow: 'hidden' }}>
            {/* The fit ref sits on the TEXT column, not the row: the row's
                scrollHeight stays put (the column's overflow:hidden clips
                the text before it reaches the row), so measuring the row
                never sees the overflow. The column is the element whose
                content actually overflows. */}
            <div ref={middleRef} className="lp-midcol" style={{ flex: '1 1 auto', minWidth: 0, minHeight: 0, overflow: 'hidden' }}>{midColContent}</div>
            {!isBack && (isBarcode || isQr || data.codeValue) && (
              <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center' }}>{codeBlock}</div>
            )}
          </div>
          {qrCta}
          {renderFooterBlock()}
        </>
      ) : (
        <>
          {/* Tall/square: text, then a height-capped code row with the footer. */}
          <div ref={middleRef} className="lp-midcol" style={{ flex: '1 1 auto', minHeight: 0, marginTop: '1.5cqh', overflow: 'hidden' }}>{midColContent}</div>
          {/* Tall/square bottom row — it WRAPS: on a narrow label
              (grain-sack card: 63px of content width) the code used to
              squeeze the footer to ~21px, so Mfg wrapped to 8 lines,
              outgrew the row's cap and — align-items flex-end —
              overflowed UPWARD over the title (measured 4.5px overlap).
              Now the code drops to its own line, the footer gets the
              full width (3 lines), and overflow:hidden on the row means
              it can never paint over the title again. The code
              wrapper's marginLeft:auto keeps the code right-aligned on
              its own line, as before. */}
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              gap: '2cqw',
              marginTop: '1.5cqh',
              flexShrink: 0,
              flexWrap: 'wrap',
              maxHeight: '54cqh',
              overflow: 'hidden',
            }}
          >
            <div style={{ minWidth: 0, flex: '1 1 auto' }}>
              {renderFooterBlock(true)}
            </div>
            <div style={{ marginLeft: 'auto', flexShrink: 0, minWidth: 0, maxWidth: '100%' }}>
              {codeBlock}
            </div>
          </div>
          {qrCta}
        </>
      )}
    </>
  );

  // The safe-margin boundary is a screen design guide only — never on
  // paper (print CSS hides .label-margin-boundary). Cards never show it;
  // the hero and the Studio single view do; compact sheet slots don't.
  const showBoundary = data.showMarginBoundary !== false && (variant === 'hero' || (isStudio && !compact));

  // The label itself. In studio mode it fills its parent (the Studio
  // sizes the parent at true scale, 4.6px/mm) — no 92% frame.
  const labelEl = (
    <div
      className="lp-label"
      style={{
        width: '100%',
        height: '100%',
        backgroundColor: '#FFFFFF',
        // Full-bleed pattern (Finish): subtle, never over text/code.
        backgroundImage:
          data.pattern === 'dots'
            ? 'radial-gradient(circle, rgba(17,18,21,0.10) 1px, transparent 1.4px)'
            : data.pattern === 'grid'
              ? 'linear-gradient(rgba(17,18,21,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(17,18,21,0.07) 1px, transparent 1px)'
              : data.pattern === 'diagonal'
                ? 'repeating-linear-gradient(45deg, rgba(17,18,21,0.06) 0 1px, transparent 1px 9cqw)'
                : data.pattern === 'corners'
                  ? 'radial-gradient(circle at 0 0, rgba(17,18,21,0.10) 0 6cqw, transparent 6.5cqw), radial-gradient(circle at 100% 0, rgba(17,18,21,0.10) 0 6cqw, transparent 6.5cqw), radial-gradient(circle at 0 100%, rgba(17,18,21,0.10) 0 6cqw, transparent 6.5cqw), radial-gradient(circle at 100% 100%, rgba(17,18,21,0.10) 0 6cqw, transparent 6.5cqw)'
                  : undefined,
        backgroundSize:
          data.pattern === 'dots' ? '9cqw 9cqw' : data.pattern === 'grid' ? '9cqw 9cqw' : undefined,
        color: ink,
        // Border style (Finish): overrides the stamp dashed edge when set.
        border:
          data.borderStyle === 'thin'
            ? `1.5px solid ${accent}`
            : data.borderStyle === 'double'
              ? `4px double ${accent}`
              : data.borderStyle === 'dashed'
                ? `2px dashed ${accent}`
                : layout === 'stamp'
                  ? `2px dashed ${accent}`
                  : retailCompact
                    ? `1.5px solid ${inkSaver ? '#000000' : 'rgba(17, 18, 21, 0.72)'}`
                    : '1.5px solid rgba(17, 18, 21, 0.14)',
        borderRadius: round ? '50%' : `${radiusCqw}cqw`,
        boxSizing: 'border-box',
        // padV/padH already carry their 16px floors (max(16px, …)):
        // the label's effective padding never computes below 14px,
        // so text can never sit on the label's left edge even if
        // container-query units misbehave.
        padding: round ? 0 : `${padV} ${padH}`,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        position: 'relative',
        fontFamily: isIndic ? langFont : typoFont,
        boxShadow: isStudio ? 'none' : '0 8px 20px rgba(17, 18, 21, 0.10)',
        // Tall-label fill scale for the .lp-gap cap (components.css):
        // the spacers' max-height scales with the type so the gaps stay
        // proportional as the content grows.
        '--lp-fill': effectiveFillScale,
      } as React.CSSProperties}
    >
      {/* Diagonal text watermark (Finish): low opacity, never over code. */}
      {data.watermark && (
        <div
          aria-hidden="true"
          className="lp-mark"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            pointerEvents: 'none',
            transform: 'rotate(-24deg)',
            fontFamily: 'var(--font-mono)',
            fontWeight: 700,
            fontSize: 'clamp(10px, 7cqw, 26px)',
            letterSpacing: '0.18em',
            color: ink,
            opacity: 0.09,
            whiteSpace: 'nowrap',
            zIndex: 1,
          }}
        >
          {data.watermark.toUpperCase()}
        </div>
      )}
      {/* Safe-margin boundary (preview only, never print/PDF). */}
      {showBoundary && (
        <div
          aria-hidden="true"
          className="label-margin-boundary"
          style={{
            position: 'absolute',
            // EQUAL gap on all four sides: a % inset resolves the vertical
            // sides against the label HEIGHT and the horizontal sides
            // against its WIDTH, so on a wide label the left/right gaps
            // were ~2.3x the top/bottom ones (measured 29-31px vs 13px).
            // A single min() length is the same distance on every side:
            // 4% of the label's shorter side.
            inset: 'min(4cqw, 4cqh)',
            border: `1px dashed ${accent}`,
            opacity: 0.45,
            pointerEvents: 'none',
            borderRadius: round ? '50%' : `${radiusCqw}cqw`,
            zIndex: 1,
          }}
        />
      )}
      {/* Content-fit wrapper (Studio single view): the flex column lives
          HERE, not on the root, so a measured contentFit can shrink the
          CONTENT inside the fixed-size label box. Scaling the root or its
          outer wrapper scales box and content together and the overflow
          ratio never changes. The wrapper is sized 100/fit % tall and
          scaled by fit, so its rendered height always equals the label
          box exactly. */}
      <div
        ref={contentRef}
        style={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          height: contentFit !== undefined && contentFit < 1 ? `${100 / contentFit}%` : '100%',
          transform: contentFit !== undefined && contentFit < 1 ? `scale(${contentFit})` : undefined,
          transformOrigin: 'top left',
          minHeight: 0,
        }}
      >
        {round ? (
          // Round label: content inside the inscribed square — 19% inset
          // each side (was 15%) + smaller type, so no text can cross
          // the curved edge even with a wider fallback font.
          <div
            style={{
              position: 'absolute',
              inset: '19%',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              textAlign: 'center',
            }}
          >
            {content}
          </div>
        ) : (
          content
        )}
      </div>
    </div>
  );

  if (isStudio) {
    // Studio: the parent is already the true-size label box (4.6px/mm) —
    // the label fills it exactly. This div is the container-query
    // container the cqw/cqh units resolve against.
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          containerType: 'size',
          position: 'relative',
          flexShrink: 0,
        }}
      >
        {labelEl}
      </div>
    );
  }

  return (
    <>
      {/* px fallbacks for the cqw declarations in this file — rendered
          once by the hero instance (it always exists on the landing
          page), document-wide, so card labels use them too. See
          LP_FALLBACK_CSS above. */}
      {variant === 'hero' && <style>{LP_FALLBACK_CSS}</style>}
      <div
      style={{
        width: '100%',
        height: frameH,
        // FLEX, not grid: a grid auto-row sizes to the (taller) label and
        // the item then centres inside that row — i.e. top-aligned in the
        // zone, so only the label's top showed. Flex centres the label
        // in the container itself.
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxSizing: 'border-box',
        overflow: 'hidden',
        // Card previews sit in a soft recessed frame with a dotted-sheet
        // background, so the whole label reads as one neat card even
        // though it only fills 92% of the frame. The hero keeps a plain
        // frame (its card already carries the chrome).
        ...(variant === 'card'
          ? {
              backgroundColor: 'var(--bg-surface-recessed)',
              backgroundImage:
                'radial-gradient(circle, rgba(17,18,21,0.12) 1px, transparent 1.4px)',
              backgroundSize: '12px 12px',
              border: '1px solid var(--border-hairline)',
              borderRadius: 14,
              boxShadow: 'inset 0 1px 3px rgba(17,18,21,0.06)',
            }
          : {}),
      }}
    >
      {/* CONTAIN at 92% (cards and hero alike — the 8% padding rule):
          the label occupies at most 92% of the frame, centred, whole,
          never cropped. Pure CSS, in the DOM on first paint; no
          ResizeObserver. */}
      <div
        style={{
          width: `min(92%, calc(${frameH * 0.92}px * ${aspect}))`,
          aspectRatio: `${aspect}`,
          containerType: 'size',
          position: 'relative',
          // A flex item's default flex-shrink: 1 would shrink the label
          // back to the zone width. Never shrink.
          flexShrink: 0,
        }}
      >
        {labelEl}
      </div>
      </div>
    </>
  );
};

export default LabelPreview;
