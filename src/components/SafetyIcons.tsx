import React from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Ban,
  Clock,
  Droplets,
  Flame,
  FlaskConical,
  Heart,
  Leaf,
  Recycle,
  Scissors,
  Square,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { SAFETY_ICONS, SAFETY_ICON_IDS } from '../engine/labelExtras';

/**
 * Safety icons — lucide-react line icons (24×24, stroke currentColor,
 * strokeWidth 1.8 to match the old hand-drawn line weight). Veg / Non-Veg
 * stay hand-drawn: they are the FSSAI regulatory marks (square + circle /
 * triangle), not icons, and must not be replaced.
 */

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

const ICONS: Record<string, LucideIcon> = {
  trim: Scissors,
  'flame-safe': Flame,
  'max-4h': Clock,
  'hand-wash': Droplets,
  'no-bleach': FlaskConical,
  'dry-flat': Square,
  'no-dryer': Ban,
  allergen: AlertTriangle,
  handmade: Heart,
  plant: Leaf,
  'cruelty-free': BadgeCheck,
  recycle: Recycle,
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
  const Icon = ICONS[id];
  if (!Icon) return <span style={style} />;
  return (
    <span style={style}>
      <Icon size={size} strokeWidth={1.8} aria-hidden="true" />
    </span>
  );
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
