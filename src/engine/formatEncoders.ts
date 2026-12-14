/**
 * Hand-rolled GIF and TIFF encoders for single-label artwork export.
 *
 * Browsers have no native GIF encoder (canvas.toBlob only covers
 * PNG/JPEG/WebP and, in Chromium, AVIF), and no TIFF encoder at all.
 * Rather than add a dependency for two well-specified formats, both are
 * written here from their specs:
 *
 * - GIF89a: median-cut quantization to a 256-colour global palette
 *   (label artwork is flat colour + anti-aliased text, so this is
 *   visually lossless for practical purposes) + standard LZW.
 * - TIFF: baseline little-endian, uncompressed RGB, one strip, with
 *   300-dpi resolution tags. This is the lossless/archival option —
 *   the honest equivalent of what people usually mean by "RAW" for a
 *   generated label (RAW itself is camera sensor data; a rendered
 *   label has none, so Uplyt never fabricates a .raw file).
 *
 * Both take RGBA pixels already composited over white by the caller:
 * neither format here carries an alpha channel.
 */

export interface RgbPixels {
  width: number;
  height: number;
  /** RGBA, length width*height*4, alpha already composited away. */
  data: Uint8ClampedArray;
}

/* ------------------------------------------------------------------ */
/* GIF                                                                 */
/* ------------------------------------------------------------------ */

type ColourEntry = [number, number, number, number]; // r, g, b, count

function buildHistogram(pixels: RgbPixels): ColourEntry[] {
  const counts = new Map<number, number>();
  const d = pixels.data;
  for (let i = 0; i < d.length; i += 4) {
    const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()].map(([key, count]) => [
    (key >> 16) & 0xff,
    (key >> 8) & 0xff,
    key & 0xff,
    count,
  ]);
}

/** Median-cut quantization to at most `maxColours` palette entries. */
function medianCutPalette(entries: ColourEntry[], maxColours: number): number[][] {
  if (entries.length <= maxColours) {
    return entries.map(([r, g, b]) => [r, g, b]);
  }
  interface Box {
    items: ColourEntry[];
    population: number;
    range: number;
    channel: number;
  }
  const makeBox = (items: ColourEntry[]): Box => {
    let population = 0;
    const mins = [255, 255, 255];
    const maxs = [0, 0, 0];
    for (const e of items) {
      population += e[3];
      for (let c = 0; c < 3; c++) {
        if (e[c] < mins[c]) mins[c] = e[c];
        if (e[c] > maxs[c]) maxs[c] = e[c];
      }
    }
    let channel = 0;
    let range = 0;
    for (let c = 0; c < 3; c++) {
      const r = maxs[c] - mins[c];
      if (r > range) {
        range = r;
        channel = c;
      }
    }
    return { items, population, range, channel };
  };

  const boxes: Box[] = [makeBox(entries)];
  while (boxes.length < maxColours) {
    // Split the box with the largest population-weighted colour range.
    let splitIdx = -1;
    let bestScore = 0;
    boxes.forEach((box, i) => {
      const score = box.range * Math.sqrt(box.population);
      if (box.items.length > 1 && score > bestScore) {
        bestScore = score;
        splitIdx = i;
      }
    });
    if (splitIdx < 0) break;
    const box = boxes.splice(splitIdx, 1)[0];
    const sorted = [...box.items].sort((a, b) => a[box.channel] - b[box.channel]);
    const half = box.population / 2;
    let acc = 0;
    let cut = 1;
    for (let i = 0; i < sorted.length - 1; i++) {
      acc += sorted[i][3];
      if (acc >= half) {
        cut = i + 1;
        break;
      }
    }
    boxes.push(makeBox(sorted.slice(0, cut)), makeBox(sorted.slice(cut)));
  }

  // Palette colour = population-weighted average of each box.
  return boxes.map((box) => {
    let r = 0;
    let g = 0;
    let b = 0;
    for (const e of box.items) {
      r += e[0] * e[3];
      g += e[1] * e[3];
      b += e[2] * e[3];
    }
    const n = Math.max(1, box.population);
    return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
  });
}

