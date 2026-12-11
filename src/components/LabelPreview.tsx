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
 * Sized at the label's real aspect ratio so a template card shows what
 * the printed label will actually look like.
 */

interface LabelPreviewProps {
  data: LabelData;
  preset: SheetPreset;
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

function FssaiMark({ data, size }: { data: LabelData; size: string }) {
  if (data.dietaryMark === 'none') return null;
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
        border: `1.5px solid ${color}`,
        display: 'inline-grid',
        placeItems: 'center',
        flexShrink: 0,
        boxSizing: 'border-box',
      }}
    >
      {data.dietaryMark === 'veg' ? (
        <span
          style={{
            width: '55%',
            height: '55%',
            borderRadius: '50%',
            background: color,
          }}
        />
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
function CssBarcode({ value, ink, height }: { value: string; ink: string; height: string }) {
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
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', alignItems: 'stretch' }}>
      <div style={{ display: 'flex', height, alignItems: 'stretch', overflow: 'hidden' }}>
        {bars.map((b, i) => (
          <span
            key={i}
            style={{
              flexGrow: b.w,
              flexShrink: 1,
              flexBasis: 0,
              background: b.black ? ink : 'transparent',
            }}
          />
        ))}
      </div>
      <div
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: '2.6cqw',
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
    // Timing patterns (row 6 / col 6, outside finders)
    for (let i = 8; i < N - 8; i++) {
      grid[6][i] = i % 2 === 0;
      grid[i][6] = i % 2 === 0;
    }
    // Finder squares: 7×7 ring + solid 3×3 centre
    const drawFinder = (r0: number, c0: number) => {
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < 7; c++) {
          const edge = r === 0 || r === 6 || c === 0 || c === 6;
          const centre = r >= 2 && r <= 4 && c >= 2 && c <= 4;
          grid[r0 + r][c0 + c] = edge || centre;
        }
      }
      // Separator: one white ring around the finder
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
    // Clear anything the random fill left inside finder zones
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

export const LabelPreview: React.FC<LabelPreviewProps> = ({ data, preset }) => {
  const w = preset.labelWidthMm;
  const h = preset.labelHeightMm;
  const aspect = w / h;
  const ink = data.monochromeThermal ? '#000000' : data.textColor || '#111215';
  const accent = data.monochromeThermal ? '#000000' : data.accentColor || '#FF4D00';
  const mfgFormatted = formatDisplayDate(data.mfgDate);
  const bestBefore = computeBestBefore(data.mfgDate, data.shelfLifeMonths);

  const metaLine = [data.subtitle, data.netWeight ? `Net: ${data.netWeight}` : '', data.mrp ? `MRP Rs. ${data.mrp}` : '']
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

  // Body only has room on labels that are not very short/wide.
  const showBody = h / w >= 0.45 && Boolean(data.bodyText);
  const isQr = data.codeType.startsWith('qr-');
  const isBarcode = data.codeType === 'code128' || data.codeType === 'ean13';
  const qrPayload = isQr ? buildSmartQrPayload(data) : '';
  // Round labels (60mm lid, Avery 22807) are circles; others use their corner radius.
  const radiusPct = Math.min(50, (preset.cornerRadiusMm / Math.min(w, h)) * 100);

  return (
    <div
      style={{
        width: '100%',
        maxWidth: `${Math.round(220 * aspect)}px`,
        aspectRatio: `${w} / ${h}`,
        margin: '0 auto',
        containerType: 'inline-size',
      }}
    >
      <div
        style={{
          width: '100%',
          height: '100%',
          background: '#FFFFFF',
          color: ink,
          border: '1.5px solid rgba(17, 18, 21, 0.14)',
          borderRadius: `${radiusPct}%`,
          boxSizing: 'border-box',
          padding: '5%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          overflow: 'hidden',
          fontFamily: 'var(--font-sans)',
          boxShadow: '0 6px 18px rgba(17, 18, 21, 0.06)',
        }}
      >
        <div style={{ minHeight: 0, overflow: 'hidden' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '2cqw' }}>
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '3.1cqw',
                fontWeight: 600,
                letterSpacing: '0.05em',
                color: accent,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {data.brandName.toUpperCase()}
            </span>
            <FssaiMark data={data} size="4.5cqw" />
          </div>
          <div
            style={{
              fontWeight: 600,
              fontSize: '4.4cqw',
              lineHeight: 1.2,
              marginTop: '1.5cqw',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
              overflowWrap: 'anywhere',
            }}
          >
            {data.title}
          </div>
          {metaLine && (
            <div
              style={{
                fontSize: '3cqw',
                color: 'var(--ink-secondary)',
                marginTop: '1cqw',
                lineHeight: 1.3,
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
                overflowWrap: 'anywhere',
              }}
            >
              {metaLine}
            </div>
          )}
          {showBody && (
            <div
              style={{
                fontSize: '3cqw',
                lineHeight: 1.4,
                marginTop: '2cqw',
                color: 'var(--ink-primary)',
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
                overflowWrap: 'anywhere',
              }}
            >
              {data.bodyText.replace(/\n/g, ' ')}
            </div>
          )}
        </div>
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: '2cqw',
            marginTop: '2cqw',
            flexShrink: 0,
          }}
        >
          <div
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: '2.6cqw',
              fontWeight: 500,
              lineHeight: 1.35,
              minWidth: 0,
              overflowWrap: 'anywhere',
            }}
          >
            {footerLine}
          </div>
          {isBarcode && data.codeValue && (
            <div style={{ width: '42cqw', flexShrink: 0 }}>
              <CssBarcode value={data.codeValue} ink={ink} height="9cqw" />
            </div>
          )}
          {isQr && <CssQr payload={qrPayload} ink={ink} size="24cqw" />}
          {!isBarcode && !isQr && data.codeValue && (
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: '2.6cqw', color: 'var(--ink-secondary)', flexShrink: 0 }}>
              {data.codeValue}
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

export default LabelPreview;
