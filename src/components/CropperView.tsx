import React, { useRef, useState } from 'react';
import { ArrowLeft, ChevronDown, Download, MessageCircle, Printer, Upload } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import { LabelData, STARTER_TEMPLATES, StarterTemplate } from '../engine/sheetPresets';
import {
  MARKETPLACE_CROPS,
  OUTPUT_OPTIONS,
  buildCroppedPdf,
  buildSampleShippingPdf,
  detectLabelBox,
  keptBoxMm,
  renderPagePreview,
} from '../engine/cropper';
import type { CropBox, CropperMarketplace, CropperOutput } from '../engine/cropper';

// pdf.js worker (bundled via Vite ?url).
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

interface CropperViewProps {
  onBackHome: () => void;
  onOpenStudio: (template?: StarterTemplate, customBrand?: string, customData?: Partial<LabelData>, autoPrint?: boolean) => void;
}

interface LoadedFile {
  name: string;
  bytes: Uint8Array;
  pages: number;
  boxes: CropBox[];
  detected: boolean[];
  preview: string;
  hint: string;
}

const SAVED_KEY = 'uplyt_saved_crops';

export const CropperView: React.FC<CropperViewProps> = ({ onBackHome, onOpenStudio }) => {
  const [marketplace, setMarketplace] = useState<CropperMarketplace>('meesho');
  const [files, setFiles] = useState<LoadedFile[]>([]);
  const [crop, setCrop] = useState<CropBox>(MARKETPLACE_CROPS.meesho.box);
  const [output, setOutput] = useState<CropperOutput['kind']>('thermal-4x6');
  const [pagesFilter, setPagesFilter] = useState<'all' | 'odd' | 'even'>('all');
  const [autoRotate, setAutoRotate] = useState(true);
  const [groupByCourier, setGroupByCourier] = useState(false);
  const [prependPicklist, setPrependPicklist] = useState(false);
  const [skipSlots, setSkipSlots] = useState(0);
  const [tab, setTab] = useState<'visual' | 'live'>('visual');
  const [showFineTune, setShowFineTune] = useState(false);
  const [showFaq, setShowFaq] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [savedCrops, setSavedCrops] = useState<Record<string, CropBox>>(() => {
    try {
      return JSON.parse(localStorage.getItem(SAVED_KEY) || '{}') as Record<string, CropBox>;
    } catch {
      return {};
    }
  });
  const fileRef = useRef<HTMLInputElement>(null);

  const totalInputPages = files.reduce((s, f) => s + f.pages, 0);
  const kept = keptBoxMm(crop);
  const perPage = output === 'thermal-4x6' || output === 'tight' ? 1 : output === '4up-a4' ? 4 : 2;
  const outputPages = Math.max(0, Math.ceil((totalInputPages - (output === '4up-a4' || output === '2up-a4' ? skipSlots : 0)) / perPage)) + (prependPicklist ? 1 : 0);

  const loadFiles = async (list: FileList | File[]) => {
    const arr = Array.from(list).filter((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
    if (arr.length === 0) {
      setNote('Please drop PDF files — marketplace shipping PDFs only.');
      return;
    }
    setBusy(true);
    const loaded: LoadedFile[] = [];
    for (const f of arr) {
      try {
        const bytes = new Uint8Array(await f.arrayBuffer());
        /* pdfjs transfers the buffer to its worker (detaching it) — pass
           a COPY so the original bytes stay valid for pdf-lib's
           buildCroppedPdf later. Without this the output build failed
           with "No PDF header found" on a zero-length buffer. */
        const doc = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
        const boxes: CropBox[] = [];
        const detected: boolean[] = [];
        let hint = '';
        let preview = '';
        for (let i = 0; i < doc.numPages; i++) {
          const page = await doc.getPage(i + 1);
          const det = await detectLabelBox(page, MARKETPLACE_CROPS[marketplace].box);
          boxes.push(det.box);
          detected.push(det.detected);
          if (i === 0) {
            hint = det.hint;
            preview = await renderPagePreview(page);
          }
        }
        loaded.push({ name: f.name, bytes, pages: doc.numPages, boxes, detected, preview, hint });
      } catch (err) {
        // Surface the real error, not just "is it a valid PDF?" — a
        // worker/config failure looks identical to a corrupt file
        // otherwise, and the user cannot tell which it is.
        const msg = err instanceof Error ? err.message : String(err);
        console.error('[Cropper] load failed for', f.name, err);
        setNote(`Could not read ${f.name} — ${msg.slice(0, 120)}`);
      }
    }
    setFiles((prev) => [...prev, ...loaded]);
    if (loaded.length > 0) {
      setCrop(loaded[0].boxes[0]);
      setNote(`${loaded.length} file(s) loaded — ${loaded.reduce((s, f) => s + f.pages, 0)} page(s). Check the green kept region before downloading.`);
    }
    setBusy(false);
  };

  const loadSample = async () => {
    setBusy(true);
    const bytes = await buildSampleShippingPdf();
    const file = new File([bytes as unknown as BlobPart], 'sample-shipping-4-orders.pdf', { type: 'application/pdf' });
    await loadFiles([file]);
    setBusy(false);
  };

  const saveCrop = () => {
    const next = { ...savedCrops, [marketplace]: crop };
    setSavedCrops(next);
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
    setNote(`Crop saved for ${MARKETPLACE_CROPS[marketplace].label} — it will be your default next time.`);
  };

  const buildOutput = async (): Promise<{ bytes: Uint8Array; labelCount: number; outputPages: number } | null> => {
    if (files.length === 0) {
      setNote('Drop a shipping PDF first.');
      return null;
    }
    setBusy(true);
    try {
      const sources = files.map((f) => ({
        bytes: f.bytes,
        boxes: f.boxes.map(() => crop),
        pages: pagesFilter,
      }));
      const result = await buildCroppedPdf({
        sources,
        output: { kind: output },
        autoRotate,
        groupByCourier,
        prependPicklist,
        skipSlotsPage1: output === '4up-a4' || output === '2up-a4' ? skipSlots : 0,
        picklistLines: prependPicklist
          ? files.flatMap((f, i) => [`${f.name} — ${f.pages} label(s)`])
          : undefined,
      });
      return result;
    } catch (err) {
      console.error('[Cropper] build output failed', err);
      const msg = err instanceof Error ? err.message : String(err);
      setNote(`Could not build the output PDF — ${msg.slice(0, 120)}`);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const downloadOutput = async () => {
    const result = await buildOutput();
    if (!result) return;
    const blob = new Blob([result.bytes as unknown as BlobPart], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Uplyt-cropped-labels-${output}.pdf`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNote(`Downloaded — ${result.labelCount} cropped label(s) on ${result.outputPages} page(s). Barcodes stay vector.`);
  };

  const shareOutput = async () => {
    const result = await buildOutput();
    if (!result) return;
    const file = new File([result.bytes as unknown as BlobPart], `Uplyt-cropped-labels-${output}.pdf`, { type: 'application/pdf' });
    const msg = `Here's my cropped shipping labels — ${result.labelCount} label(s), ready to print.`;
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], text: msg, title: 'Cropped shipping labels' });
        setNote('Shared via your device share sheet.');
      } catch {
        setNote('Share was cancelled.');
      }
    } else {
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank');
      setNote('PDF downloaded — attach it in the WhatsApp chat that just opened. The PDF was not sent automatically.');
    }
  };

  const first = files[0];
  const keptTopPct = crop.top;
  const keptHeightPct = 100 - crop.top - crop.bottom;
  const keptLeftPct = crop.left;
  const keptWidthPct = 100 - crop.left - crop.right;

  return (
    <div className="tactile-shell" style={{ paddingLeft: 24, paddingBottom: 26 }}>
      <header style={{ maxWidth: 1200, width: '100%', margin: '0 auto', padding: '20px 24px', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <button className="btn-tactile" style={{ padding: '8px 14px' }} onClick={onBackHome}>
          <ArrowLeft size={15} /> Back
        </button>
        <div>
          <div style={{ fontWeight: 600, fontSize: 20, letterSpacing: '-0.02em' }}>Marketplace Label Cropper</div>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-secondary)', marginTop: 2 }}>
            100% local in browser · zero server upload · crisp vector barcodes · free &amp; no login
          </div>
        </div>
      </header>

      <main style={{ maxWidth: 1200, width: '100%', margin: '0 auto', padding: '0 24px 24px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(340px, 100%), 1fr))', gap: 24, alignItems: 'start' }}>
          {/* Left column — 3 steps */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Step 1 — drop PDFs */}
            <div className="tactile-card" style={{ padding: 18 }}>
              <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 8 }}>1. Drop shipping label PDFs</div>
              <div
                role="button"
                tabIndex={0}
                aria-label="Drop shipping label PDFs"
                onClick={() => fileRef.current?.click()}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileRef.current?.click(); }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); void loadFiles(e.dataTransfer.files); }}
                style={{
                  border: '2px dashed rgba(17,18,21,0.25)', borderRadius: 14, padding: '24px 16px',
                  textAlign: 'center', cursor: 'pointer', color: 'var(--ink-secondary)', fontSize: 13, lineHeight: 1.6,
                }}
              >
                <Upload size={20} style={{ display: 'block', margin: '0 auto 8px' }} />
                Drop A4 shipping PDFs here, or click to browse.
                <br />
                Supports bulk multi-page PDFs &amp; merging multiple files · never uploaded.
              </div>
              <input ref={fileRef} type="file" accept="application/pdf,.pdf" multiple style={{ display: 'none' }} onChange={(e) => { if (e.target.files) void loadFiles(e.target.files); e.target.value = ''; }} />
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <button className="btn-tactile" style={{ padding: '7px 12px', fontSize: 12 }} onClick={() => void loadSample()} disabled={busy}>
                  Try Sample PDF (4 orders)
                </button>
                {files.length > 0 && (
                  <button className="btn-tactile" style={{ padding: '7px 12px', fontSize: 12 }} onClick={() => setFiles([])}>
                    Clear files
                  </button>
                )}
              </div>
            </div>

            {/* Step 2 — marketplace preset */}
            <div className="tactile-card" style={{ padding: 18 }}>
              <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 8 }}>2. Marketplace preset</div>
              <div className="segmented-group segmented-group--cols-3">
                {(Object.keys(MARKETPLACE_CROPS) as CropperMarketplace[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`segmented-option ${marketplace === m ? 'selected' : ''}`}
                    onClick={() => {
                      setMarketplace(m);
                      const saved = savedCrops[m];
                      setCrop(saved || MARKETPLACE_CROPS[m].box);
                    }}
                  >
                    {MARKETPLACE_CROPS[m].label}
                  </button>
                ))}
              </div>
              <p style={{ fontSize: 12.5, color: 'var(--ink-secondary)', lineHeight: 1.55, margin: '10px 0 0' }}>
                {MARKETPLACE_CROPS[marketplace].note}
                {!MARKETPLACE_CROPS[marketplace].measured && (
                  <span style={{ color: '#B45309' }}> Default is an estimate — adjust the crop box if the label looks wrong.</span>
                )}
              </p>
              <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
                <button className="btn-tactile" style={{ padding: '7px 12px', fontSize: 12 }} onClick={saveCrop}>
                  Save Current Crop
                </button>
                <span style={{ fontSize: 12, color: 'var(--ink-secondary)', alignSelf: 'center' }}>
                  My Saved Portal Crops: {Object.keys(savedCrops).length > 0 ? Object.keys(savedCrops).join(', ') : 'none yet'}
                </span>
              </div>
            </div>

            {/* Step 3 — output */}
            <div className="tactile-card" style={{ padding: 18 }}>
              <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 8 }}>3. Output sheet / thermal printer</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {OUTPUT_OPTIONS.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setOutput(o.id)}
                    className={`choice-card ${output === o.id ? 'selected' : ''}`}
                    aria-pressed={output === o.id}
                    style={{ textAlign: 'left', padding: '10px 12px' }}
                  >
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{o.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>{o.blurb}</div>
                  </button>
                ))}
              </div>
              <div style={{ marginTop: 12 }}>
                <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>Pages to Include</span>
                <div className="segmented-group" style={{ marginTop: 6 }}>
                  {([['all', 'All Pages'], ['odd', 'Odd Only'], ['even', 'Even Only']] as const).map(([v, label]) => (
                    <button key={v} type="button" className={`segmented-option ${pagesFilter === v ? 'selected' : ''}`} onClick={() => setPagesFilter(v)}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={autoRotate} onChange={(e) => setAutoRotate(e.target.checked)} />
                  Auto-rotate to fill slot
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={groupByCourier} onChange={(e) => setGroupByCourier(e.target.checked)} />
                  Group by Courier (Valmo / Delhivery / Ekart)
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                  <input type="checkbox" checked={prependPicklist} onChange={(e) => setPrependPicklist(e.target.checked)} />
                  Prepend Page 0 SKU Packing Picklist
                </label>
                {(output === '4up-a4' || output === '2up-a4') && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                    Skip used slots on Page 1:
                    <input type="number" min={0} max={perPage - 1} value={skipSlots} onChange={(e) => setSkipSlots(Math.max(0, Math.min(perPage - 1, parseInt(e.target.value, 10) || 0)))} style={{ width: 56, padding: '4px 8px', borderRadius: 8, border: '1px solid #ccc' }} />
                  </label>
                )}
              </div>
            </div>
          </div>

          {/* Right column — stats + preview */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="tactile-card" style={{ padding: 18 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))', gap: 12, textAlign: 'center' }}>
                {[
                  ['Input Pages', String(totalInputPages)],
                  ['Cropped Labels', String(totalInputPages)],
                  ['Output Pages', String(outputPages)],
                  ['Kept Label Box', `${kept.w} × ${kept.h} mm`],
                ].map(([label, value]) => (
                  <div key={label}>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 18, fontWeight: 600, letterSpacing: '-0.01em' }}>{value}</div>
                    <div style={{ fontSize: 11, color: 'var(--ink-secondary)' }}>{label}</div>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 16 }}>
                <button className="btn-vermilion" onClick={() => void downloadOutput()} disabled={busy || files.length === 0}>
                  <Download size={15} /> Upload PDF to Download
                </button>
                <button className="btn-tactile" onClick={() => void downloadOutput()} disabled={busy || files.length === 0}>
                  <Printer size={15} /> Print PDF
                </button>
                <button className="btn-tactile" onClick={() => void shareOutput()} disabled={busy || files.length === 0}>
                  <MessageCircle size={15} /> Share-WhatsApp
                </button>
              </div>
              {note && <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 10 }}>{note}</div>}
            </div>

            <div className="tactile-card" style={{ padding: 18 }}>
              <div className="segmented-group" style={{ marginBottom: 12 }}>
                {([['visual', 'Visual Crop Box'], ['live', 'Live Cropped PDF']] as const).map(([v, label]) => (
                  <button key={v} type="button" className={`segmented-option ${tab === v ? 'selected' : ''}`} onClick={() => setTab(v)}>
                    {label}
                  </button>
                ))}
              </div>
              {first ? (
                <div>
                  {tab === 'visual' ? (
                    <div style={{ position: 'relative', border: '1px solid var(--border-hairline)', borderRadius: 12, overflow: 'hidden' }}>
                      <img src={first.preview} alt="Source page preview" style={{ width: '100%', display: 'block' }} />
                      <div
                        style={{
                          position: 'absolute', left: `${keptLeftPct}%`, top: `${keptTopPct}%`,
                          width: `${keptWidthPct}%`, height: `${keptHeightPct}%`,
                          border: '2px solid #15803D', background: 'rgba(21,128,61,0.06)', boxSizing: 'border-box',
                        }}
                      />
                      <div
                        style={{
                          position: 'absolute', left: `${keptLeftPct}%`, top: `${keptTopPct + keptHeightPct}%`,
                          width: `${keptWidthPct}%`, height: `${100 - keptTopPct - keptHeightPct}%`,
                          background: 'rgba(185,28,28,0.18)', display: 'grid', placeItems: 'center',
                          color: '#B91C1C', fontSize: 12, fontWeight: 600,
                        }}
                      >
                        Tax Invoice (Auto-Removed)
                      </div>
                    </div>
                  ) : (
                    <div style={{ fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
                      Live cropped output preview renders after download — the output PDF keeps the source pages as vectors,
                      so barcodes stay sharp at printer DPI. Use the Visual Crop Box tab to check the kept region.
                    </div>
                  )}
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, marginTop: 10, color: 'var(--ink-secondary)' }}>
                    Kept: {kept.w} × {kept.h} mm · T {crop.top}% · B {crop.bottom}% · L {crop.left}% · R {crop.right}%
                    {first.hint ? ` · ${first.hint}` : ''}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowFineTune((v) => !v)}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', fontSize: 13, fontWeight: 600, padding: '10px 0 0' }}
                  >
                    Fine-Tune Crop Box (%) <ChevronDown size={14} style={{ transform: showFineTune ? 'rotate(180deg)' : undefined }} />
                  </button>
                  {showFineTune && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginTop: 10 }}>
                      {([['top', 'Top'], ['bottom', 'Bottom'], ['left', 'Left'], ['right', 'Right']] as const).map(([k, label]) => (
                        <div key={k}>
                          <label style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-secondary)' }}>{label} %</label>
                          <input
                            type="number"
                            min={0}
                            max={90}
                            step={0.5}
                            className="input-recessed-box"
                            value={crop[k]}
                            onChange={(e) => setCrop({ ...crop, [k]: Math.max(0, Math.min(90, parseFloat(e.target.value) || 0)) })}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.6 }}>
                  No PDF loaded yet — drop one above, or try the sample PDF (4 orders) to see the cropper work.
                </div>
              )}
            </div>
          </div>
        </div>

        {/* How it works + more tools + FAQ */}
        <section style={{ marginTop: 32 }}>
          <p className="section-eyebrow">Cropper</p><h2 className="section-title" style={{ marginBottom: 20 }}>How it works</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 16 }}>
            {[
              { n: '1', title: 'Drop your PDFs', desc: 'Meesho, Flipkart, Amazon or GlowRoad shipping PDFs — they never leave this device.' },
              { n: '2', title: 'Check the crop', desc: 'Uplyt finds the shipping label and shades the invoice pink. Adjust the box if it looks wrong.' },
              { n: '3', title: 'Download & print', desc: '4×6" thermal or 4-up A4, with vector barcodes that stay sharp at printer DPI.' },
            ].map((s) => (
              <div key={s.n} className="tactile-card" style={{ padding: 18 }}>
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 18, fontWeight: 600, color: 'var(--accent-orange-solid)' }}>{s.n}</div>
                <div style={{ fontWeight: 600, fontSize: 14, margin: '6px 0 4px' }}>{s.title}</div>
                <div style={{ fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.55 }}>{s.desc}</div>
              </div>
            ))}
          </div>
        </section>

        <section style={{ marginTop: 32 }}>
          <p className="section-eyebrow">Uplyt</p><h2 className="section-title" style={{ marginBottom: 20 }}>More free tools</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {(['meesho', 'flipkart', 'amazon'] as CropperMarketplace[]).map((m) => (
              <button key={m} className="btn-tactile" style={{ padding: '8px 14px', fontSize: 13 }} onClick={() => { setMarketplace(m); setCrop(MARKETPLACE_CROPS[m].box); }}>
                {MARKETPLACE_CROPS[m].label} Cropper
              </button>
            ))}
            <button className="btn-tactile" style={{ padding: '8px 14px', fontSize: 13 }} onClick={() => { const t = STARTER_TEMPLATES.find((x) => x.id === 'whatsapp-order-qr'); if (t) onOpenStudio(t); }}>
              WhatsApp Order Shipping Label
            </button>
            <button className="btn-tactile" style={{ padding: '8px 14px', fontSize: 13 }} onClick={() => { const t = STARTER_TEMPLATES.find((x) => x.id === 'mrp-batch-65up'); if (t) onOpenStudio(t); }}>
              65-Up MRP &amp; Barcode Tags
            </button>
            <button className="btn-tactile" style={{ padding: '8px 14px', fontSize: 13 }} onClick={() => { const t = STARTER_TEMPLATES.find((x) => x.id === 'fssai-pickle'); if (t) onOpenStudio(t, undefined, { language: 'hi' }); }}>
              Regional Languages
            </button>
          </div>
        </section>

        <section style={{ marginTop: 32 }}>
          <p className="section-eyebrow">FAQ</p><h2 className="section-title" style={{ marginBottom: 20 }}>Frequently asked</h2>
          {[
            { q: 'Do my PDFs upload anywhere?', a: 'No. Everything runs in your browser — the files never leave this device, and there is no account.' },
            { q: 'Will the barcode still scan after cropping?', a: 'Yes — the cropped pages are embedded as vectors, never rasterised, so barcodes stay sharp at printer DPI.' },
            { q: 'What if the crop is wrong?', a: 'The kept region is outlined in green and the removed invoice is shaded pink before you download. Adjust the crop box with Fine-Tune — Uplyt never silently crops the wrong half.' },
            { q: 'Which marketplaces work?', a: 'Meesho, Flipkart, Amazon and GlowRoad, plus a Custom preset. Meesho’s default crop is measured (top 42%); the others are best-estimate defaults you can adjust.' },
          ].map((f, i) => (
            <div key={i} className="tactile-card" style={{ padding: '14px 18px', marginBottom: 10 }}>
              <button type="button" onClick={() => setShowFaq(showFaq === i ? null : i)} style={{ background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, fontSize: 14, textAlign: 'left', width: '100%', padding: 0 }}>
                {f.q}
              </button>
              {showFaq === i && <p style={{ fontSize: 13, color: 'var(--ink-secondary)', lineHeight: 1.6, margin: '8px 0 0' }}>{f.a}</p>}
            </div>
          ))}
        </section>
      </main>
    </div>
  );
};

export default CropperView;
