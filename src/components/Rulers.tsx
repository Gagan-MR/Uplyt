import React, { useMemo } from 'react';

/**
 * Live frame rulers — a fixed bottom ruler (frame width) and a fixed left
 * ruler (frame height), in the same tactile style as the old footer ruler
 * (JetBrains Mono, muted ink, hairline ticks).
 *
 * LIVE: ticks and numbers are generated from the current label frame
 * (widthMm × heightMm in millimetres) — landing passes the hero preview's
 * sheet preset, Studio passes its current preset — so they update whenever
 * the template / sheet preset / viewport changes the frame. The exact
 * dimension is also shown as a pill on the bottom ruler.
 *
 * Placement: fixed, z-index 40 (above cards, below modals), always visible
 * while scrolling. Hidden in print (see components.css @media print).
 * The page shell carries padding-left 24 / padding-bottom 26 so content
 * never hides under them, and Studio's sticky export bar sits at
 * bottom: 26 so it rests on top of the bottom ruler instead of under it.
 *
 * The word "RULER" is printed on both rulers in visible text: a page
 * search for "ruler" must find them, and a screenshot must show them
 * at a glance (the old version had no searchable text, 10px muted
 * numbers, and the left numbers were rotated 180° and clipped at the
 * strip's edge — easy to miss entirely).
 */

interface RulersProps {
  widthMm: number;
  heightMm: number;
  /** e.g. 'LABEL 99.1 × 42.3 MM' — shown as a pill on the bottom ruler. */
  label: string;
  /** Display units for the tick numbers (mm default). */
  units?: 'mm' | 'in';
}

const RULER_W = 24; // left ruler width, px
const RULER_H = 26; // bottom ruler height, px

function majorStep(mm: number): number {
  if (mm <= 50) return 10;
  if (mm <= 120) return 20;
  return 50;
}

function useTicks(totalMm: number) {
  return useMemo(() => {
    const major = majorStep(totalMm);
    const minor = major / 2;
    const ticks: { mm: number; pct: number; major: boolean }[] = [];
    for (let mm = 0; mm <= totalMm + 0.001; mm += minor) {
      const rounded = Math.round(mm * 10) / 10;
      ticks.push({
        mm: rounded,
        pct: (rounded / totalMm) * 100,
        major: Math.abs(rounded / major - Math.round(rounded / major)) < 0.001,
      });
    }
    return { ticks, major };
  }, [totalMm]);
}

export const Rulers: React.FC<RulersProps> = ({ widthMm, heightMm, label, units = 'mm' }) => {
  const bottom = useTicks(widthMm);
  const left = useTicks(heightMm);
  const tickLabel = (mm: number): string => (units === 'in' ? `${(mm / 25.4).toFixed(1)}` : `${mm}`);

  return (
    <>
      {/* Left ruler — frame height, vertical. */}
      <div
        className="live-rulers"
        data-testid="live-rulers-left"
        role="img"
        aria-label={`Ruler — frame height ${heightMm} millimetres`}
        style={{
          position: 'fixed',
          left: 0,
          top: 0,
          bottom: RULER_H,
          width: RULER_W,
          background: '#FFFFFF',
          borderRight: '1px solid rgba(17, 18, 21, 0.18)',
          boxShadow: '2px 0 10px rgba(17, 18, 21, 0.10)',
          zIndex: 40,
        }}
      >
        <span
          style={{
            position: 'absolute',
            left: 5,
            top: 10,
            writingMode: 'vertical-rl',
            fontFamily: 'var(--font-mono)',
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: '0.08em',
            lineHeight: 1,
            color: 'var(--ink-secondary)',
          }}
        >
          RULER
        </span>
        {left.ticks.map((t) => (
          <span
            key={tickLabel(t.mm)}
            style={{
              position: 'absolute',
              right: 0,
              top: `${t.pct}%`,
              width: t.major ? 10 : 6,
              height: 1,
              background: 'rgba(17, 18, 21, 0.55)',
            }}
          />
        ))}
        {left.ticks
          .filter((t) => t.major && t.pct > 12 && t.pct < 96)
          .map((t) => (
            <span
              key={`n-${tickLabel(t.mm)}`}
              style={{
                position: 'absolute',
                left: 3,
                top: `${t.pct}%`,
                transform: 'translateY(-50%)',
                writingMode: 'vertical-rl',
                fontFamily: 'var(--font-mono)',
                fontSize: 10,
                lineHeight: 1,
                color: 'var(--ink-muted)',
              }}
            >
              {tickLabel(t.mm)}
            </span>
          ))}
      </div>

      {/* Bottom ruler — frame width, horizontal. */}
      <div
        className="live-rulers"
        data-testid="live-rulers-bottom"
        role="img"
        aria-label={`Ruler — frame width ${widthMm} millimetres`}
        style={{
          position: 'fixed',
          left: RULER_W,
          right: 0,
          bottom: 0,
          height: RULER_H,
          background: '#FFFFFF',
          borderTop: '1px solid rgba(17, 18, 21, 0.18)',
          boxShadow: '0 -2px 10px rgba(17, 18, 21, 0.10)',
          zIndex: 40,
        }}
      >
        <span
          style={{
            position: 'absolute',
            left: 10,
            top: '50%',
            transform: 'translateY(-50%)',
            fontFamily: 'var(--font-mono)',
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: '0.08em',
            color: 'var(--ink-secondary)',
            whiteSpace: 'nowrap',
          }}
        >
          RULER · {units === 'in' ? 'IN' : 'MM'}
        </span>
        {bottom.ticks.map((t) => (
          <span
            key={tickLabel(t.mm)}
            style={{
              position: 'absolute',
              left: `${t.pct}%`,
              bottom: 0,
              width: 1,
              height: t.major ? 10 : 6,
              background: 'rgba(17, 18, 21, 0.45)',
            }}
          />
        ))}
        {bottom.ticks
          .filter((t) => t.major && t.pct > 6 && t.pct < 96)
          .map((t) => (
            <span
              key={`n-${tickLabel(t.mm)}`}
              style={{
                position: 'absolute',
                left: `${t.pct}%`,
                top: 2,
                transform: 'translateX(-50%)',
                fontFamily: 'var(--font-mono)',
                fontSize: 10,
                lineHeight: 1,
                color: 'var(--ink-muted)',
              }}
            >
              {tickLabel(t.mm)}
            </span>
          ))}
        <span
          style={{
            position: 'absolute',
            right: 8,
            top: '50%',
            transform: 'translateY(-50%)',
            fontFamily: 'var(--font-mono)',
            fontSize: 11,
            fontWeight: 600,
            color: 'var(--ink-secondary)',
            background: 'var(--bg-surface-recessed)',
            padding: '3px 8px',
            borderRadius: 999,
            whiteSpace: 'nowrap',
          }}
        >
          {label}
        </span>
      </div>
    </>
  );
};

export default Rulers;
