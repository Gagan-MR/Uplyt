import React from 'react';
import { SAFETY_ICONS, SAFETY_ICON_IDS } from '../engine/labelExtras';

/**
 * Safety icons — Uplyt's own minimal line art (24×24, stroke currentColor).
 * No emoji, no copied icon-font assets. Veg / Non-Veg reuse the FSSAI
 * mark geometry (square + circle / triangle); the rest are simple line
 * drawings: scissors, flame, clock, tub, bleach cross, dry-flat square,
 * dryer cross, allergen triangle, heart-hands, leaf, check-circle,
 * recycle triangle.
 */

const S = (props: React.SVGProps<SVGSVGElement>) => (
  <svg
    viewBox="0 0 24 24"
    width="100%"
    height="100%"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.8}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    {...props}
  />
);

function VegIcon() {
  return (
    <span style={{ display: 'inline-grid', placeItems: 'center', width: '100%', height: '100%', border: '1.8px solid currentColor', boxSizing: 'border-box' }}>
      <span style={{ width: '55%', height: '55%', borderRadius: '50%', background: 'currentColor' }} />
    </span>
  );
}

function NonVegIcon() {
  return (
    <span style={{ display: 'inline-grid', placeItems: 'center', width: '100%', height: '100%', border: '1.8px solid currentColor', boxSizing: 'border-box' }}>
      <span style={{ width: '58%', height: '58%', background: 'currentColor', clipPath: 'polygon(50% 0, 100% 100%, 0 100%)' }} />
    </span>
  );
}

const PATHS: Record<string, React.ReactNode> = {
  trim: (
    <S>
      <circle cx="6" cy="6" r="2.4" />
      <circle cx="6" cy="18" r="2.4" />
      <path d="M8.2 7.6 20 19" />
      <path d="M8.2 16.4 20 5" />
    </S>
  ),
  'flame-safe': (
    <S>
      <path d="M12 3.5c1 2.5 4.5 4.5 4.5 8.5a4.5 4.5 0 0 1-9 0c0-1.8.8-3.2 1.8-4.4.3 1 .9 1.7 1.7 2.1.2-2.3.5-4.3 1-6.2Z" />
    </S>
  ),
  'max-4h': (
    <S>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7v5l3.5 2" />
    </S>
  ),
  'hand-wash': (
    <S>
      <path d="M4 12h16v2a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6v-2Z" />
      <path d="M8 12V6.5M12 12V4.5M16 12V7" />
    </S>
  ),
  'no-bleach': (
    <S>
      <path d="M9 3h6l1 4h2l-1.5 14h-9L6 7h2l1-4Z" />
      <path d="M5 5l14 14" />
    </S>
  ),
  'dry-flat': (
    <S>
      <rect x="4" y="7" width="16" height="10" rx="1" />
      <path d="M4 12h16" />
    </S>
  ),
  'no-dryer': (
    <S>
      <rect x="4" y="5" width="16" height="14" rx="2" />
      <circle cx="12" cy="12" r="3.5" />
      <path d="M5 5l14 14" />
    </S>
  ),
  allergen: (
    <S>
      <path d="M12 4 21 20H3L12 4Z" />
      <path d="M12 10v4.5" />
      <circle cx="12" cy="17.2" r="0.4" fill="currentColor" />
    </S>
  ),
  handmade: (
    <S>
      <path d="M12 20.5S4 15.5 4 10a4.2 4.2 0 0 1 8-1.6A4.2 4.2 0 0 1 20 10c0 5.5-8 10.5-8 10.5Z" />
      <path d="M12 8.5v6M9.5 11h5" />
    </S>
  ),
  plant: (
    <S>
      <path d="M12 21v-8" />
      <path d="M12 13c0-4-3-6.5-7-6.5 0 4.5 3 6.5 7 6.5Z" />
      <path d="M12 11c0-3.5 2.5-5.5 6-5.5 0 4-2.5 5.5-6 5.5Z" />
    </S>
  ),
  'cruelty-free': (
    <S>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8 12.5l2.5 2.5L16 9.5" />
    </S>
  ),
  recycle: (
    <S>
      <path d="M7 8l-2.5 4L7 16M7 8h6l2 3.5M17 16l2.5-4L17 8M17 16H9" />
      <path d="M12 4.5 14 8h-4l2-3.5Z" />
    </S>
  ),
};

export const SafetyIcon: React.FC<{ id: string; size?: number; color?: string }> = ({
  id,
  size = 20,
  color,
}) => {
  const style: React.CSSProperties = {
    width: size,
    height: size,
    aspectRatio: '1 / 1',
    flexShrink: 0,
    display: 'inline-block',
    color: color || 'currentColor',
  };
  if (id === 'veg') return <span style={style}><VegIcon /></span>;
  if (id === 'non-veg') return <span style={style}><NonVegIcon /></span>;
  return <span style={style}>{PATHS[id] || null}</span>;
};

/** The icon row rendered on a label (preview + Studio) — sharp, in the
 * label's accent colour, true circles/squares with aspect-ratio 1/1. */
export const SafetyIconRow: React.FC<{ ids: string[]; color: string; size?: number }> = ({
  ids,
  color,
  size = 18,
}) => {
  const shown = ids.filter((id) => SAFETY_ICON_IDS.includes(id)).slice(0, 4);
  if (shown.length === 0) return null;
  return (
    <div
      style={{
        display: 'flex',
        gap: 8,
        alignItems: 'center',
        flexWrap: 'wrap',
        marginTop: 6,
        color,
      }}
      aria-label={`Safety icons: ${shown.map((id) => SAFETY_ICONS.find((i) => i.id === id)?.label).join(', ')}`}
    >
      {shown.map((id) => (
        <span key={id} title={SAFETY_ICONS.find((i) => i.id === id)?.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <SafetyIcon id={id} size={size} />
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 8, fontWeight: 600, letterSpacing: '0.04em', color }}>
            {SAFETY_ICONS.find((i) => i.id === id)?.label.toUpperCase()}
          </span>
        </span>
      ))}
    </div>
  );
};

export default SafetyIcon;
