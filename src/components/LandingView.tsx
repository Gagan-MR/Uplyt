import React, { useState } from 'react';
import {
  ArrowRight,
  Search,
  Sparkles,
  CheckCircle2,
  Sliders,
  QrCode,
  FileCheck2,
  Layers,
} from 'lucide-react';
import {
  SHEET_PRESETS,
  STARTER_TEMPLATES,
  StarterTemplate,
} from '../engine/sheetPresets';

interface LandingViewProps {
  onOpenStudio: (template?: StarterTemplate, customBrand?: string) => void;
}

export const LandingView: React.FC<LandingViewProps> = ({ onOpenStudio }) => {
  const [sandboxBrand, setSandboxBrand] = useState('CEDAR & WICK STUDIO');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('All');

  const categories = [
    'All',
    'Craft & D2C',
    'FSSAI Food & Pickle',
    'WhatsApp & UPI QR',
    'SKU & Barcodes',
    'Amazon FBA',
    'E-Commerce Dispatch',
    'Thank-You & Care',
    'Skincare & Soap',
    'Bakery & Allergen',
    'Warehouse & Batch',
    'Retail POS',
    'Round Jar Lids',
  ];

  const filteredTemplates = STARTER_TEMPLATES.filter((t) => {
    const matchesCat = activeCategory === 'All' || t.category === activeCategory;
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      !q ||
      t.title.toLowerCase().includes(q) ||
      t.description.toLowerCase().includes(q) ||
      t.sheetId.toLowerCase().includes(q);
    return matchesCat && matchesSearch;
  });

  return (
    <div className="tactile-shell">
      {/* Top Header */}
      <header
        style={{
          maxWidth: 1200,
          width: '100%',
          margin: '0 auto',
          padding: '20px 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: 'var(--step-1-obsidian)',
              color: '#FFFFFF',
              display: 'grid',
              placeItems: 'center',
              fontFamily: 'var(--font-mono)',
              fontWeight: 600,
              fontSize: 14,
              boxShadow: 'var(--shadow-tactile-raised)',
            }}
          >
            U/
          </div>
          <span style={{ fontWeight: 600, fontSize: 18, letterSpacing: '-0.03em' }}>
            Uplyt
          </span>
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              color: 'var(--ink-secondary)',
              background: 'var(--bg-surface-recessed)',
              padding: '3px 8px',
              borderRadius: 999,
            }}
          >
            v1.0 · Local-First
          </span>
        </div>

        <nav style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <a
            href="#templates"
            style={{
              textDecoration: 'none',
              color: 'var(--ink-secondary)',
              fontSize: 14,
              fontWeight: 500,
              padding: '8px 12px',
            }}
          >
            Templates
          </a>
          <button className="btn-vermilion" onClick={() => onOpenStudio()}>
            Open Studio <ArrowRight size={16} />
          </button>
        </nav>
      </header>

      {/* Main Container */}
      <main style={{ maxWidth: 1200, width: '100%', margin: '0 auto', padding: '24px' }}>
        {/* Hero 2-Column Split */}
        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
            gap: 36,
            alignItems: 'center',
            paddingTop: 12,
            paddingBottom: 24,
          }}
        >
          {/* Left Column */}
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
              Avery · Oddy A4 · 4×6 Thermal · Zero Server Upload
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

            <p
              style={{
                fontSize: 16,
                lineHeight: 1.55,
                color: 'var(--ink-secondary)',
                margin: '0 0 28px 0',
                maxWidth: 500,
              }}
            >
              Build FSSAI food labels, UPI & WhatsApp reorder QR stickers, Amazon FNSKU
              tags, and double-sided care cards—rendered 100% locally in your browser at
              exact millimeter scale.
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <button
                className="btn-vermilion"
                onClick={() => onOpenStudio(STARTER_TEMPLATES[0], sandboxBrand)}
              >
                Launch Label Studio <ArrowRight size={16} />
              </button>
              <a href="#templates" className="btn-tactile" style={{ textDecoration: 'none' }}>
                Explore Presets
              </a>
            </div>
          </div>

          {/* Right Column: Live Tactile Sandbox */}
          <div className="tactile-card" style={{ position: 'relative' }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 14,
              }}
            >
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  color: 'var(--ink-secondary)',
                }}
              >
                LIVE PREVIEW · AVERY 5371 (88.9 × 50.8 MM)
              </span>
              <span
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  color: '#15803D',
                  fontWeight: 600,
                }}
              >
                ● 1:1 VECTOR SCALE
              </span>
            </div>

            {/* Simulated Physical Label */}
            <div
              style={{
                background: '#FFFFFF',
                border: '1.5px solid rgba(17,18,21,0.14)',
                borderRadius: 12,
                padding: 20,
                marginBottom: 18,
                boxShadow: '0 6px 18px rgba(17,18,21,0.06)',
              }}
            >
              <div
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  fontWeight: 600,
                  letterSpacing: '0.06em',
                  color: 'var(--accent-orange-solid)',
                  marginBottom: 6,
                }}
              >
                {sandboxBrand || 'YOUR BRAND NAME'}
              </div>
              <div style={{ fontSize: 18, fontWeight: 600, marginBottom: 4 }}>
                Soy Candle Care & Safety Guide
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginBottom: 12 }}>
                100% Natural Soy Wax · Hand-Poured Small Batch
              </div>
              <div
                style={{
                  fontSize: 12,
                  lineHeight: 1.5,
                  color: 'var(--ink-primary)',
                  background: 'var(--bg-canvas-base)',
                  padding: '10px 12px',
                  borderRadius: 8,
                }}
              >
                • First burn: allow wax to melt to jar edge (2–3 hrs).
                <br />
                • Trim wick to 1/4&quot; before every relight.
                <br />• Burn max 4 hours at a time.
              </div>
            </div>

            {/* Recessed Input Well */}
            <label
              style={{
                display: 'block',
                fontSize: 12,
                fontWeight: 500,
                color: 'var(--ink-secondary)',
                marginBottom: 8,
              }}
            >
              Test your shop name live:
            </label>
            <div className="input-recessed">
              <input
                type="text"
                value={sandboxBrand}
                onChange={(e) => setSandboxBrand(e.target.value)}
                placeholder="Type your shop or brand name..."
              />
              <button
                className="input-icon-well"
                style={{ border: 'none', cursor: 'pointer' }}
                onClick={() => onOpenStudio(STARTER_TEMPLATES[0], sandboxBrand)}
                title="Customize in Studio"
              >
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </section>

        <hr className="dotted-divider" />

        {/* Stepped 5-Format Bar (Inspired directly by your reference swatch ramp) */}
        <section style={{ marginBottom: 40 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'baseline',
              marginBottom: 14,
            }}
          >
            <h2 style={{ fontSize: 18, fontWeight: 600, letterSpacing: '-0.02em', margin: 0 }}>
              Calibrated Sheet Geometries
            </h2>
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ink-muted)' }}>
              Click a sheet standard to launch
            </span>
          </div>

          <div className="stepped-bar">
            {SHEET_PRESETS.slice(0, 5).map((sheet) => (
              <button
                key={sheet.id}
                className="stepped-segment"
                onClick={() => {
                  const matched =
                    STARTER_TEMPLATES.find((t) => t.sheetId === sheet.id) || STARTER_TEMPLATES[0];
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

        {/* Searchable Template Directory */}
        <section id="templates" style={{ marginBottom: 48 }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 16,
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 20,
            }}
          >
            <div>
              <h2 style={{ fontSize: 22, fontWeight: 600, letterSpacing: '-0.025em', margin: 0 }}>
                Production-Ready Templates
              </h2>
              <p style={{ fontSize: 14, color: 'var(--ink-secondary)', margin: '4px 0 0' }}>
                Pre-configured margins, FSSAI marks, and scannable vector barcodes.
              </p>
            </div>

            <div className="input-recessed" style={{ minWidth: 280 }}>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search FSSAI, Oddy, FNSKU..."
              />
              <div className="input-icon-well">
                <Search size={15} />
              </div>
            </div>
          </div>

          {/* Filter Chips */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 24 }}>
            {categories.map((cat) => (
              <button
                key={cat}
                className={`btn-tactile ${activeCategory === cat ? 'active' : ''}`}
                style={{ padding: '7px 14px', fontSize: 13 }}
                onClick={() => setActiveCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Cards Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
              gap: 20,
            }}
          >
            {filteredTemplates.map((tpl) => {
              const sheet = SHEET_PRESETS.find((s) => s.id === tpl.sheetId);
              return (
                <div
                  key={tpl.id}
                  className="tactile-card"
                  style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}
                >
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 12,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 600,
                          color: 'var(--accent-orange-solid)',
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                        }}
                      >
                        {tpl.category}
                      </span>
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: 11,
                          color: 'var(--ink-secondary)',
                          background: 'var(--bg-surface-recessed)',
                          padding: '3px 8px',
                          borderRadius: 6,
                        }}
                      >
                        {sheet ? `${sheet.labelWidthMm}×${sheet.labelHeightMm}mm` : tpl.sheetId}
                      </span>
                    </div>

                    <h3 style={{ fontSize: 17, fontWeight: 600, margin: '0 0 8px' }}>{tpl.title}</h3>
                    <p
                      style={{
                        fontSize: 13,
                        color: 'var(--ink-secondary)',
                        lineHeight: 1.5,
                        margin: '0 0 20px',
                      }}
                    >
                      {tpl.description}
                    </p>
                  </div>

                  <button
                    className="btn-tactile"
                    style={{ width: '100%', justifyContent: 'space-between' }}
                    onClick={() => onOpenStudio(tpl)}
                  >
                    <span>Customize in Studio</span>
                    <ArrowRight size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* Engineering Pillars */}
        <section
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: 16,
            marginBottom: 40,
          }}
        >
          {[
            {
              icon: <QrCode size={18} />,
              title: 'Static UPI & WhatsApp QRs',
              desc: 'Direct upi://pay and wa.me links with zero third-party redirects or expiry.',
            },
            {
              icon: <FileCheck2 size={18} />,
              title: 'FSSAI & Legal Metrology',
              desc: 'Vector Veg/Non-Veg marks, 14-digit license, MRP Rs., and auto expiry math.',
            },
            {
              icon: <Layers size={18} />,
              title: 'Partial-Sheet Slot Skipping',
              desc: 'Click already-peeled slots on Page 1 so half-used sticker sheets never go to waste.',
            },
            {
              icon: <Sliders size={18} />,
              title: '0.5 mm Printer Calibration',
              desc: 'Dial in X/Y printer feed drift and save profiles locally in your browser.',
            },
          ].map((feat, idx) => (
            <div key={idx} className="tactile-card" style={{ padding: 20 }}>
              <div
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 10,
                  background: 'var(--bg-surface-recessed)',
                  display: 'grid',
                  placeItems: 'center',
                  marginBottom: 12,
                }}
              >
                {feat.icon}
              </div>
              <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 6 }}>{feat.title}</div>
              <div style={{ fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
                {feat.desc}
              </div>
            </div>
          ))}
        </section>
      </main>

      {/* Bottom Calibrated Ruler (Matching Reference Footer) */}
      <footer className="calibration-ruler">
        {Array.from({ length: 12 }, (_, i) => (
          <div key={i} className="ruler-tick">
            <span>{i + 1}</span>
          </div>
        ))}
      </footer>
    </div>
  );
};