function indexPixels(pixels: RgbPixels, palette: number[][]): Uint8Array {
  const { width, height, data } = pixels;
  const out = new Uint8Array(width * height);
  const cache = new Map<number, number>();
  for (let p = 0, i = 0; p < out.length; p++, i += 4) {
    const key = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
    let idx = cache.get(key);
    if (idx === undefined) {
      let best = 0;
      let bestDist = Infinity;
      for (let c = 0; c < palette.length; c++) {
        const dr = data[i] - palette[c][0];
        const dg = data[i + 1] - palette[c][1];
        const db = data[i + 2] - palette[c][2];
        // Slight green weighting matches perceived error better than plain RGB.
        const dist = dr * dr * 2 + dg * dg * 4 + db * db * 3;
        if (dist < bestDist) {
          bestDist = dist;
          best = c;
          if (dist === 0) break;
        }
      }
      idx = best;
      cache.set(key, idx);
    }
    out[p] = idx;
  }
  return out;
}

/** GIF LZW compression, minimum code size 8, packed LSB-first. */
function gifLzw(indices: Uint8Array): Uint8Array {
  const CLEAR = 256;
  const EOI = 257;
  const bytes: number[] = [];
  let bitBuffer = 0;
  let bitCount = 0;
  let codeSize = 9;
  let nextCode = 258;
  let dict = new Map<number, number>();

  const emit = (code: number) => {
    bitBuffer |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      bytes.push(bitBuffer & 0xff);
      bitBuffer >>= 8;
      bitCount -= 8;
    }
  };

  emit(CLEAR);
  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const existing = dict.get(key);
    if (existing !== undefined) {
      prefix = existing;
      continue;
    }
    emit(prefix);
    if (nextCode < 4096) {
      dict.set(key, nextCode);
      nextCode++;
      // Code size grows when the next assignable code no longer fits.
      if (nextCode > (1 << codeSize) && codeSize < 12) codeSize++;
    } else {
      emit(CLEAR);
      dict = new Map();
      nextCode = 258;
      codeSize = 9;
    }
    prefix = k;
  }
  emit(prefix);
  emit(EOI);
  if (bitCount > 0) bytes.push(bitBuffer & 0xff);
  return new Uint8Array(bytes);
}

/** Encode RGB pixels as a GIF89a file (256-colour global palette). */
export function encodeGif(pixels: RgbPixels): Blob {
  const { width, height } = pixels;
  const palette = medianCutPalette(buildHistogram(pixels), 256);
  while (palette.length < 256) palette.push([255, 255, 255]);
  const indices = indexPixels(pixels, palette);
  const compressed = gifLzw(indices);

  const header = new Uint8Array(13 + 256 * 3);
  header.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 0); // GIF89a
  const hv = new DataView(header.buffer);
  hv.setUint16(6, width, true);
  hv.setUint16(8, height, true);
  header[10] = 0xf7; // global colour table, 8-bit colour res, 256 entries
  header[11] = 0; // background colour index
  header[12] = 0; // square pixels
  palette.forEach(([r, g, b], i) => {
    header[13 + i * 3] = r;
    header[13 + i * 3 + 1] = g;
    header[13 + i * 3 + 2] = b;
  });

  const descriptor = new Uint8Array(10);
  descriptor[0] = 0x2c; // image separator
  const dv = new DataView(descriptor.buffer);
  dv.setUint16(5, width, true);
  dv.setUint16(7, height, true);
  descriptor[9] = 0; // no local colour table, not interlaced

  // Compressed data in ≤255-byte sub-blocks, 0-length block terminator.
  const blocks: Uint8Array[] = [header, descriptor, new Uint8Array([8])];
  for (let off = 0; off < compressed.length; off += 255) {
    const chunk = compressed.slice(off, off + 255);
    blocks.push(new Uint8Array([chunk.length]), chunk);
  }
  blocks.push(new Uint8Array([0, 0x3b])); // block terminator + trailer
  return new Blob(blocks as BlobPart[], { type: 'image/gif' });
}

