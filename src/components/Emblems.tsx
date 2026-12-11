import React from 'react';
import type { EmblemId } from '../engine/labelExtras';

/**
 * Studio vector emblems — Uplyt's own inline SVG line art (stroke
 * currentColor), selectable as a label's artwork. Preview renders the SVG;
 * the PDF draws the same shapes as jsPDF vector primitives (see
 * pdfExporter.drawEmblem), so nothing is rasterised.
 */
export const Emblem: React.FC<{ id: EmblemId; size?: number; color?: string }> = ({
  id,
  size = 44,
  color,
}) => {
  const common: React.SVGProps<SVGSVGElement> = {
    viewBox: '0 0 64 64',
    width: size,
    height: size,
    fill: 'none',
    stroke: color || 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };
  switch (id) {
    case 'botanical':
      return (
        <svg {...common}>
          <path d="M32 56V30" />
          <path d="M32 38C32 26 24 18 12 18c0 13 8 20 20 20Z" />
          <path d="M32 30c0-10 6-16 16-16 0 11-6 16-16 16Z" />
          <path d="M32 48c-4-2-7-5-8-9" />
        </svg>
      );
    case 'candle-glow':
      return (
        <svg {...common}>
          <path d="M20 26h24v22a4 4 0 0 1-4 4H24a4 4 0 0 1-4-4V26Z" />
          <path d="M32 26v-4" />
          <path d="M32 8c2 4 5 6 5 10a5 5 0 0 1-10 0c0-2 .8-3.6 2-5 .4 1.4 1.2 2.3 2 2.8.3-2.7.6-5.2 1-7.8Z" />
          <path d="M26 34h12" />
        </svg>
      );
    case 'wax-crest':
      return (
        <svg {...common}>
          <circle cx="32" cy="34" r="18" />
          <path d="M24 34c0-5 3.5-8 8-8s8 3 8 8-3.5 8-8 8-8-3-8-8Z" />
          <path d="M32 29v10M27 34h10" />
          <path d="M20 52c3-3 6-3 8-1s3 4 4 5" />
        </svg>
      );
    case 'atelier-mark':
      return (
        <svg {...common}>
          <path d="M32 10 52 52H44L32 26 20 52h-8L32 10Z" />
          <path d="M25 42h14" />
        </svg>
      );
    default:
      return null;
  }
};

export default Emblem;
