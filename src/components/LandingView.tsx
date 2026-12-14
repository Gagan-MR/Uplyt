import React, { useMemo, useRef, useState } from 'react';
import { ArrowRight, ChevronDown, Crop, Dices, Printer, Search, Sparkles, Upload } from 'lucide-react';
import { LabelData, SHEET_PRESETS, STARTER_TEMPLATES, StarterTemplate } from '../engine/sheetPresets';
import { randomHeroSample, randomSampleChips, randomSampleForTemplate } from '../engine/randomSamples';
import { LabelPreview } from './LabelPreview';
import { Logo } from './Logo';
import { Rulers } from './Rulers';

interface LandingViewProps {
  onOpenStudio: (
    template?: StarterTemplate,
    customBrand?: string,
    customData?: Partial<LabelData>,
    autoPrint?: boolean
  ) => void;
  onOpenCropper?: () => void;
}

/** Templates grouped by the job the maker is doing — not by marketing category.
 * chipColor is the group's flat accent (label artwork + section identity):
 * Ship = ink, Sell = burnt vermilion, Food & Care = veg green, Pay = amber. */
const JOB_GROUPS: {
  id: string;
  title: string;
  blurb: string;
  chipColor: string;
  templateIds: string[];
}[] = [
  {
    id: 'food',
    title: 'Food & Care',
    blurb: 'FSSAI food, skincare and candles — ingredients, expiry and care, done right.',
    chipColor: '#15803D',
    templateIds: [
      'fssai-pickle',
      'bakery-allergen',
      'bakery-script',
      'cacao-ruled',
      'snack-pack-label',
      'honey-jar-label',
      'botanical-soap',
      'serum-bottle',
      'masala-jar',
      'candle-care',
      'candle-centred',
      'coffee-origin',
      'round-jar-lid-60mm',
      'gift-tag',
      'biscuits-cookies',
      'cakes-pastries',
      'dairy-milk-curd',
      'cheese-label',
      'ice-cream-label',
      'ready-to-eat-meals',
      'whole-spices',
      'cooking-oil-ghee',
      'jam-preserves',
      'sauces-ketchup',
      'instant-noodles-pasta',
      'rice-pulses-grains',
      'flour-atta-maida',
      'tea-label',
      'soft-drinks-juice',
      'bottled-water',
      'energy-drinks',
      'beer-wine-spirits',
      'baby-food',
      'frozen-food',
      'meat-poultry-seafood',
      'eggs-label',
      'fresh-fruit-veg',
      'dry-fruits-nuts',
      'sweets-mithai',
      'organic-food',
      'vegan-food',
      'gluten-free-food',
      'takeaway-food',
      'restaurant-table',
      'food-combo-hamper',
      'rx-medicine',
      'otc-medicine',
      'ayurvedic-medicine',
      'homeopathic-medicine',
      'dietary-supplement',
      'vitamin-mineral-tablets',
      'protein-powder',
      'skincare-cream',
      'face-wash-cleanser',
      'shampoo-hair-oil',
      'lipstick-makeup',
      'perfume-fragrance',
      'soap-cosmetic',
      'sunscreen',
      'baby-care',
      'first-aid-bandage',
      'medical-device-label',
      'pharmacy-dispensing-label',
      'lab-specimen-label',
      'sanitiser-disinfectant',
      'essential-oil',
      'dental-care',
      'herbal-ayush',
      'veterinary-medicine',
      'wax-melt',
      'incense-agarbatti',
      'home-fragrance',
      'cleaning-detergent',
      'dishwash-laundry',
      'pooja-items',
      'potted-plant-care-tag',
      'paint-diy',
      'craft-supply',
      'gift-hamper-box',
      'wedding-favour-tag',
      'party-favour-tag',
      'handmade-thank-you',
      'pantry-jar',
      'spice-jar-home',
      'water-bottle-name',
      'keychain-sticker',
      'handmade-jewellery-tag',
    ],
  },
  {
    id: 'sell',
    title: 'Sell It',
    blurb: 'SKUs, MRP and price tags — for shelves, shops and marketplaces.',
    chipColor: '#C2410C',
    templateIds: [
      'sku-barcode-30up',
      'fba-fnsku',
      'warehouse-batch-sku',
      'retail-ean13-pos',
      'upc-a-retail',
      'generic-mrp-price',
      'thermal-price-2x1',
      'mrp-batch-65up',
      'boutique-price-65up',
      'jewellery-price-65up',
      'stamp-price',
      'apparel-care-tag',
      'apparel-hang-tag',
      'ean8-small-pack',
      'flipkart-fsn-sku',
      'shopify-d2c-product',
      'private-label-product',
      'bundle-multipack',
      'clearance-markdown',
      'sale-discount-sticker',
      'shelf-edge-talker',
      'inventory-stocktake',
      'return-exchange-rma',
      'warranty-serial',
      'electronics-product',
      'toy-product',
      'stationery-product',
      'footwear-box',
      'home-appliance',
      'mobile-accessory',
      'book-isbn',
      'pet-food-treats',
      'plant-nursery-tag',
      'weighted-variable-price',
      'apparel-size-label',
      'brand-woven-label',
      'fabric-composition-label',
      'made-in-origin-label',
      'kids-baby-clothing-label',
      'footwear-size-label',
      'socks-hosiery-label',
      'underwear-lingerie-label',
      'sportswear-activewear-label',
      'uniform-workwear-label',
      'handloom-handicraft-label',
      'linen-bedding-label',
      'gold-jewellery-tag',
      'diamond-gemstone-tag',
      'imitation-jewellery-tag',
      'watch-tag',
      'pearl-bead-tag',
      'hallmark-huid-tag',
      'jewellery-box-label',
      'loose-stone-cert-label',
      'bridal-set-tag',
    ],
  },
  {
    id: 'pay',
    title: 'Pay & Review',
    blurb: 'One scan to pay, reorder or review — no app, no sign-up.',
    chipColor: '#B45309',
    templateIds: ['upi-smart-qr', 'google-review-wifi', 'wifi-qr-sticker', 'whatsapp-order-qr', 'thank-you-insert',
      'website-url-qr',
      'vcard-contact-qr',
      'menu-qr',
      'ticket-qr',
      'loyalty-membership-qr',
      'feedback-survey-qr',
      'social-qr',
      'video-qr',
      'booking-appointment-qr',
      'check-in-qr',
      'authenticity-verify-qr',
      'gs1-digital-link-qr',
      'warranty-register-qr',
      'manual-howto-qr',
      'donation-tip-qr',
      'email-sms-qr',
    ],
  },
  {
    id: 'farm',
    title: 'Farm & Lab',
    blurb: 'Seeds, fertiliser and farm-gate labels — germination, nutrients and harvest, done right.',
    chipColor: '#65A30D',
    templateIds: [
      'seed-packet',
      'fertiliser-npk',
      'pesticide-insecticide',
      'herbicide-fungicide',
      'biostimulant-biofertiliser',
      'animal-feed',
      'poultry-feed',
      'nursery-sapling-tag',
      'fresh-produce-crate',
      'grain-sack-mandi',
      'compost-manure',
      'vermicompost',
      'agri-equipment',
      'aquaculture-feed',
      'farmers-market',
    ],
  },
  {
    id: 'safety',
    title: 'Work & Safety',
    blurb: 'Hazard, asset and calibration labels — warnings, ratings and due dates.',
    chipColor: '#B91C1C',
    templateIds: [
      'ghs-hazard-label',
      'chemical-drum-label',
      'asset-tag',
      'calibration-label',
      'ppe-safety-label',
      'voltage-warning-label',
      'fire-extinguisher-label',
      'equipment-rating-plate',
      'cable-wire-label',
      'pipe-valve-marking',
      'lab-reagent-label',
      'battery-label',
      'lubricant-oil-label',
      'industrial-paint-label',
      'construction-material-label',
      'qc-pass-fail-label',
      'maintenance-service-label',
      'lockout-tagout-label',
      'biohazard-label',
      'bulk-ingredient-label',
    ],
  },
  {
    id: 'events',
    title: 'Office & Events',
    blurb: 'Badges, tickets, files and place cards — names, dates and seats.',
    chipColor: '#7E2A5C',
    templateIds: [
      'address-label',
      'return-address-envelope',
      'file-folder-label',
      'conference-name-badge',
      'visitor-id-pass',
      'event-ticket-pass',
      'raffle-ticket',
      'loyalty-stamp-card',
      'library-spine-label',
      'classroom-label',
      'student-notebook-label',
      'storage-box-label',
      'table-place-card',
      'wedding-envelope-seal',
      'birthday-party-label',
      'festive-gift-label',
      'qr-menu-table-tent',
      'parking-permit-label',
      'lost-and-found-label',
      'donation-charity-label',
    ],
  },
  {
    id: 'ship',
    title: 'Ship It',
    blurb: 'Parcels, couriers and cartons — out the door, scanned clean.',
    chipColor: '#111215',
    templateIds: [
      'courier-awb',
      'meesho-sku-3x2',
      'master-carton-2up',
      'thermal-packing-slip',
      'speed-post-4up',
      'return-gst-sticker',
      'fragile-seal',
      'fragile-icon',
      'unboxing-video-sticker',
      'awb-air-waybill',
      'this-side-up-handling',
      'perishable-cold-chain',
      'heavy-overweight',
      'cod-cash-on-delivery',
      'customs-international',
      'hazmat-transport-text',
      'warehouse-bin-rack',
      'delivery-last-mile',
      'courier-pouch-seal',
      'proof-of-delivery',
      'address-mailing',
      'return-address-label',
      'tracking-qr',
    ],
  },
];


