import React, { useMemo } from 'react';
import {
  LabelData,
  SheetPreset,
  computeBestBefore,
  formatDisplayDate,
} from '../engine/sheetPresets';
import { buildSmartQrPayload } from '../engine/barcodeVector';

/**
 * Miniature label preview — pure CSS/divs, no images, no network.
 * Mirrors StudioWorkspace.renderLabelCard field order:
 * brand + FSSAI mark → title → subtitle / Net / MRP → body → footer + code.
 *
 * SIZING (learned from live screenshots — do not reintroduce JS measuring):
 * - The label is sized with PURE CSS, no ResizeObserver: the label is in
 *   the DOM on first paint. (The old RO-gated render left empty frames
 *   whenever the observer callback had not fired yet — reproduced at
 *   1440/1600px, and the live browser saw the same empty hero.)
 * - Template CARDS use COVER: the label is scaled up to fill the frame
 *   (width = max(zone width, frameH × aspect)) and the zone centre-crops
 *   the overflow, so there are no empty bands — tall labels fill the
 *   width, wide labels fill the height. Cover content is a centred
 *   stacked column with text capped at 300px wide, so the crop cannot
 *   slice a line at an edge. (The earlier "label is the frame" contain
 *   sizing left tall labels at 41% width — live-checked FAIL.)
 * - HERO and ROUND labels use CONTAIN (width = min(zone width,
 *   frameH × aspect)): hero passed live, and a circle must stay whole.
 * - Fonts use clamp() over container-query units, so text stays legible
 *   even on narrow labels — never 5–6px type.
 * - The code block (QR / barcode) is sized against label HEIGHT (cqh),
 *   never width alone: a 24cqw QR on a 99×42mm label ate 56% of the
 *   label height and the flex column then shrank the title to zero.
 *   That was the first hero empty-middle bug.
 * - Wide labels (aspect >= 1.4) use a side-by-side layout in the HERO:
 *   text left, code right, footer full-width at the bottom — the middle
 *   fills. Cards use the centred stacked layout instead (see COVER).
 * - Tall labels stack: title/meta/body, then a height-capped code row.
 * - ROUND labels (60mm lid): content lives in an absolutely positioned
 *   inset box (19% each side — inside the inscribed square), with
 *   smaller type, so no text can cross the curved edge even with a
 *   wider fallback font. Rectangular labels keep the normal 4cqw padding.
 * - Hero body clamp is 4 lines (the 2-line clamp cut Soy's 2nd bullet
 *   mid-sentence, hidden behind the QR); card body clamp stays 2.
 */

interface LabelPreviewProps {
  data: LabelData;
  preset: SheetPreset;
  /** 'card' = 200px frame for template grids. 'hero' = taller, roomier frame. */
  variant?: 'card' | 'hero';
  /** Frame height in px. Defaults: card 200, hero 264. */
  frameHeight?: number;
}

/** FNV-1a hash — deterministic, so the same code always draws the same bars. */
function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Seeded PRNG (mulberry32) — deterministic per payload. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clampLines = (n: number): React.CSSProperties => ({
  display: '-webkit-box',
  WebkitLineClamp: n,
  WebkitBoxOrient: 'vertical',
  overflow: 'hidden',
  overflowWrap: 'anywhere',
});

