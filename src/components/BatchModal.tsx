import React, { useMemo, useRef, useState } from 'react';
import { Download, FileText, Plus, Trash2, Upload, X } from 'lucide-react';
import type { LabelData } from '../engine/sheetPresets';
import { parseCsvBatchWithCounts, sampleCsvForTemplate } from '../engine/batchCsv';
import {
  BATCH_CSV_HEADERS,
  BatchTableRow,
  emptyBatchRow,
  mixAndMatchRows,
  parseFreeTextOrders,
  parseTsvBatch,
  sampleDatasetRows,
} from '../engine/batchParse';
import { mixFlavoursForTemplate, randomSampleForTemplate } from '../engine/randomSamples';
import type { StarterTemplate } from '../engine/sheetPresets';

interface BatchModalProps {
  template: StarterTemplate;
  base: LabelData;
  slotsPerPage: number;
  onClose: () => void;
  onApply: (rows: LabelData[]) => void;
}

/**
 * CSV Batch Mail-Merge, Mix & Match & Auto-Sequence Generator modal.
 * All client-side. The editable table wires into the existing batch
 * engine (parseCsvBatch / applySerialization) — the modal replaces the
 * old Batch tab UI, not the engine.
 */
export const BatchModal: React.FC<BatchModalProps> = ({ template, base, slotsPerPage, onClose, onApply }) => {
  const [rows, setRows] = useState<BatchTableRow[]>([]);
  const [pasteText, setPasteText] = useState('');
  const [pasteMode, setPasteMode] = useState<'csv' | 'tsv' | 'free' | 'manual'>('csv');
  const [unparsed, setUnparsed] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [mixCount, setMixCount] = useState(3);
  const [mixFlavours, setMixFlavours] = useState<{ title: string; subtitle: string }[]>([]);
  const [seqCount, setSeqCount] = useState(slotsPerPage);
  const fileRef = useRef<HTMLInputElement>(null);

  const totalLabels = useMemo(() => rows.reduce((s, r) => s + Math.max(0, r.copies || 0), 0), [rows]);

  const setCell = (i: number, key: keyof BatchTableRow, value: string | number) => {
    setRows((prev) => prev.map((r, j) => (j === i ? { ...r, [key]: value } : r)));
  };

  const loadRows = (next: BatchTableRow[], msg: string) => {
    setRows(next);
    setNote(msg);
    setUnparsed([]);
  };

  const csvToTableRows = (parsed: { rows: LabelData[]; counts: number[]; notes: string[] }, sourceLabel: string) => {
    const total = parsed.counts.reduce((s, c) => s + c, 0);
    loadRows(
      parsed.rows.map((r, i) => ({
        title: r.title,
        subtitle: r.subtitle,
        notes: r.bodyText,
        warning: '',
        barcode: r.codeValue,
        qrUrl: r.codeType === 'qr-url' ? r.codeValue : '',
        copies: parsed.counts[i] ?? 1,
        data: r,
      })),
      `${parsed.rows.length} row(s) parsed from ${sourceLabel} — ${total} total label${total === 1 ? '' : 's'} (Count column honoured).${parsed.notes.length > 0 ? ` ${parsed.notes.join(' ')}` : ''}`
    );
  };

  const handlePaste = () => {
    if (!pasteText.trim()) return;
    if (pasteMode === 'csv') {
      csvToTableRows(parseCsvBatchWithCounts(pasteText, base), 'CSV');
    } else if (pasteMode === 'tsv') {
      loadRows(parseTsvBatch(pasteText), `${parseTsvBatch(pasteText).length} row(s) parsed from the spreadsheet paste.`);
    } else if (pasteMode === 'free') {
      const { rows: parsed, unparsed: left } = parseFreeTextOrders(pasteText);
      setRows(parsed);
      setUnparsed(left);
      setNote(
        `${parsed.length} order(s) parsed. ${left.length > 0 ? `${left.length} line(s) could not be parsed — shown below, nothing was dropped.` : ''}`
      );
    } else {
      const lines = pasteText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      loadRows(lines.map((title) => ({ ...emptyBatchRow(), title })), `${lines.length} product(s) added (one per line).`);
    }
  };

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || '');
      csvToTableRows(parseCsvBatchWithCounts(text, base), file.name);
    };
    reader.readAsText(file);
  };

  const downloadSampleCsv = () => {
    const { filename, csv } = sampleCsvForTemplate(template, base);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setNote(`Sample CSV for "${template.title}" downloaded — 3 example rows with a Count column. Edit the rows, then Upload CSV.`);
  };

  const loadSampleDataset = (kind: 'bakery' | 'candle' | 'retail') => {
    const loaded = sampleDatasetRows(kind, template.id, base);
    loadRows(loaded, `${loaded.length} sample rows loaded — generic Uplyt samples, edit anything before applying.`);
  };

  const buildMixFlavours = () => {
    setMixFlavours(mixFlavoursForTemplate(template, 6));
  };

  const applyMix = () => {
    const chosen = mixFlavours.slice(0, Math.max(2, Math.min(6, mixCount)));
    if (chosen.length < 2) {
      setNote('This template has only one flavour to mix — pick a product template (food, candle, retail) to mix flavours.');
      return;
    }
    const mixed = mixAndMatchRows(template.id, slotsPerPage, chosen);
    loadRows(mixed, `Mixed ${chosen.length} flavours across one sheet (${slotsPerPage} labels).`);
  };

  const applyAutoSequence = () => {
    const n = Math.max(1, Math.min(999, seqCount));
    const seq: BatchTableRow[] = Array.from({ length: n }, (_, i) => ({
      ...emptyBatchRow(),
      title: base.title || 'Label',
      subtitle: base.subtitle,
      barcode: base.codeValue,
      copies: 1,
    }));
    loadRows(seq, `Auto-sequence ready: ${n} serial rows (#001 → #${String(n).padStart(3, '0')}).`);
  };

  const previewSample = () => {
    const sample = sampleDatasetRows('bakery', template.id, base);
    loadRows(sample, 'Sample batch on the sheet — Apply to see it in the Studio.');
  };

  const exportTableCsv = () => {
    const lines = [BATCH_CSV_HEADERS];
    rows.forEach((r) => {
      const esc = (v: string) => (v.includes(',') || v.includes('"') ? `"${v.replace(/"/g, '""')}"` : v);
      lines.push([r.title, r.subtitle, base.brandName, r.barcode, r.data?.mrp ?? '', r.data?.netWeight ?? '', r.data?.mfgDate ?? '', String(r.data?.shelfLifeMonths ?? ''), r.data?.fssaiNumber ?? '', r.data?.dietaryMark ?? '', r.data?.codeType ?? (r.qrUrl ? 'qr-url' : ''), r.notes, r.warning, r.qrUrl, String(r.copies)].map(esc).join(','));
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Uplyt-batch-table.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const downloadBlankTemplate = () => {
    const blob = new Blob([BATCH_CSV_HEADERS + '\n'], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Uplyt-blank-batch-template.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const applyBatch = () => {
    // Wire the table into the existing batch engine: expand copies, then
    // parseCsvBatch's row shape is rebuilt from the table. CSV-imported
    // rows carry their full parsed data (r.data) so fields the table
    // does not show (mrp, net weight, FSSAI, dates, code type, …) are
    // kept; the visible table columns win when edited.
    const expanded: LabelData[] = [];
    rows.forEach((r) => {
      const d = r.data;
      const codeType = r.qrUrl ? 'qr-url' : (d?.codeType ?? base.codeType);
      const codeValue = r.qrUrl ? r.qrUrl : (r.barcode || d?.codeValue || base.codeValue);
      for (let i = 0; i < Math.max(1, r.copies); i++) {
        expanded.push({
          ...base,
          ...(d ?? {}),
          title: r.title || d?.title || base.title,
          subtitle: r.subtitle || d?.subtitle || base.subtitle,
          bodyText: r.notes || d?.bodyText || base.bodyText,
          codeValue,
          codeType,
        });
      }
    });
    onApply(expanded);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-label="CSV Batch Mail-Merge"
      style={{
        position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(17,18,21,0.45)',
        display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '24px 12px', overflowY: 'auto',
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="tactile-card" style={{ width: 'min(980px, 100%)', maxHeight: 'none', padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 17 }}>CSV Batch Mail-Merge, Mix &amp; Match &amp; Auto-Sequence</div>
            <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
              {rows.length} products · {totalLabels} total labels · {slotsPerPage} per sheet · serialisation #0001→ never overwrites a barcode
            </div>
          </div>
          <button className="btn-tactile" style={{ padding: '8px 12px' }} onClick={onClose} aria-label="Close batch modal">
            <X size={15} /> Close
          </button>
        </div>

        {/* Input row */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button className="btn-tactile" style={{ padding: '8px 14px', fontSize: 12 }} onClick={() => fileRef.current?.click()}>
            <Upload size={14} /> Upload CSV
          </button>
          <input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={(e) => { handleFile(e.target.files?.[0]); e.target.value = ''; }} />
          <button className="btn-tactile" style={{ padding: '8px 14px', fontSize: 12 }} onClick={downloadBlankTemplate}>
            <FileText size={14} /> Blank CSV Template
          </button>
          <button className="btn-tactile" style={{ padding: '8px 14px', fontSize: 12 }} onClick={downloadSampleCsv}>
            <Download size={14} /> Sample CSV for this label
          </button>
          <button className="btn-tactile" style={{ padding: '8px 14px', fontSize: 12 }} onClick={previewSample}>
            Preview Sample on Sheet (1-Click)
          </button>
          <button className="btn-tactile" style={{ padding: '8px 14px', fontSize: 12 }} onClick={buildMixFlavours}>
            Mix &amp; Match Flavours
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-secondary)' }}>No CSV handy? Load sample data:</span>
          {(['bakery', 'candle', 'retail'] as const).map((k) => (
            <button key={k} className="btn-tactile" style={{ padding: '6px 12px', fontSize: 12 }} onClick={() => loadSampleDataset(k)}>
              {k === 'bakery' ? '5-Flavour Bakery' : k === 'candle' ? 'Candle Scents' : 'Retail Barcodes & MRP'}
            </button>
          ))}
        </div>

        {/* Paste area */}
        <div>
          <div className="segmented-group segmented-group--cols-2" style={{ marginBottom: 8 }}>
            {([['csv', 'Paste CSV'], ['tsv', 'Paste from Excel / Sheets'], ['free', 'Paste Text / WhatsApp Orders'], ['manual', 'Manual Text Box']] as const).map(([v, label]) => (
              <button key={v} type="button" className={`segmented-option ${pasteMode === v ? 'selected' : ''}`} onClick={() => setPasteMode(v)}>
                {label}
              </button>
            ))}
          </div>
          <textarea
            rows={4}
            className="input-recessed-box"
            style={{ resize: 'vertical', fontFamily: 'var(--font-mono)', fontSize: 12 }}
            placeholder={
              pasteMode === 'csv'
                ? 'title,subtitle,codeValue,mrp,count\nLemon Pickle,100% Preservative Free,8901234560013,299,12'
                : pasteMode === 'tsv'
                  ? 'Paste tab-separated rows from Excel / Sheets (Title, Subtitle, Notes, Warning, Barcode, QR URL, Copies)'
                  : pasteMode === 'free'
                    ? 'Paste WhatsApp orders, one per line — e.g. "2x Lemon Pickle Rs 299" or "3 · Cotton Shirt · 899"'
                    : 'One product per line'
            }
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
            <button className="btn-tactile" style={{ padding: '8px 14px', fontSize: 12 }} onClick={handlePaste}>
              Parse &amp; Add Rows
            </button>
            <button className="btn-tactile" style={{ padding: '8px 14px', fontSize: 12 }} onClick={() => { setPasteText(sampleCsvForTemplate(template, base).csv); setPasteMode('csv'); }}>
              Load sample CSV
            </button>
          </div>
          {note && <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 8 }}>{note}</div>}
          {unparsed.length > 0 && (
            <div style={{ marginTop: 8, background: '#FEF3C7', borderRadius: 10, padding: '10px 12px', fontSize: 12 }}>
              <strong>Could not parse ({unparsed.length}) — nothing was dropped:</strong>
              {unparsed.map((l, i) => (
                <div key={i} style={{ fontFamily: 'var(--font-mono)', marginTop: 4 }}>{l}</div>
              ))}
            </div>
          )}
        </div>

        {/* Mix & Match picker */}
        {mixFlavours.length > 0 && (
          <div style={{ background: 'var(--bg-surface-recessed)', borderRadius: 14, padding: 14 }}>
            <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 8 }}>Mix &amp; Match — pick 2–6 flavours/sizes to mix across one sheet</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {mixFlavours.map((f, i) => (
                <button
                  key={i}
                  className="btn-tactile"
                  style={{ padding: '8px 12px', fontSize: 12, opacity: i < mixCount ? 1 : 0.45 }}
                  onClick={() => setMixCount(i + 1)}
                >
                  {f.title} · {f.subtitle}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <label style={{ fontSize: 12 }}>Flavours: <strong>{Math.max(2, Math.min(6, mixCount))}</strong></label>
              <input type="range" min={2} max={6} value={Math.max(2, Math.min(6, mixCount))} onChange={(e) => setMixCount(parseInt(e.target.value, 10))} />
              <button className="btn-tactile" style={{ padding: '8px 14px', fontSize: 12 }} onClick={applyMix}>
                Mix across one sheet ({slotsPerPage} labels)
              </button>
            </div>
          </div>
        )}

        {/* Auto-Sequence */}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13, fontWeight: 600 }}>Auto-Sequence:</span>
          <label style={{ fontSize: 12 }}>Rows <input type="number" min={1} max={999} value={seqCount} onChange={(e) => setSeqCount(parseInt(e.target.value, 10) || 1)} style={{ width: 64, padding: '4px 8px', borderRadius: 8, border: '1px solid #ccc' }} /></label>
          <button className="btn-tactile" style={{ padding: '8px 14px', fontSize: 12 }} onClick={applyAutoSequence}>
            Generate #001 → #{String(Math.max(1, Math.min(999, seqCount))).padStart(3, '0')}
          </button>
        </div>

        {/* Editable table */}
        {rows.length > 0 && (
          <div style={{ overflowX: 'auto', border: '1px solid var(--border-hairline)', borderRadius: 12 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, minWidth: 720 }}>
              <thead>
                <tr style={{ background: 'var(--bg-surface-recessed)', textAlign: 'left' }}>
                  {['Title', 'Subtitle / MRP', 'Ingredients / Notes', 'Warning / Allergens', 'Barcode / GTIN', 'QR URL', 'Copies', ''].map((h) => (
                    <th key={h} style={{ padding: '8px 10px', fontWeight: 600 }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i} style={{ borderTop: '1px solid var(--border-hairline)' }}>
                    {(['title', 'subtitle', 'notes', 'warning', 'barcode', 'qrUrl'] as const).map((k) => (
                      <td key={k} style={{ padding: 4 }}>
                        <input
                          className="input-recessed-box"
                          style={{ padding: '6px 8px', fontSize: 12, minWidth: 90 }}
                          value={r[k]}
                          onChange={(e) => setCell(i, k, e.target.value)}
                        />
                      </td>
                    ))}
                    <td style={{ padding: 4 }}>
                      <input
                        type="number"
                        min={1}
                        className="input-recessed-box"
                        style={{ padding: '6px 8px', fontSize: 12, width: 56 }}
                        value={r.copies}
                        onChange={(e) => setCell(i, 'copies', Math.max(1, parseInt(e.target.value, 10) || 1))}
                      />
                    </td>
                    <td style={{ padding: 4 }}>
                      <button className="btn-tactile" style={{ padding: '6px 8px' }} onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))} aria-label="Delete row">
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn-tactile" style={{ padding: '8px 14px', fontSize: 12 }} onClick={() => setRows((prev) => [...prev, emptyBatchRow()])}>
              <Plus size={14} /> Add Product Row
            </button>
            {rows.length > 0 && (
              <button className="btn-tactile" style={{ padding: '8px 14px', fontSize: 12 }} onClick={exportTableCsv}>
                <Download size={14} /> Export Table (.csv)
              </button>
            )}
          </div>
          <button
            className="btn-vermilion"
            disabled={rows.length === 0 || totalLabels === 0}
            onClick={applyBatch}
          >
            Apply Batch ({totalLabels} Label{totalLabels === 1 ? '' : 's'})
          </button>
        </div>
      </div>
    </div>
  );
};

export default BatchModal;