/** "How it prints" capabilities — the features that keep a sheet
 * aligned and a label scannable. Uplyt's own wording throughout. */
const CAPABILITIES: { title: string; desc: string }[] = [
  {
    title: 'QR stickers that pay & reorder',
    desc: 'UPI pay, WhatsApp reorder, review and website QRs — one scan, no app, no sign-up. The code is generated in your browser and printed sharp enough to scan off the packet.',
  },
  {
    title: 'FSSAI marks, expiry & MRP',
    desc: 'Veg and non-veg marks, the 14-digit FSSAI licence number, and a Best-Before date that computes itself from your Mfg date and shelf life — stamped on the label, not typed twice.',
  },
  {
    title: 'CSV barcodes & half-used sheets',
    desc: 'Paste a batch and every row gets its own barcode and serial. Already peeled half a sheet? Skip the used slots and print only the rest — no wasted labels.',
  },
  {
    title: 'Calibration & 0.5 mm nudge',
    desc: 'Print a test grid, hold it over your sheet, and nudge X/Y by half a millimetre until it lands. Saved per printer, so the next sheet just works.',
  },
  {
    title: 'Double-sided & bleed',
    desc: 'Duplex backs are mirrored to match the front, with trim bleed and crop marks. Print one test row first, flip the sheet, and the back lands where it should.',
  },
  {
    title: 'Indic type & vector codes',
    desc: 'Hindi, Marathi, Gujarati, Tamil, Bengali and Kannada render with embedded fonts — no tofu boxes in the PDF — and every barcode is vector, so it stays crisp at any size.',
  },
  {
    title: 'Free & local-first',
    desc: 'No account, no upload, no watermark. Everything renders on your device; sign in only if you want your presets synced to the cloud.',
  },
];