function FssaiMark({ data, size }: { data: LabelData; size: string }) {
  // Undefined means "no mark" — only render when a mark is explicitly set.
  if (!data.dietaryMark || data.dietaryMark === 'none') return null;
  const color =
    data.monochromeThermal
      ? '#000000'
      : data.dietaryMark === 'veg'
        ? '#15803D'
        : '#9A3412';
  return (
    <span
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

/** CSS barcode stripes: alternating black bars, widths 1–3 units, seeded by the code. */
function CssBarcode({ value, ink, height, width }: { value: string; ink: string; height: string; width: string }) {
  const bars = useMemo(() => {
    const rand = mulberry32(hashString(value || 'UPLYT-001'));
    const out: { w: number; black: boolean }[] = [];
    let black = true;
    for (let i = 0; i < 48; i++) {
      out.push({ w: 1 + Math.floor(rand() * 3), black });
      black = !black;
    }
    return out;
  }, [value]);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', width }}>
      <div style={{ display: 'flex', height, alignItems: 'stretch', overflow: 'hidden' }}>
        {bars.map((b, i) => (
          <span
            key={i}
            style={{ flexGrow: b.w, flexShrink: 1, flexBasis: 0, background: b.black ? ink : 'transparent' }}
          />
        ))}
      </div>
      <div
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: 'clamp(6px, 2.6cqw, 10px)',
          lineHeight: 1.2,
          textAlign: 'center',
          color: ink,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {value}
      </div>
    </div>
  );
}

/** QR-style 21×21 grid: real finder squares in 3 corners, timing patterns, seeded modules. */
function CssQr({ payload, ink, size }: { payload: string; ink: string; size: string }) {
  const modules = useMemo(() => {
    const rand = mulberry32(hashString(payload || 'https://uplyt.pages.dev'));
    const N = 21;
    const grid: boolean[][] = Array.from({ length: N }, () => Array.from({ length: N }, () => rand() < 0.45));
    const inFinder = (r: number, c: number) =>
      (r < 8 && c < 8) || (r < 8 && c >= N - 8) || (r >= N - 8 && c < 8);
    for (let i = 8; i < N - 8; i++) {
      grid[6][i] = i % 2 === 0;
      grid[i][6] = i % 2 === 0;
    }
    const drawFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const edge = r === 0 || r === 6 || c === 0 || c === 6;
          const centre = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[r0 + r][c0 + c] = edge || centre;
        }
      }
      for (let i = -1; i <= 7; i++) {
        if (r0 + 7 < N && c0 + i >= 0 && c0 + i < N) grid[r0 + 7][c0 + i] = false;
        if (c0 + 7 < N && r0 + i >= 0 && r0 + i < N) grid[r0 + i][c0 + 7] = false;
        if (r0 - 1 >= 0 && c0 + i >= 0 && c0 + i < N) grid[r0 - 1][c0 + i] = false;
        if (c0 - 1 >= 0 && r0 + i >= 0 && r0 + i < N) grid[r0 + i][c0 - 1] = false;
      }
    };
    drawFinder(0, 0);
    drawFinder(0, N - 7);
    drawFinder(N - 7, 0);
    for (let r = 0; r < N; r++) {
      for (let c = 0; c < N; c++) {
        if (inFinder(r, c)) {
          const inRing = (r0: number, c0: number) => r >= r0 && r < r0 + 7 && c >= c0 && c < c0 + 7;
          if (!inRing(0, 0) && !inRing(0, N - 7) && !inRing(N - 7, 0)) grid[r][c] = false;
        }
      }
    }
    return grid;
  }, [payload]);
  return (
    <div
      role="img"
      aria-label="QR code preview"
      style={{
        width: size,
        height: size,
        display: 'grid',
        gridTemplateColumns: 'repeat(21, 1fr)',
        gridTemplateRows: 'repeat(21, 1fr)',
        flexShrink: 0,
      }}
    >
      {modules.flatMap((row, r) =>
        row.map((on, c) => (
          <span key={`${r}-${c}`} style={{ background: on ? ink : 'transparent' }} />
        )),
      )}
    </div>
  );
}

