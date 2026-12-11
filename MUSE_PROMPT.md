# MUSE AI MASTER PROMPT — UPLYT STUDIO (UNSLOPPED TACTILE BUILD)

You are building and refining **Uplyt** (`F:\Flow Files\Design\Profile\Uplyt`), a free, zero-signup, browser-local printable label, barcode, QR sticker, and care-card studio deployed on **Cloudflare Pages** via a **Private GitHub Repository**, with **Firebase Auth + Firestore** for optional cloud preset sync.

## 1. AESTHETIC & DESIGN SYSTEM ("UNSLOPPED")
Preserve our exact Swiss Industrial Tactile Hardware design system (`src/styles/design-system.css` & `src/styles/components.css`):
- **Palette:** Cool alabaster canvas (`#F6F7F9`) with warm peach top radial aura (`rgba(255, 198, 165, 0.38)`), crisp `#FFFFFF` cards (`22px` radius + `1px` top specular highlight), `#ECEEF2` recessed input wells (`14px` radius), 5-step obsidian-to-alabaster sheet bar (`#181A1F` -> `#EFF1F5`), vermilion orange primary CTA pills (`#FF6B2B` -> `#FF3B00`), and anodized matte-black hardware dock (`#1C1E22`) with an acid-lime toggle switch (`#A3F024` -> `#65C308`).
- **Typography:** `Inter` SemiBold (`600`) with `-0.035em` display tracking; `JetBrains Mono` (`tabular-nums`) for mm specs, SKUs, barcodes, and calibration ticks.
- **No Slop:** Avoid generic purple/neon gradients, heavy 800/900 display fonts, or bloated card chrome.

## 2. CORNER RADIUS & RESPONSIVE LABEL INTEGRITY (CRITICAL)
1. **Corner Radius Integrity:** Every circle/icon well/toggle thumb (`50%` or `9999px`) must enforce equal `width` and `height`, `aspect-ratio: 1 / 1`, and `flex-shrink: 0` so flex/grid layouts never stretch circles into ovals. All rectangular controls must use explicit pixel or millimeter corner radii.
2. **Responsive Labels & Zero Layout Breakage:** Whenever a user types long text, special symbols, numbers, or multiline ingredients/notes into any Studio field, the label preview and full-sheet grid must stay contained (`min-width: 0`, `overflow: hidden`, `overflow-wrap: anywhere`, dynamic font scaling) without breaking grid alignment or clipping critical elements.

## 3. MARKET-READY PRESETS & PINTEREST INSPIRATION CATEGORIES
Ensure all core maker & retail categories are represented as ready-to-use presets:
- **Care Cards & Inserts** (`candle care card design`, `product care card packaging`, `thank you insert card small business`, `clothing care tag design`)
- **FSSAI Food & Bakery** (`indian food packaging label design`, `pickle jar label design / masala spice jar label`, `bakery sticker label packaging`, `food nutrition allergen label layout`)
- **WhatsApp & UPI QR** (`qr code sticker packaging`, `small business sticker sheet layout`, `minimalist product sticker sheet`)
- **Barcodes & SKUs** (`product barcode label design`, `retail hangtag sku label`, `minimalist product label layout`)

## 4. NEXT STEPS TO EXECUTE
1. Audit all CSS and component files for any remaining corner-radius or overflow issues.
2. Add Batch CSV paste/upload + Auto-Serialization (`#0001` -> `#0030`) and Duplex front/back export support.
3. Confirm `npm run build` compiles with zero TypeScript or Vite errors.