/** FAQ — Uplyt's own answers. */
const FAQ_ITEMS: { q: string; a: string }[] = [
  {
    q: 'Will my labels line up on Avery, Oddy or plain A4 sheets?',
    a: 'Yes — every sheet is measured to the millimetre: label size, gaps and margins match the sheet standard. Print from the PDF at 100% / Actual Size (never “Fit to page”) and the grid lands on the die-cut. If a printer drifts, print the test grid once and save a calibration profile for it.',
  },
  {
    q: 'Can I put different barcodes or SKUs on one sheet?',
    a: 'Yes. Paste a CSV or WhatsApp order list and each row gets its own barcode, MRP and serial — or mix flavours and sizes in one batch. You set the exact quantity, and a partial last page prints only what is left.',
  },
  {
    q: 'How do the QR stickers work?',
    a: 'Pick the action — pay by UPI, reorder on WhatsApp, leave a review, open a website — and Uplyt builds the QR in your browser. Stick it on the pack and a customer scans it with a normal phone camera; nothing needs an app or an account.',
  },
  {
    q: 'What about FSSAI marks and expiry dates?',
    a: 'Food labels get the veg or non-veg mark, your 14-digit FSSAI licence number, and a Best-Before date that is worked out from the manufacturing date and shelf life you enter. The stamp is printed on the label, so the date is never a hand-written afterthought.',
  },
  {
    q: 'How do double-sided cards stay aligned?',
    a: 'Duplex backs are mirrored to the front, so when you flip the sheet the back of each card meets its front. Set trim bleed and crop marks, print one test row first, and check the flip direction your printer expects — long edge or short edge.',
  },
  {
    q: 'Does it work with my thermal printer?',
    a: 'Yes — 4×6 direct-thermal labels (Rollo, Munbyn, Dymo and similar) are first-class: a black-and-white thermal mode, exact 4×6 output, and a 300 DPI PNG if your printer prefers images. Print through your system dialog at 100% and it comes out at true size.',
  },
];