export const LabelPreview: React.FC<LabelPreviewProps> = ({ data, preset, variant = 'card', frameHeight }) => {
  const w = preset.labelWidthMm;
  const h = preset.labelHeightMm;
  const aspect = w / h;
  const frameH = frameHeight ?? (variant === 'hero' ? 264 : 200);
  const ink = data.monochromeThermal ? '#000000' : data.textColor || '#111215';
  const accent = data.monochromeThermal ? '#000000' : data.accentColor || '#FF4D00';
  const mfgFormatted = formatDisplayDate(data.mfgDate);
  const bestBefore = computeBestBefore(data.mfgDate, data.shelfLifeMonths);

  // Meta line: drop the Net part when the subtitle already states the
  // same weight (e.g. subtitle "Homestyle · 250g" + Net "250g" printed
  // "250g" twice and made the line needlessly long on round labels).
  const netPart =
    data.netWeight && !(data.subtitle || '').includes(data.netWeight) ? `Net: ${data.netWeight}` : '';
  const metaLine = [data.subtitle, netPart, data.mrp ? `MRP Rs. ${data.mrp}` : '']
    .filter(Boolean)
    .join(' · ');
  const footerParts = [
    mfgFormatted ? `Mfg: ${mfgFormatted}` : '',
    bestBefore ? `Exp: ${bestBefore}` : '',
    data.fssaiNumber ? `FSSAI: ${data.fssaiNumber}` : '',
    data.serialNumber ? `Serial: ${data.serialNumber}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const footerLine = footerParts || data.footerNote;

  const isQr = data.codeType.startsWith('qr-');
  const isBarcode = data.codeType === 'code128' || data.codeType === 'ean13';
  const qrPayload = isQr ? buildSmartQrPayload(data) : '';
  // Wide labels get the side-by-side layout (code beside the text);
  // tall/square labels stack the code under the text.
  const wide = aspect >= 1.4;
  // Body shows when the label is tall enough to hold it, or in the hero
  // where the frame is roomier and the side-by-side layout leaves room.
  const showBody = Boolean(data.bodyText) && (h / w >= 0.45 || variant === 'hero');
  const bodyClamp = variant === 'hero' ? 4 : 2;
  // Round when the corner radius is (nearly) half the short side — a circle.
  const round = preset.cornerRadiusMm >= Math.min(w, h) / 2 - 0.01;
  const radiusPct = Math.min(50, (preset.cornerRadiusMm / Math.min(w, h)) * 100);

  // COVER mode (template cards only — hero keeps contain, it passed live):
  // the preview must FILL its frame like a PressGrid thumbnail. The label
  // is scaled UP to cover the zone (width = max(zone width, frameH×aspect))
  // and the zone crops the overflow — no empty bands left or right, above
  // or below. Because the crop eats the label's edges, cover content is a
  // CENTRED stacked column whose text blocks are capped at 300px wide:
  // the visible window is always >=300px wide, so centred text survives
  // the crop instead of being sliced at an edge. Round labels are the one
  // exception: a circle must stay whole, so they keep contain sizing and
  // get a deeper inset + smaller type instead (see below).
  const cover = variant === 'card' && !round;
  // Round labels get smaller type so every line fits the inscribed square
  // even with a wider fallback font (live browsers don't always load Inter).
  const brandSize = round ? 'clamp(7px, 3cqw, 11px)' : 'clamp(8px, 3.4cqw, 14px)';
  const titleSize = round ? 'clamp(9px, 4.5cqw, 14px)' : 'clamp(10px, 5cqw, 20px)';
  const metaSize = round ? 'clamp(7px, 3cqw, 10px)' : 'clamp(8px, 3.4cqw, 13px)';
  const bodySize = round ? 'clamp(7px, 3cqw, 10px)' : 'clamp(8px, 3.2cqw, 12px)';
  const footerSize = round ? 'clamp(6px, 2.6cqw, 9px)' : 'clamp(7px, 3cqw, 11px)';
  // In cover/round modes the brand must WRAP (2 lines), never ellipsis:
  // "EXPRESS DISPATCH · PREPAID" truncated to "EXPRESS DISPATCH · PR…"
  // at the old 132px label width.
  const brandWrap = cover || round;

  // --- Pinterest layout styles (V1.1) -------------------------------------
  // System fonts only — Georgia for serif, a cursive fallback for script.
  // No new webfonts: Inter + JetBrains Mono stay the UI fonts.
  const layout = data.layoutStyle || 'standard';
  const serifFont = "Georgia, 'Times New Roman', serif";
  const scriptFont = "'Brush Script MT', 'Segoe Script', 'Comic Sans MS', cursive";
  const titleFont =
    layout === 'script-rules' || layout === 'qr-script'
      ? scriptFont
      : layout === 'centred-serif'
        ? serifFont
        : 'var(--font-sans)';
  const titleSpacing = layout === 'centred-serif' ? '0.12em' : layout === 'script-rules' ? '0.01em' : undefined;
  const centreAll = layout === 'centred-serif';
  const ruled = layout === 'ruled-grid' || layout === 'script-rules';
  const showStat = (layout === 'ruled-grid' || layout === 'stamp') && Boolean(data.statValue);
  const colourBand = layout === 'colour-block' && !cover && !round;
  const hairline: React.CSSProperties = ruled
    ? { borderTop: '1px solid rgba(17, 18, 21, 0.35)', paddingTop: '1cqh' }
    : {};
  const lightTitle = colourBand; // brand + title sit on the accent band

  const titleOnly = (
    <div style={{ fontFamily: titleFont, letterSpacing: titleSpacing, color: lightTitle ? '#FFFFFF' : undefined, fontWeight: 600, fontSize: titleSize, lineHeight: 1.2, textAlign: centreAll || cover ? 'center' : undefined, ...clampLines(2) }}>
      {data.title}
    </div>
  );

  const metaStatBody = (
    <>
      {metaLine && (
        <div style={{ fontSize: metaSize, color: 'var(--ink-secondary)', lineHeight: 1.3, marginTop: '0.8cqh', textAlign: centreAll || cover ? 'center' : undefined, ...hairline, ...clampLines(2) }}>
          {metaLine}
        </div>
      )}
      {showStat && (
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '2cqw', marginTop: '1.2cqh', justifyContent: centreAll || cover ? 'center' : undefined, ...hairline }}>
          <span style={{ fontSize: 'clamp(18px, 10cqw, 34px)', fontWeight: 700, lineHeight: 1, color: accent }}>{data.statValue}</span>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: metaSize, letterSpacing: '0.08em', color: 'var(--ink-secondary)' }}>{data.statLabel}</span>
        </div>
      )}
      {showBody && (
        <div style={{ fontSize: bodySize, lineHeight: 1.4, marginTop: '1.2cqh', color: 'var(--ink-primary)', textAlign: centreAll || cover ? 'center' : undefined, ...hairline, ...clampLines(bodyClamp) }}>
          {data.bodyText.replace(/\n/g, ' ')}
        </div>
      )}
    </>
  );

  const titleBlock = (
    <>
      {titleOnly}
      {metaStatBody}
    </>
  );

  const codeBlock = (
    <>
      {isBarcode && data.codeValue && (
        <CssBarcode value={data.codeValue} ink={ink} height={cover ? 'min(8cqw, 10cqh)' : 'min(10cqw, 13cqh)'} width={cover ? 'min(42cqw, 200px)' : wide ? 'min(40cqw, 60cqh)' : '42cqw'} />
      )}
      {isQr && <CssQr payload={qrPayload} ink={ink} size={cover ? 'min(18cqw, 56px)' : wide ? 'min(26cqw, 46cqh)' : 'min(24cqw, 30cqh)'} />}
      {!isBarcode && !isQr && data.codeValue && (
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 'clamp(7px, 2.8cqw, 11px)', color: 'var(--ink-secondary)', flexShrink: 0 }}>
          {data.codeValue}
        </span>
      )}
    </>
  );

  const brandRow = (
    <div style={{ display: 'flex', justifyContent: centreAll || cover ? 'center' : 'space-between', alignItems: 'center', gap: '2cqw', flexShrink: 0 }}>
      <span
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: brandSize,
          fontWeight: 600,
          letterSpacing: '0.05em',
          color: lightTitle ? '#FFFFFF' : accent,
          textAlign: centreAll || cover ? 'center' : undefined,
          ...(brandWrap
            ? { ...clampLines(2) }
            : { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }),
        }}
      >
        {data.brandName.toUpperCase()}
      </span>
      <FssaiMark data={data} size="clamp(10px, 5cqw, 16px)" />
    </div>
  );

  // FRAGILE strip — icon-shipping style: black handling strip above the brand.
  const fragileStrip =
    layout === 'icon-shipping' ? (
      <div
        style={{
          background: '#111215',
          color: '#FFFFFF',
          fontFamily: 'var(--font-mono)',
          fontSize: 'clamp(8px, 3.4cqw, 13px)',
          fontWeight: 600,
          letterSpacing: '0.06em',
          textAlign: 'center',
          padding: '1.2cqh 2cqw',
          flexShrink: 0,
          overflow: 'hidden',
          whiteSpace: 'nowrap',
          textOverflow: 'ellipsis',
        }}
      >
        FRAGILE · THIS SIDE UP ↑↑
      </div>
    ) : null;

  const footerPartsSplit = footerLine.split('·').map((p) => p.trim()).filter(Boolean);
  const footerBlock = (
    <div
      style={{
        fontFamily: 'var(--font-mono)',
        fontSize: footerSize,
        fontWeight: 500,
        lineHeight: 1.35,
        marginTop: '1.5cqh',
        flexShrink: 0,
        overflowWrap: 'anywhere',
        textAlign: centreAll || cover ? 'center' : undefined,
      }}
    >
      {centreAll && footerPartsSplit.length === 3 ? (
        // Centred-serif footer: three columns, like the candle label's
        // "120G / SOY WAX / 20 HOURS" footer row.
        <span style={{ display: 'flex', justifyContent: 'space-between', gap: '2cqw' }}>
          {footerPartsSplit.map((p, i) => (
            <span key={i} style={{ flex: 1, borderLeft: i === 0 ? undefined : '1px solid rgba(17, 18, 21, 0.25)', paddingLeft: i === 0 ? 0 : '2cqw' }}>
              {p}
            </span>
          ))}
        </span>
      ) : (
        footerLine
      )}
    </div>
  );

  // Colour-block: brand + title live INSIDE the accent band (flow, not
  // absolute) so meta/body below it can never land on the accent with the
  // wrong ink. Band only in non-cover mode; cards keep the accent brand.
  const colourBandHead = colourBand ? (
    <div style={{ background: accent, margin: '-4cqw -4.5cqw 0', padding: '4cqw 4.5cqw 2.5cqh', flexShrink: 0 }}>
      {brandRow}
      <div style={{ marginTop: '1cqh' }}>{titleOnly}</div>
    </div>
  ) : null;

  const content = cover ? (
    // COVER: centred stacked column, text capped at 300px so the centre
    // crop can never slice a line. Content clusters in the middle of the
    // (taller) label, which is exactly the band the zone shows.
    <>
      {fragileStrip}
      {brandRow}
      <div style={{ flex: '0 0 auto', minHeight: 0, marginTop: '1.5cqh', overflow: 'hidden', maxWidth: 300, marginLeft: 'auto', marginRight: 'auto', width: '100%' }}>{titleBlock}</div>
      {footerBlock}
      {(isBarcode || isQr || data.codeValue) && (
        <div style={{ flexShrink: 0, display: 'flex', justifyContent: 'center', marginTop: '1.5cqh' }}>{codeBlock}</div>
      )}
    </>
  ) : (
    <>
      {fragileStrip}
      {colourBand ? (
        colourBandHead
      ) : (
        <>
          {/* Brand row — never shrinks away. */}
          {brandRow}
        </>
      )}

      {wide ? (
        <>
          {/* Wide: text left, code right — the middle fills. */}
          <div style={{ flex: '1 1 auto', minHeight: 0, display: 'flex', gap: '3cqw', marginTop: '1.5cqh', overflow: 'hidden' }}>
            <div style={{ flex: '1 1 auto', minWidth: 0, minHeight: 0, overflow: 'hidden' }}>{colourBand ? metaStatBody : titleBlock}</div>
            {(isBarcode || isQr || data.codeValue) && (
              <div style={{ flexShrink: 0, display: 'flex', alignItems: 'center' }}>{codeBlock}</div>
            )}
          </div>
          {footerBlock}
        </>
      ) : (
        <>
          {/* Tall/square: text, then a height-capped code row with the footer. */}
          <div style={{ flex: '1 1 auto', minHeight: 0, marginTop: '1.5cqh', overflow: 'hidden' }}>{colourBand ? metaStatBody : titleBlock}</div>
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-end',
              justifyContent: 'space-between',
              gap: '2cqw',
              marginTop: '1.5cqh',
              flexShrink: 0,
              maxHeight: '42cqh',
            }}
          >
            <div style={{ fontFamily: 'var(--font-mono)', fontSize: footerSize, fontWeight: 500, lineHeight: 1.35, minWidth: 0, overflowWrap: 'anywhere' }}>
              {footerLine}
            </div>
            {codeBlock}
          </div>
        </>
      )}
    </>
  );

  return (
    <div
      style={{
        width: '100%',
        height: frameH,
        // FLEX, not grid: a grid auto-row sizes to the (taller) label and
        // the item then centres inside that 488px row — i.e. top-aligned
        // in the 200px zone, so only the label's top showed. Flex centres
        // an oversized item in the container itself, overflowing equally
        // top and bottom — the centre crop the cover mode needs.
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxSizing: 'border-box',
        // Cover mode crops the label to the zone — the zone must clip it.
        overflow: 'hidden',
      }}
    >
      {/* Card (non-round): COVER — width = max(zone width, frameH × aspect),
          so the label always fills the frame; the zone centre-crops the
          overflow. Hero + round labels keep CONTAIN (min) — hero passed
          live, and a circle must stay whole. Pure CSS, in the DOM on
          first paint; no ResizeObserver. */}
      <div
        style={{
          width: cover ? `max(100%, calc(${frameH}px * ${aspect}))` : `min(100%, calc(${frameH}px * ${aspect}))`,
          aspectRatio: `${aspect}`,
          containerType: 'size',
          position: 'relative',
          // Cover labels are WIDER than the zone (wide labels) — a flex
          // item's default flex-shrink: 1 would shrink them back to the
          // zone width, silently undoing the cover. Never shrink.
          flexShrink: 0,
        }}
      >
        <div
          style={{
            width: '100%',
            height: '100%',
            background: '#FFFFFF',
            color: ink,
            // Stamp style: perforated dashed edge instead of a hairline.
            border: layout === 'stamp' ? '2px dashed rgba(17, 18, 21, 0.55)' : '1.5px solid rgba(17, 18, 21, 0.14)',
            borderRadius: `${radiusPct}%`,
            boxSizing: 'border-box',
            padding: round ? 0 : '4cqw 4.5cqw',
            display: 'flex',
            flexDirection: 'column',
            // Cover: content clusters in the middle — the band the zone
            // actually shows. Non-cover keeps the spread layout.
            justifyContent: cover ? 'center' : undefined,
            overflow: 'hidden',
            position: 'relative',
            fontFamily: 'var(--font-sans)',
            boxShadow: '0 8px 20px rgba(17, 18, 21, 0.10)',
          }}
        >
          <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0, justifyContent: cover ? 'center' : undefined }}>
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
      </div>
    </div>
  );
};

export default LabelPreview;
