import React, { useMemo, useState } from 'react';
import { ArrowRight, Crop, Dices, Printer, Search, Sparkles } from 'lucide-react';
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
];


export const LandingView: React.FC<LandingViewProps> = ({ onOpenStudio, onOpenCropper }) => {
  const [brand, setBrand] = useState('');
  const [product, setProduct] = useState('');
  const [mrp, setMrp] = useState('');
  const [quickTemplateId, setQuickTemplateId] = useState('fssai-pickle');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeJob, setActiveJob] = useState<string>('All');
  // 1-tap sample chips — random per load, seeded from the random-samples
  // engine. Never fixed names.
  const sampleChips = useMemo(() => randomSampleChips(4), []);
  // Quick-pick template tabs — top templates; tapping one opens the Studio.
  const quickTabs = useMemo(
    () => [
      { label: 'QR Care Card', id: 'candle-care' },
      { label: '4×6 Thermal', id: 'thermal-packing-slip' },
      { label: '65-Up MRP', id: 'mrp-batch-65up' },
      { label: 'Speed Post', id: 'speed-post-4up' },
      { label: 'FSSAI', id: 'fssai-pickle' },
      { label: 'Avery 5371', id: STARTER_TEMPLATES.find((t) => t.sheetId === 'avery-5371')?.id || 'apparel-care-tag' },
    ],
    []
  );

  const quickTpl = STARTER_TEMPLATES.find((t) => t.id === quickTemplateId) || STARTER_TEMPLATES[0];
  const quickSheet = SHEET_PRESETS.find((s) => s.id === quickTpl.sheetId) || SHEET_PRESETS[0];
  // Hero preview base: the template's deterministic random sample — never
  // the fixed demo identity. The typed fields override it when filled.
  const quickSample = useMemo(() => randomSampleForTemplate(quickTpl), [quickTpl]);

  const openQuick = () => {
    const tpl = quickTpl;
    onOpenStudio(tpl, undefined, {
      brandName: brand.trim() || quickSample.brandName,
      title: product.trim() || quickSample.title,
      mrp: mrp.trim() || quickSample.mrp,
    });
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
          padding: '20px 24px',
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
        <nav style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <a href="#templates" className="header-nav-link" style={{ textDecoration: 'none', color: 'var(--ink-secondary)', fontSize: 14, fontWeight: 500, padding: '8px 12px' }}>
            Templates
          </a>
          {onOpenCropper && (
            <button
              className="btn-tactile"
              style={{ padding: '8px 14px', fontSize: 13 }}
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

      <main style={{ maxWidth: 1200, width: '100%', margin: '0 auto', padding: '24px' }}>
        {/* Hero — one job: make a label in seconds */}
        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))',
            gap: 36,
            alignItems: 'center',
            paddingTop: 12,
            paddingBottom: 40,
          }}
        >
          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '6px 14px',
                borderRadius: 999,
                background: 'var(--bg-surface-primary)',
                border: '1px solid var(--border-hairline)',
                boxShadow: 'var(--shadow-tactile-raised)',
                fontSize: 12,
                fontFamily: 'var(--font-mono)',
                color: 'var(--ink-secondary)',
                marginBottom: 20,
              }}
            >
              <Sparkles size={13} color="var(--accent-orange-solid)" />
              Avery · Oddy A4 · Thermal · Zero Server Upload
            </div>
            <h1
              style={{
                fontSize: 'clamp(38px, 5vw, 54px)',
                fontWeight: 600,
                letterSpacing: '-0.035em',
                lineHeight: 1.04,
                margin: '0 0 18px 0',
              }}
            >
              Type your product once. Print aligned sheets in 60s.
            </h1>
            <p style={{ fontSize: 16, lineHeight: 1.55, color: 'var(--ink-secondary)', margin: '0 0 28px 0', maxWidth: 500 }}>
              FSSAI food labels, UPI &amp; WhatsApp QR stickers, Amazon FNSKU tags and courier
              labels — rendered 100% locally in your browser at exact millimetre scale.
            </p>

            {/* Quick-pick template tabs — tap one to open it in the Studio */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 20 }} role="group" aria-label="Quick-pick templates">
              {quickTabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="btn-tactile"
                  style={{ padding: '8px 14px', fontSize: 13, minHeight: 44, background: quickTemplateId === t.id ? 'var(--bg-surface-recessed)' : undefined }}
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

            {/* Instant generator — 3 fields, one button */}
            <div className="tactile-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ fontWeight: 600, fontSize: 15 }}>Make a label right now</div>
              {/* 1-tap sample chips — random per load, never fixed names */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                <span style={{ fontSize: 12, color: 'var(--ink-secondary)', alignSelf: 'center' }}>1-tap sample:</span>
                {sampleChips.map((c, i) => (
                  <button
                    key={i}
                    type="button"
                    className="btn-tactile"
                    style={{ padding: '6px 12px', fontSize: 12, minHeight: 36 }}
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
              <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                Brand / Store Name
                <input className="input-recessed-box" style={{ marginTop: 6 }} value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="e.g. Your Brand Co." />
              </label>
              <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                Product
                <input className="input-recessed-box" style={{ marginTop: 6 }} value={product} onChange={(e) => setProduct(e.target.value)} placeholder="e.g. Mixed Pickle" />
              </label>
              <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>
                MRP (Rs.) — optional
                <input className="input-recessed-box" style={{ marginTop: 6 }} value={mrp} onChange={(e) => setMrp(e.target.value)} placeholder="e.g. 299" inputMode="numeric" />
              </label>
              <button className="btn-vermilion" style={{ width: '100%' }} onClick={openQuick}>
                Make my label <ArrowRight size={16} />
              </button>
              <button className="btn-tactile" style={{ width: '100%' }} onClick={surpriseMe}>
                <Dices size={15} /> Surprise me — random sample
              </button>
            </div>
          </div>

          {/* Live preview — what you typed, as a real label */}
          <div className="tactile-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-secondary)' }}>
                LIVE PREVIEW · {quickSheet.labelWidthMm} × {quickSheet.labelHeightMm} MM
              </span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: '#15803D', fontWeight: 600 }}>● 1:1 SCALE</span>
            </div>
            <LabelPreview
              variant="hero"
              data={{
                ...quickSample,
                brandName: brand.trim() || quickSample.brandName,
                title: product.trim() || quickSample.title,
                mrp: mrp.trim() || quickSample.mrp,
              }}
              preset={quickSheet}
            />
            <p style={{ fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.5, margin: '16px 0 0' }}>
              Nothing uploads. Your brand, prices and addresses never leave this device unless
              you sign in to sync presets.
            </p>
          </div>
        </section>

        <hr className="dotted-divider" />

        {/* Stats strip — every number is the true count for this build.
            Headings are Fraunces (display serif), not stretched mono. */}
        <section aria-label="Uplyt at a glance" style={{ marginBottom: 56 }}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(180px, 100%), 1fr))',
              gap: 16,
            }}
          >
            {[
              { n: `${STARTER_TEMPLATES.length} Templates`, sub: 'Food, retail, shipping, pharma, jewellery, farm, safety, office & digital' },
              { n: `${SHEET_PRESETS.length} Formats`, sub: 'Avery, Oddy ST-4/24/40/65, 4×6" & Custom Sheets' },
              { n: 'EAN · UPC · 128', sub: 'Vector retail & FNSKU barcodes, Smart QR & FSSAI marks' },
              { n: 'PDF · PNG · SVG', sub: '1-Click Browser Print, 300 DPI Cricut PNG & Batch ZIP' },
              { n: '0.5 mm', sub: 'Saved printer calibration profiles + multi-page CSV merge' },
            ].map((s) => (
              <div key={s.n} className="tactile-card" style={{ padding: '18px 20px' }}>
                <div style={{ fontFamily: 'var(--font-serif)', fontWeight: 600, fontSize: 22, letterSpacing: '-0.01em', lineHeight: 1.15 }}>
                  {s.n}
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)', lineHeight: 1.5, marginTop: 6 }}>{s.sub}</div>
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

        {/* Stepped format bar */}
        <section style={{ marginBottom: 56 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 14 }}>
            <h2 style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em', margin: 0 }}>Calibrated Sheet Geometries</h2>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-muted)' }}>Click a sheet standard to launch</span>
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
                style={{ padding: '7px 14px', fontSize: 13, minHeight: 44 }}
                onClick={() => setActiveJob(job)}
              >
                {job === 'All' ? 'All jobs' : JOB_GROUPS.find((g) => g.id === job)?.title}
              </button>
            ))}
          </div>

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
                        style={{ display: 'flex', flexDirection: 'column', gap: 16, cursor: 'pointer', height: '100%' }}
                      >
                        <LabelPreview data={randomSampleForTemplate(tpl)} preset={sheet || SHEET_PRESETS[0]} frameHeight={240} />
                        <div style={{ flex: '1 1 auto', minHeight: 0 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                            <span style={{ fontSize: 11, fontWeight: 600, color: group.chipColor, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                              {tpl.category}
                            </span>
                            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-secondary)', background: 'var(--bg-surface-recessed)', padding: '3px 8px', borderRadius: 6, whiteSpace: 'nowrap' }}>
                              {sheet ? `${sheet.labelWidthMm}×${sheet.labelHeightMm} mm` : tpl.sheetId}
                            </span>
                          </div>
                          <h3 style={{ fontSize: 17, fontWeight: 600, margin: '0 0 8px', lineHeight: 1.25, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{tpl.title}</h3>
                          <p style={{ fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.5, margin: '0 0 12px', display: '-webkit-box', WebkitLineClamp: 1, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{tpl.description}</p>
                          {sheet && perSheet !== null && (
                            <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-secondary)' }}>
                              {perSheet} label{perSheet === 1 ? '' : 's'} / sheet · {sheet.code}
                            </div>
                          )}
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <span className="btn-vermilion" style={{ flex: 1, minHeight: 44 }} aria-hidden="true">
                            Open in Studio <ArrowRight size={15} />
                          </span>
                          <button
                            type="button"
                            className="btn-tactile"
                            style={{ minHeight: 44, padding: '8px 14px', flexShrink: 0 }}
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
      </main>

    </div>
  );
};
