# Uplyt — Brand Identity Guidelines

**Mark: Concept C — Negative U.** A white U cut out of an obsidian hardware
tile, with a vermilion base. Chosen 2026-12-11 over the Peel Sheet (A) and
Grid U (B) concepts for its strength as an app icon / dock tile and its
1-colour survival.

## Files

| File | Use |
| --- | --- |
| `public/favicon.svg` | Primary mark — full colour, 64×64. Browser tab, app icon, header. |
| `public/logo-mono-dark.svg` | 1-colour ink `#111215`, U alone, transparent. White paper, thermal receipts, light docs. |
| `public/logo-mono-light.svg` | 1-colour white `#FFFFFF`, U alone, transparent. Dark headers, splash screens. |
| `src/components/Logo.tsx` | React component — `variant="color" \| "mono-dark" \| "mono-light"`, `iconOnly`, `size`. |

HTML (already in `index.html`):

```html
<link rel="icon" type="image/svg+xml" href="/favicon.svg" />
<meta name="theme-color" content="#F6F7F9" />
```

## Geometric construction — 64×64 grid

- **Tile:** `x=8, y=8, w=48, h=48, rx=12` — obsidian `#181A1F`.
- **U stems:** `20,18 8×24` and `36,18 8×24` — white `#FFFFFF`.
- **Base:** `20,38 24×8, rx=2` — vermilion solid `#FF4D00`.
- All coordinates are integers / half-integers. No gradients in the mark
  itself (the vermilion gradient lives in buttons, not the logo), no
  shadows, no filters, no raster.

Proportions: the U occupies the central 24×28 of the tile, with 10 units
of tile margin on the left/right and 10 above / 10 below the U's base.
Stem width = base height = 8. Stem gap = 8.

## Colour tokens

| Token | Hex | Role |
| --- | --- | --- |
| Obsidian | `#181A1F` | Tile |
| Vermilion solid | `#FF4D00` | U base (gradient `#FF6B2B → #FF3B00` is for buttons only, never the mark) |
| Ink | `#111215` | Mono-dark version, wordmark on light |
| White | `#FFFFFF` | U stems, mono-light version |
| Canvas | `#F6F7F9` | Page background / `theme-color` |
| Lime | `#A3F024 → #65C308` | Hardware status only — never in the logo |

## Clearspace & minimum sizes

- **Clearspace:** `0.25×` the icon height on all sides — nothing enters it
  (no text, no rule, no other mark).
- **Minimum sizes:** favicon `16×16 px`, lockup (mark + wordmark) `24 px`
  tall. Below 24 px use the mark alone (`iconOnly`).
- At 16 px the tile + U still read: the stems are 2 px wide at that size,
  the base 3 px tall. Do not add detail below the tile.

## Typography lockup

- Wordmark: **Inter 600**, letter-spacing `-0.03em`, size ≈ `0.56×` the
  mark height, gap ≈ `0.30×` the mark height.
- Never set the wordmark in JetBrains Mono (mono is for mm / SKU /
  barcode data only), never in a weight other than 600, never with a
  gradient fill.

## Misuse — never

- Never recolour the tile, the U, or the base (no blue, no lime, no
  gradient in the mark).
- Never stretch, rotate, tilt, or add a drop shadow / outline to the mark.
- Never place the colour mark on a vermilion or lime background — use a
  mono version on a solid background instead.
- Never put the U on the tile in ink, or the tile in white on a white
  background (use the mono-dark U alone there).
- Never redraw the U with rounded stems, a different stem gap, or a
  different base height — the geometry above is the mark.
- Never use the Peel Sheet or Grid U concepts as alternate logos — they
  were explored and rejected; Concept C is the mark.
