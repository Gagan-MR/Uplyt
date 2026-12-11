import React from 'react';

export type LogoVariant = 'color' | 'mono-dark' | 'mono-light';

interface LogoProps {
  /** 'color' = obsidian tile + white U + vermilion base. 'mono-*' = U mark alone in one ink, transparent background. */
  variant?: LogoVariant;
  /** Icon height/width in px (or any CSS size). Default 32. */
  size?: number | string;
  /** When true, render only the mark — no "Uplyt" wordmark. Default false. */
  iconOnly?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Uplyt — Concept C, Negative U.
 * Mark geometry (viewBox 0 0 64 64): obsidian tile 8,8 48×48 rx12;
 * U stems 20,18 8×24 and 36,18 8×24; base 20,38 24×8 rx2.
 * Wordmark: Inter 600, letter-spacing -0.03em (matches the site header).
 */
export function Logo({
  variant = 'color',
  size = 32,
  iconOnly = false,
  className,
  style,
}: LogoProps) {
  const px = typeof size === 'number' ? size : undefined;
  const mark = (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label="Uplyt"
      className={className}
      style={style}
    >
      {variant === 'color' && (
        <rect x="8" y="8" width="48" height="48" rx="12" fill="#181A1F" />
      )}
      <rect x="20" y="18" width="8" height="24" fill={variant === 'color' ? '#FFFFFF' : variant === 'mono-dark' ? '#111215' : '#FFFFFF'} />
      <rect x="36" y="18" width="8" height="24" fill={variant === 'color' ? '#FFFFFF' : variant === 'mono-dark' ? '#111215' : '#FFFFFF'} />
      <rect
        x="20"
        y="38"
        width="24"
        height="8"
        rx="2"
        fill={variant === 'color' ? '#FF4D00' : variant === 'mono-dark' ? '#111215' : '#FFFFFF'}
      />
    </svg>
  );

  if (iconOnly) return mark;

  const fontSize = px ? Math.round(px * 0.56) : 18;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: px ? Math.round(px * 0.3) : 10 }}>
      {mark}
      <span style={{ fontWeight: 600, fontSize, letterSpacing: '-0.03em', lineHeight: 1 }}>
        Uplyt
      </span>
    </span>
  );
}

export default Logo;