/* ------------------------------------------------------------------ */
/* TIFF                                                                */
/* ------------------------------------------------------------------ */

/**
 * Encode RGB pixels as a baseline TIFF: little-endian, uncompressed,
 * one strip, 8 bits/channel, resolution tags set to `dpi`.
 */
export function encodeTiff(pixels: RgbPixels, dpi: number): Blob {
  const { width, height, data } = pixels;
  const pixelBytes = width * height * 3;

  // Layout: header (8) | IFD | external tag values | pixel strip.
  const TAGS = 12;
  const ifdOffset = 8;
  const ifdSize = 2 + TAGS * 12 + 4;
  const bitsPerSampleOffset = ifdOffset + ifdSize; // 3 SHORTs = 6 bytes
  const xResOffset = bitsPerSampleOffset + 6; // RATIONAL = 8 bytes
  const yResOffset = xResOffset + 8;
  const stripOffset = yResOffset + 8;
  const total = stripOffset + pixelBytes;

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  out[0] = 0x49; // 'I'
  out[1] = 0x49; // little-endian
  view.setUint16(2, 42, true); // TIFF magic
  view.setUint32(4, ifdOffset, true);

  const SHORT = 3;
  const LONG = 4;
  const RATIONAL = 5;
  // [tag, type, count, value-or-offset] — must stay sorted by tag.
  const tags: Array<[number, number, number, number]> = [
    [256, LONG, 1, width], // ImageWidth
    [257, LONG, 1, height], // ImageLength
    [258, SHORT, 3, bitsPerSampleOffset], // BitsPerSample
    [259, SHORT, 1, 1], // Compression = none
    [262, SHORT, 1, 2], // PhotometricInterpretation = RGB
    [273, LONG, 1, stripOffset], // StripOffsets
    [277, SHORT, 1, 3], // SamplesPerPixel
    [278, LONG, 1, height], // RowsPerStrip (single strip)
    [279, LONG, 1, pixelBytes], // StripByteCounts
    [282, RATIONAL, 1, xResOffset], // XResolution
    [283, RATIONAL, 1, yResOffset], // YResolution
    [296, SHORT, 1, 2], // ResolutionUnit = inch
  ];

  view.setUint16(ifdOffset, tags.length, true);
  tags.forEach(([tag, type, count, value], i) => {
    const at = ifdOffset + 2 + i * 12;
    view.setUint16(at, tag, true);
    view.setUint16(at + 2, type, true);
    view.setUint32(at + 4, count, true);
    if (type === SHORT && count === 1) {
      view.setUint16(at + 8, value, true);
      view.setUint16(at + 10, 0, true);
    } else {
      view.setUint32(at + 8, value, true);
    }
  });
  view.setUint32(ifdOffset + 2 + tags.length * 12, 0, true); // no next IFD

  view.setUint16(bitsPerSampleOffset, 8, true);
  view.setUint16(bitsPerSampleOffset + 2, 8, true);
  view.setUint16(bitsPerSampleOffset + 4, 8, true);
  view.setUint32(xResOffset, dpi, true);
  view.setUint32(xResOffset + 4, 1, true);
  view.setUint32(yResOffset, dpi, true);
  view.setUint32(yResOffset + 4, 1, true);

  // RGBA -> RGB strip (alpha already composited over white by caller).
  let dst = stripOffset;
  for (let i = 0; i < data.length; i += 4) {
    out[dst++] = data[i];
    out[dst++] = data[i + 1];
    out[dst++] = data[i + 2];
  }
  return new Blob([out as BlobPart], { type: 'image/tiff' });
}