export const LandingView: React.FC<LandingViewProps> = ({ onOpenStudio, onOpenCropper }) => {
  const [brand, setBrand] = useState('');
  const [product, setProduct] = useState('');
  const [mrp, setMrp] = useState('');
  const [quickTemplateId, setQuickTemplateId] = useState('fssai-pickle');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeJob, setActiveJob] = useState<string>('All');
  // Hero logo upload — client-side only: FileReader → data URL into the
  // same LabelData logo field the Studio uses, so the hero preview shows
  // the uploaded logo. Nothing is uploaded to any server.
  const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>(undefined);
  const logoInputRef = useRef<HTMLInputElement>(null);
  // FAQ accordion — first answer open by default.
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  // 1-tap sample chips — random per load, seeded from the random-samples
  // engine. Never fixed names.
  const sampleChips = useMemo(() => randomSampleChips(4), []);
  // Quick-pick template tabs — top templates; tapping one opens the Studio.
  const quickTabs = useMemo(
    () => [
      { label: 'FSSAI', id: 'fssai-pickle' },
      { label: 'QR Care Card', id: 'candle-care' },
      { label: '4×6 Thermal', id: 'thermal-packing-slip' },
      { label: '65-Up MRP', id: 'mrp-batch-65up' },
      { label: 'Speed Post', id: 'speed-post-4up' },
      { label: 'Avery 5371', id: STARTER_TEMPLATES.find((t) => t.sheetId === 'avery-5371')?.id || 'apparel-care-tag' },
    ],
    []
  );

  // Format switcher tabs — switch the hero preview to a representative
  // template of that sheet format (same setQuickTemplateId mechanism as
  // the quick-pick tabs, but they only switch the preview — they do not
  // open the Studio).
  const formatTabs = useMemo(
    () => [
      { label: 'A4 30-Up', id: 'sku-barcode-30up' },
      { label: '4×6 Thermal', id: 'thermal-packing-slip' },
      { label: '65-Up', id: 'mrp-batch-65up' },
    ],
    []
  );

  const quickTpl = STARTER_TEMPLATES.find((t) => t.id === quickTemplateId) || STARTER_TEMPLATES[0];
  const quickSheet = SHEET_PRESETS.find((s) => s.id === quickTpl.sheetId) || SHEET_PRESETS[0];
  // Hero preview base: a fresh random sample per load (and per format
  // switch) — never the template's deterministic sample and never a fixed
  // demo identity. The typed fields override it when filled.
  const quickSample = useMemo(
    () => randomSampleForTemplate(quickTpl, (Math.random() * 0xffffffff) >>> 0),
    [quickTpl]
  );
  // Suggested strip — the best-suggested design, a shortcut to the same
  // template (not a second gallery copy): FSSAI Food & Pickle Jar Label.
  const suggestedTpl = STARTER_TEMPLATES.find((t) => t.id === 'fssai-pickle');
  const suggestedSheet =
    (suggestedTpl && SHEET_PRESETS.find((s) => s.id === suggestedTpl.sheetId)) || SHEET_PRESETS[0];
  const suggestedSample = useMemo(
    () => (suggestedTpl ? randomSampleForTemplate(suggestedTpl, (Math.random() * 0xffffffff) >>> 0) : undefined),
    [suggestedTpl]
  );
  // The hero label as the user has it right now — typed fields + logo.
  const heroData = {
    brandName: brand.trim() || quickSample.brandName,
    title: product.trim() || quickSample.title,
    mrp: mrp.trim() || quickSample.mrp,
    ...(logoDataUrl ? { logoDataUrl } : {}),
  };

  const openQuick = () => {
    onOpenStudio(quickTpl, undefined, heroData);
  };

  const directPrintHero = () => {
    // Same mechanism as a template card's Print button: open the Studio
    // with the hero label and auto-print once after 800ms (the Studio
    // guards it with a ref, so it fires once).
    onOpenStudio(quickTpl, undefined, heroData, true);
  };

  const onLogoFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setLogoDataUrl(String(reader.result));
    reader.readAsDataURL(file);
  };

  const surpriseMe = () => {
    const s = randomHeroSample();
    setBrand(s.brand);
    setProduct(s.title);
    setMrp(s.mrp);
  };

  const matches = (t: StarterTemplate | undefined): t is StarterTemplate => {
    if (!t) return false;
    // Hyphen/space-insensitive: "wifi" must match "Wi-Fi", "wi fi" too.
    const norm = (s: string) => s.toLowerCase().replace(/[\s-]+/g, '');
    const q = norm(searchQuery.trim());
    return (
      !q ||
      [t.title, t.description, t.sheetId, t.category].some((f) => norm(f).includes(q))
    );
  };

  return (
    <div className="tactile-shell" style={{ paddingLeft: 24, paddingBottom: 26 }}>
      <Rulers
        widthMm={quickSheet.labelWidthMm}
        heightMm={quickSheet.labelHeightMm}
        label={`LABEL ${quickSheet.labelWidthMm} × ${quickSheet.labelHeightMm} MM`}
      />
      <header
        style={{
          maxWidth: 1200,
          width: '100%',
          margin: '0 auto',
          padding: '12px 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <Logo size={34} />
          <span
            className="header-badge"
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              color: 'var(--ink-secondary)',
              background: 'var(--bg-surface-recessed)',
              padding: '3px 8px',
              borderRadius: 999,
              whiteSpace: 'nowrap',
            }}
          >
            {STARTER_TEMPLATES.length} templates · Local-First
          </span>
        </div>
        <nav style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <a href="#templates" className="header-nav-link" style={{ textDecoration: 'none', color: 'var(--ink-secondary)', fontSize: 14, fontWeight: 500, padding: '8px 12px' }}>
            Templates
          </a>
          <a href="#presets" className="header-nav-link" style={{ textDecoration: 'none', color: 'var(--ink-secondary)', fontSize: 14, fontWeight: 500, padding: '8px 12px' }}>
            Presets
          </a>
          <a href="#how-it-prints" className="header-nav-link" style={{ textDecoration: 'none', color: 'var(--ink-secondary)', fontSize: 14, fontWeight: 500, padding: '8px 12px' }}>
            How It Prints
          </a>
          <a href="#faq" className="header-nav-link" style={{ textDecoration: 'none', color: 'var(--ink-secondary)', fontSize: 14, fontWeight: 500, padding: '8px 12px' }}>
            FAQ
          </a>
          {onOpenCropper && (
            <button
              className="btn-tactile"
              style={{ padding: '6px 12px', fontSize: 12 }}
              onClick={onOpenCropper}
              title="Crop marketplace shipping PDFs to 4×6 thermal or 4-up A4 — 100% local"
            >
              <Crop size={15} /> Label Cropper
            </button>
          )}
          <button className="btn-vermilion" onClick={() => onOpenStudio()}>
            Open Studio <ArrowRight size={16} />
          </button>
        </nav>
      </header>

      <main style={{ maxWidth: 1200, width: '100%', margin: '0 auto', padding: '8px 24px 24px' }}>
        {/* Hero — one job: make a label in seconds */}
        <section className="hero-grid">
          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '5px 12px',
                borderRadius: 999,
                background: 'var(--bg-surface-primary)',
                border: '1px solid var(--border-hairline)',
                boxShadow: 'var(--shadow-tactile-raised)',
                fontSize: 12,
                fontFamily: 'var(--font-mono)',
                color: 'var(--ink-secondary)',
                marginBottom: 12,
              }}
            >
              <Sparkles size={13} color="var(--accent-orange-solid)" />
              MAKE IT · PRINT IT · PEEL IT
            </div>
            <h1
              style={{
                fontSize: 'clamp(34px, 3.4vw, 46px)',
                fontWeight: 600,
                letterSpacing: '-0.035em',
                lineHeight: 1.05,
                margin: '0 0 12px 0',
              }}
            >
              Make a label. Print it at true size.
            </h1>
            <p style={{ fontSize: 15, lineHeight: 1.5, color: 'var(--ink-secondary)', margin: '0 0 16px 0', maxWidth: 540 }}>
              Uplyt turns a product name, an MRP and a barcode into exact-millimetre sheets — FSSAI
              food labels, UPI and WhatsApp QR stickers, FNSKU tags and courier labels — all
              rendered in your browser. Nothing uploads.
            </p>

            {/* Instant generator — 3 fields, one button */}
            <div className="tactile-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ fontWeight: 600, fontSize: 15 }}>Make a label right now</div>
                <button type="button" className="btn-tactile" style={{ padding: '5px 11px', fontSize: 12, minHeight: 32 }} onClick={surpriseMe} aria-label="Surprise me — random sample">
                  <Dices size={15} /> Surprise me
                </button>
              </div>
              {/* 1-tap sample chips — random per load, never fixed names */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <span style={{ fontSize: 12, color: 'var(--ink-secondary)', alignSelf: 'center' }}>1-tap sample:</span>
                {sampleChips.map((c, i) => (
                  <button
                    key={i}
                    type="button"
                    className="btn-tactile"
                    style={{ padding: '5px 10px', fontSize: 11.5, minHeight: 30 }}
                    onClick={() => {
                      setBrand(c.brand);
                      setProduct(c.title);
                      setMrp(c.mrp);
                    }}
                  >
                    {c.title} · ₹{c.mrp}
                  </button>
                ))}
              </div>
              <div className="hero-fields">
              <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)', minWidth: 0 }}>
                Brand / Store Name
                <input className="input-recessed-box" style={{ marginTop: 6 }} value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="e.g. Your Brand Co." />
              </label>
              <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)', minWidth: 0 }}>
                Product
                <input className="input-recessed-box" style={{ marginTop: 6 }} value={product} onChange={(e) => setProduct(e.target.value)} placeholder="e.g. Roasted Almond Butter" />
              </label>
              </div>
              <div className="hero-fields">
              <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)', minWidth: 0 }}>
                MRP (Rs.) — optional
                <input className="input-recessed-box" style={{ marginTop: 6 }} value={mrp} onChange={(e) => setMrp(e.target.value)} placeholder="e.g. 299" inputMode="numeric" />
              </label>
              {/* Logo upload — client-side only, same field the Studio uses */}
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)', marginBottom: 6 }}>Logo — optional</div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  aria-label="Upload a logo for the label"
                  onChange={(e) => {
                    onLogoFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button type="button" className="btn-tactile" style={{ padding: '6px 12px', fontSize: 12, minHeight: 32 }} onClick={() => logoInputRef.current?.click()}>
                  <Upload size={15} /> {logoDataUrl ? 'Change logo' : 'Upload logo'}
                </button>
                {logoDataUrl && (
                  <>
                    <img src={logoDataUrl} alt="Uploaded logo" style={{ height: 28, width: 'auto', maxWidth: 72, objectFit: 'contain' }} />
                    <button type="button" className="btn-tactile" style={{ padding: '6px 12px', fontSize: 12, minHeight: 32 }} onClick={() => setLogoDataUrl(undefined)}>
                      Remove
                    </button>
                  </>
                )}
                <span style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>Stays on this device.</span>
                </div>
              </div>
              </div>
              <button className="btn-vermilion" style={{ width: '100%', minHeight: 36 }} onClick={openQuick}>
                Make my label <ArrowRight size={16} />
              </button>
            </div>
          </div>

          {/* Live preview — what you typed, as a real label */}
          <div className="hero-preview-col">
          <div className="tactile-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-secondary)' }}>
                YOUR LABEL · {quickSheet.labelWidthMm} × {quickSheet.labelHeightMm} MM
              </span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#15803D', fontWeight: 600 }}>● TRUE SIZE · 1:1</span>
            </div>
            <LabelPreview
              variant="hero"
              frameHeight={244}
              data={{
                ...quickSample,
                ...heroData,
              }}
              preset={quickSheet}
            />
            {/* Format switcher — switches the hero preview to a representative
                template of that sheet format (preview only, no Studio open) */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12, alignItems: 'center' }} role="group" aria-label="Switch hero preview sheet format">
              <span style={{ fontSize: 12, fontFamily: 'var(--font-mono)', color: 'var(--ink-secondary)' }}>FORMAT</span>
              {formatTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="btn-tactile"
                  aria-pressed={quickTemplateId === t.id}
                  style={{ padding: '5px 11px', fontSize: 12, minHeight: 32, background: quickTemplateId === t.id ? 'var(--bg-surface-recessed)' : undefined }}
                  onClick={() => setQuickTemplateId(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button className="btn-vermilion" style={{ flex: 1, minHeight: 36 }} onClick={openQuick}>
                Open in Studio <ArrowRight size={15} />
              </button>
              <button
                type="button"
                className="btn-tactile"
                style={{ minHeight: 32, padding: '6px 12px', flexShrink: 0 }}
                title="Open the Studio with this label and send it straight to your printer"
                onClick={directPrintHero}
              >
                <Printer size={15} /> Direct Print
              </button>
            </div>
            <p style={{ fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.5, margin: '12px 0 0' }}>
              Nothing uploads. Your brand, prices and addresses never leave this device unless
              you sign in to sync presets.
            </p>
          </div>
            {/* Quick-pick template tabs — tap one to open it in the Studio. Lives under the preview so the
                input card stays in the first screen. */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: '0 4px' }} role="group" aria-label="Quick-pick templates">
              <span style={{ fontSize: 11, fontFamily: 'var(--font-mono)', letterSpacing: '0.04em', color: 'var(--ink-secondary)' }}>START FROM</span>
              {quickTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="btn-tactile"
                  style={{ padding: '5px 11px', fontSize: 12, minHeight: 32, background: quickTemplateId === t.id ? 'var(--bg-surface-recessed)' : undefined }}
                  onClick={() => {
                    setQuickTemplateId(t.id);
                    const tpl = STARTER_TEMPLATES.find((x) => x.id === t.id);
                    if (tpl) onOpenStudio(tpl);
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        <hr className="dotted-divider hero-divider" />

        {/* Stats strip — every number is the true count for this build.
            Headings are Fraunces (display serif), not stretched mono. */}
        <section aria-label="Uplyt at a glance" style={{ marginBottom: 40 }}>
          <div
            className="stats-grid"
          >
            {[
              { n: `${STARTER_TEMPLATES.length} Templates`, sub: 'Food, retail, shipping, pharma, jewellery, farm, safety, office & digital' },
              { n: `${SHEET_PRESETS.length} Formats`, sub: 'Avery, Oddy ST-4/24/40/65, 4×6" & Custom Sheets' },
              { n: 'EAN · UPC · 128', sub: 'Vector retail & FNSKU barcodes, Smart QR & FSSAI marks' },
              { n: 'PDF · PNG · SVG', sub: '1-Click Browser Print, 300 DPI Cricut PNG & Batch ZIP' },
              { n: '0.5 mm', sub: 'Saved printer calibration profiles + multi-page CSV merge' },
            ].map((s) => (
              <div key={s.n} className="tactile-card" style={{ padding: '10px 14px' }}>
                <div style={{ fontFamily: 'var(--font-serif)', fontWeight: 600, fontSize: 20, letterSpacing: '-0.01em', lineHeight: 1.15 }}>
                  {s.n}
                </div>
                <div style={{ fontSize: 12, color: 'var(--ink-secondary)', lineHeight: 1.45, marginTop: 4 }}>{s.sub}</div>
              </div>
            ))}
          </div>
        </section>

        {/* How printing works — 3 steps, nothing else */}
        <section style={{ marginBottom: 56 }}>
          <h2 style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em', margin: '0 0 14px' }}>
            How printing works
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
            {[
              { n: '1', title: 'Type', desc: 'Brand, product, MRP — or paste a whole batch as CSV.' },
              { n: '2', title: 'Check sheet', desc: 'Pick your sheet, skip already-peeled slots, calibrate once.' },
              { n: '3', title: 'Print at 100%', desc: 'Export PDF, print Actual Size. No “Fit to page”.' },
            ].map((s) => (
              <div key={s.n} className="tactile-card" style={{ padding: 20, display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 20, fontWeight: 600, color: 'var(--accent-orange-solid)', flexShrink: 0 }}>{s.n}</span>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>{s.title}</div>
                  <div style={{ fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.5 }}>{s.desc}</div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* How it prints — the capabilities that keep a sheet aligned */}
        <section id="how-it-prints" style={{ marginBottom: 56 }}>
          <h2 style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em', margin: '0 0 6px' }}>
            How it prints
          </h2>
          <p style={{ fontSize: 14, color: 'var(--ink-secondary)', margin: '0 0 14px' }}>
            The details that keep a sheet aligned, a code scannable, and a label legal — all
            worked out in your browser before anything reaches the printer.
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
            {CAPABILITIES.map((c) => (
              <div key={c.title} className="tactile-card" style={{ padding: 20 }}>
                <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 6, lineHeight: 1.3 }}>{c.title}</div>
                <div style={{ fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.55 }}>{c.desc}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Stepped format bar */}
        <section id="presets" style={{ marginBottom: 56 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 14 }}>
            <h2 style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em', margin: 0 }}>Calibrated Sheet Geometries</h2>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-muted)' }}>Tap a sheet to start from it</span>
          </div>
          <div className="stepped-bar">
            {SHEET_PRESETS.slice(0, 5).map((sheet) => (
              <button
                key={sheet.id}
                className="stepped-segment"
                onClick={() => {
                  const matched = STARTER_TEMPLATES.find((t) => t.sheetId === sheet.id) || STARTER_TEMPLATES[0];
                  onOpenStudio(matched);
                }}
              >
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, opacity: 0.75 }}>
                  {sheet.code} · {sheet.cols}×{sheet.rows}
                </span>
                <span>{sheet.name.split('(')[0].trim()}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Templates, grouped by job */}
        <section id="templates" style={{ marginBottom: 64 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
            <div>
              <h2 style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.025em', margin: 0 }}>
                Templates — pick your job
              </h2>
              <p style={{ fontSize: 14, color: 'var(--ink-secondary)', margin: '4px 0 0' }}>
                {STARTER_TEMPLATES.length} ready labels. Each one opens pre-filled — change only what you need.
              </p>
            </div>
            <div className="input-recessed" style={{ minWidth: 'min(280px, 100%)' }}>
              <input type="text" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search FSSAI, Oddy, FNSKU..." />
              <div className="input-icon-well">
                <Search size={15} />
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 24 }} role="group" aria-label="Filter templates by job">
            {['All', ...JOB_GROUPS.map((g) => g.id)].map((job) => (
              <button
                key={job}
                className={`btn-tactile ${activeJob === job ? 'active' : ''}`}
                style={{ padding: '6px 12px', fontSize: 12, minHeight: 32 }}
                onClick={() => setActiveJob(job)}
              >
                {job === 'All' ? 'All jobs' : JOB_GROUPS.find((g) => g.id === job)?.title}
              </button>
            ))}
          </div>

          {/* Suggested — start here: one quiet row, a shortcut to the FSSAI
              Food & Pickle Jar Label. The same template also lives in the
              Food & Care group below — this is not a second copy. */}
          {suggestedTpl && suggestedSample && (
            <div className="tactile-card" style={{ display: 'flex', gap: 20, alignItems: 'center', flexWrap: 'wrap', padding: 20, marginBottom: 40 }}>
              <div style={{ flex: '0 1 320px', minWidth: 'min(320px, 100%)' }}>
                <LabelPreview data={suggestedSample} preset={suggestedSheet} frameHeight={160} />
              </div>
              <div style={{ flex: '1 1 260px', minWidth: 'min(260px, 100%)' }}>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--ink-secondary)', marginBottom: 6 }}>
                  Suggested — start here
                </div>
                <h3 style={{ fontSize: 18, fontWeight: 600, margin: '0 0 6px', lineHeight: 1.25 }}>{suggestedTpl.title}</h3>
                <p style={{ fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.5, margin: 0, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                  {suggestedTpl.description}
                </p>
              </div>
              <button type="button" className="btn-vermilion" style={{ flexShrink: 0, minHeight: 36 }} onClick={() => onOpenStudio(suggestedTpl)}>
                Open in Studio <ArrowRight size={15} />
              </button>
            </div>
          )}

          {JOB_GROUPS.filter((g) => activeJob === 'All' || activeJob === g.id).map((group) => {
            const templates = group.templateIds
              .map((id) => STARTER_TEMPLATES.find((t) => t.id === id))
              .filter(matches);
            if (templates.length === 0) return null;
            return (
              <div key={group.id} style={{ marginBottom: 56 }}>
                <div style={{ marginBottom: 20 }}>
                  <h3 style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em', margin: '0 0 4px', display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ width: 10, height: 10, background: group.chipColor, flexShrink: 0, display: 'inline-block' }} />
                    {group.title} <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-muted)', fontWeight: 500 }}>· {templates.length}</span>
                  </h3>
                  <p style={{ fontSize: 13, color: 'var(--ink-secondary)', margin: 0 }}>{group.blurb}</p>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(320px, 100%), 1fr))', gap: 28 }}>
                  {templates.map((tpl) => {
                    const sheet = SHEET_PRESETS.find((s) => s.id === tpl.sheetId);
                    const perSheet = sheet ? sheet.cols * sheet.rows : null;
                    return (
                      <div
                        key={tpl.id}
                        className="tactile-card"
                        role="button"
                        tabIndex={0}
                        aria-label={`Open ${tpl.title} in Studio`}
                        onClick={() => onOpenStudio(tpl)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            onOpenStudio(tpl);
                          }
                        }}
                        style={{ display: 'flex', flexDirection: 'column', gap: 14, cursor: 'pointer', height: '100%' }}
                      >
                        {/* Card frame 160px tall (was 240): a 99×42mm label
                            at 92% fill is ~110px tall, so a 240px frame left
                            it floating in a big dotted box. 160px keeps the
                            label at ~70% of the frame height while tall and
                            square labels still fill ~92%. */}
                        <LabelPreview data={randomSampleForTemplate(tpl)} preset={sheet || SHEET_PRESETS[0]} frameHeight={160} />
                        <div style={{ flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
                          {/* Mono meta line: category · label size, then the
                              per-sheet line — the card's spec, never cropped. */}
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'var(--ink-secondary)', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }}>
                            <span style={{ fontWeight: 600, color: group.chipColor }}>{tpl.category}</span>
                            {' · '}
                            {sheet ? `${sheet.labelWidthMm}×${sheet.labelHeightMm} mm` : tpl.sheetId}
                          </div>
                          {sheet && perSheet !== null && (
                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-secondary)' }}>
                              {perSheet} label{perSheet === 1 ? '' : 's'} / sheet · {sheet.code}
                            </div>
                          )}
                          <h3 style={{ fontSize: 17, fontWeight: 600, margin: 0, lineHeight: 1.25, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{tpl.title}</h3>
                          <p style={{ fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.5, margin: 0, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{tpl.description}</p>
                        </div>
                        <div aria-hidden="true" style={{ borderTop: '1px solid var(--border-hairline)' }} />
                        <div style={{ display: 'flex', gap: 8 }}>
                          <span className="btn-vermilion" style={{ flex: 1, minHeight: 32 }} aria-hidden="true">
                            Open in Studio <ArrowRight size={15} />
                          </span>
                          <button
                            type="button"
                            className="btn-tactile"
                            style={{ minHeight: 32, padding: '6px 12px', flexShrink: 0 }}
                            title={`Print ${tpl.title} — opens the Studio and sends it to your printer`}
                            aria-label={`Print ${tpl.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenStudio(tpl, undefined, undefined, true);
                            }}
                            onKeyDown={(e) => e.stopPropagation()}
                          >
                            <Printer size={15} /> Print
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {JOB_GROUPS.every((g) => g.templateIds.map((id) => STARTER_TEMPLATES.find((t) => t.id === id)).filter(matches).length === 0) && (
            <p style={{ fontSize: 14, color: 'var(--ink-secondary)' }}>
              No templates match “{searchQuery}”. Try a different word — e.g. FSSAI, barcode, courier.
            </p>
          )}
        </section>

        {/* FAQ — the questions every label maker asks first */}
        <section id="faq" style={{ marginBottom: 64 }}>
          <h2 style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.025em', margin: '0 0 6px' }}>
            Questions, answered
          </h2>
          <p style={{ fontSize: 14, color: 'var(--ink-secondary)', margin: '0 0 20px' }}>
            Alignment, barcodes, QR stickers, expiry dates and thermal printers — the short version.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {FAQ_ITEMS.map((item, i) => {
              const open = openFaq === i;
              return (
                <div key={item.q} className="tactile-card" style={{ padding: 0, overflow: 'hidden' }}>
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-controls={`faq-panel-${i}`}
                    onClick={() => setOpenFaq(open ? null : i)}
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, width: '100%', padding: '16px 20px', background: 'none', border: 'none', cursor: 'pointer', fontSize: 15, fontWeight: 600, textAlign: 'left', color: 'var(--ink-primary)' }}
                  >
                    <span>{item.q}</span>
                    <ChevronDown size={18} style={{ flexShrink: 0, transform: open ? 'rotate(180deg)' : undefined, transition: 'transform 150ms ease' }} />
                  </button>
                  {open && (
                    <div id={`faq-panel-${i}`} style={{ padding: '0 20px 18px', fontSize: 14, color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer style={{ maxWidth: 1200, width: '100%', margin: '0 auto', padding: '8px 24px 24px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 32, justifyContent: 'space-between', borderTop: '1px solid var(--border-hairline)', paddingTop: 28 }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 10 }}>Start from a generator</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
              {quickTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    const tpl = STARTER_TEMPLATES.find((x) => x.id === t.id);
                    if (tpl) onOpenStudio(tpl);
                  }}
                  style={{ background: 'none', border: 'none', padding: '4px 0', cursor: 'pointer', fontSize: 14, color: 'var(--ink-secondary)', textAlign: 'left' }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <div style={{ maxWidth: 460 }}>
            <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 10 }}>Print first, ask later</div>
            <p style={{ fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.6, margin: 0 }}>
              Uplyt is free and local-first: your brand names, prices and addresses are rendered
              in your browser and never uploaded — unless you sign in to sync presets. Label
              rules (FSSAI, MRP, barcodes) change by product and country, so check your local
              requirements before you print a run.
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginTop: 28, paddingTop: 16, borderTop: '1px solid var(--border-hairline)', fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-muted)' }}>
          <span>UPLYT — MAKE IT · PRINT IT · PEEL IT</span>
          <span>FREE · NO SIGN-UP · NOTHING UPLOADS</span>
        </div>
      </footer>

    </div>
  );
};
