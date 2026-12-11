/**
 * shareState — "Open on PC or Phone (Zero Login)".
 * The current sheet state is encoded as compact base64url JSON in a `?s=`
 * URL param. On load the app reads `?s=` and restores that exact sheet.
 * Zero login: this is URL state, not an account. Uploaded logo data URLs
 * NEVER go in the link (they stay on the device); the encoded state omits
 * them and the modal says so.
 */
import type { LabelData, SheetPreset } from './sheetPresets';

export interface SharedSheetState {
  v: 1;
  t: string; // template id
  s: string; // sheet preset id
  d: Partial<LabelData>; // label fields (logoDataUrl / emblem kept only if tiny)
  q?: number; // exact label count, when set
}

const toB64Url = (json: string): string => {
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  bytes.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromB64Url = (s: string): string => {
  const pad = s.length % 4 === 0 ? '' : '='.repeat(4 - (s.length % 4));
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
};

const OMIT_KEYS: (keyof LabelData)[] = ['logoDataUrl'];

/** Encode a sheet state. Returns the URL param value and whether the
 * uploaded artwork had to be left out (true when a logoDataUrl existed). */
export function encodeShareState(
  templateId: string,
  presetId: string,
  data: LabelData,
  exactQty?: number
): { param: string; droppedLogo: boolean } {
  const d: Partial<LabelData> = {};
  const droppedLogo = Boolean(data.logoDataUrl);
  (Object.keys(data) as (keyof LabelData)[]).forEach((k) => {
    if (OMIT_KEYS.includes(k)) return;
    const v = data[k];
    if (v === undefined || v === null || v === '') return;
    (d as Record<string, unknown>)[k] = v;
  });
  const state: SharedSheetState = { v: 1, t: templateId, s: presetId, d };
  if (exactQty && exactQty > 0) state.q = exactQty;
  return { param: toB64Url(JSON.stringify(state)), droppedLogo };
}

export function decodeShareState(param: string): SharedSheetState | null {
  try {
    const parsed = JSON.parse(fromB64Url(param)) as SharedSheetState;
    if (parsed.v !== 1 || typeof parsed.t !== 'string' || typeof parsed.s !== 'string') return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Build the full share URL for the current origin + pathname. */
export function buildShareUrl(param: string): string {
  const url = new URL(window.location.href);
  url.searchParams.set('s', param);
  return url.toString();
}

export function readShareParam(): string | null {
  try {
    return new URLSearchParams(window.location.search).get('s');
  } catch {
    return null;
  }
}

export type { LabelData, SheetPreset };
