import React from 'react';
import { Flame, PenTool, Sprout, Stamp } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { EmblemId } from '../engine/labelExtras';

/**
 * Studio vector emblems — lucide-react line icons (stroke currentColor,
 * strokeWidth 2), selectable as a label's artwork. Preview renders the
 * Lucide icon; the PDF draws the same glyph concept as jsPDF vector
 * primitives (see pdfExporter.drawEmblem), so nothing is rasterised.
 */
const EMBLEMS: Partial<Record<EmblemId, LucideIcon>> = {
  botanical: Sprout,
  'candle-glow': Flame,
  'wax-crest': Stamp,
  'atelier-mark': PenTool,
};

export const Emblem: React.FC<{ id: EmblemId; size?: number; color?: string }> = ({
  id,
  size = 44,
  color,
}) => {
  const Icon = EMBLEMS[id];
  if (!Icon) return null;
  return <Icon size={size} color={color || 'currentColor'} strokeWidth={2} aria-hidden="true" />;
};

export default Emblem;
