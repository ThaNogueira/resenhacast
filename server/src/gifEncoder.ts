/**
 * Zero-dependency GIF89a encoder with 255-color Median-Cut palette,
 * subtle Bayer 2x2 dithering, lazy RGB555 LUT, fast unchanged-pixel RGBA skip,
 * and index-255 delta transparency for ultra-compact long ticking animations.
 */

export interface GifFrameInput {
  rgba: Uint8Array | Uint8ClampedArray;
  delayMs: number;
}

export interface GifEncodeOptions {
  /** Whether to emit NETSCAPE2.0 infinite loop extension. Defaults to true. */
  loop?: boolean;
}

const TRANSPARENT_INDEX = 255;
const PALETTE_COLORS = 255; // 0..254 opaque colors, 255 reserved for delta transparency

const BAYER2 = [
  [-4, 4],
  [2, -2],
];

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

interface ColorEntry {
  r: number;
  g: number;
  b: number;
  count: number;
}

function buildMedianCutPalette(frames: GifFrameInput[], width: number, height: number): Uint8Array {
  const hist = new Uint32Array(32768);
  const pixelCount = width * height;
  // Sample frame 0 densely + a handful of frames across the timeline so dynamic accents enter the palette
  const sampleIndices = new Set<number>([0]);
  if (frames.length > 1) sampleIndices.add(1);
  if (frames.length > 2) sampleIndices.add(Math.floor(frames.length / 2));
  if (frames.length > 3) sampleIndices.add(frames.length - 1);

  for (const f of sampleIndices) {
    const rgba = frames[f].rgba;
    const stride = f === 0 ? 2 : 6;
    for (let p = 0; p < pixelCount; p += stride) {
      const o = p * 4;
      const key = ((rgba[o] >> 3) << 10) | ((rgba[o + 1] >> 3) << 5) | (rgba[o + 2] >> 3);
      hist[key]++;
    }
  }

  const entries: ColorEntry[] = [];
  for (let k = 0; k < 32768; k++) {
    const c = hist[k];
    if (!c) continue;
    entries.push({
      r: ((k >> 10) & 31) * 8 + 4,
      g: ((k >> 5) & 31) * 8 + 4,
      b: (k & 31) * 8 + 4,
      count: c,
    });
  }

  if (!entries.length) {
    return new Uint8Array(256 * 3);
  }

  interface Box {
    items: ColorEntry[];
    rMin: number; rMax: number;
    gMin: number; gMax: number;
    bMin: number; bMax: number;
    total: number;
  }

  function makeBox(items: ColorEntry[]): Box {
    let rMin = 255, rMax = 0, gMin = 255, gMax = 0, bMin = 255, bMax = 0, total = 0;
    for (let i = 0; i < items.length; i++) {
      const e = items[i];
      if (e.r < rMin) rMin = e.r;
      if (e.r > rMax) rMax = e.r;
      if (e.g < gMin) gMin = e.g;
      if (e.g > gMax) gMax = e.g;
      if (e.b < bMin) bMin = e.b;
      if (e.b > bMax) bMax = e.b;
      total += e.count;
    }
    return { items, rMin, rMax, gMin, gMax, bMin, bMax, total };
  }

  const boxes: Box[] = [makeBox(entries)];
  while (boxes.length < PALETTE_COLORS) {
    let bestIdx = -1;
    let bestScore = -1;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (b.items.length < 2) continue;
      const span = Math.max(b.rMax - b.rMin, b.gMax - b.gMin, b.bMax - b.bMin);
      if (span <= 0) continue;
      const score = span * Math.sqrt(b.total);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    if (bestIdx < 0) break;
    const box = boxes[bestIdx];
    const rSpan = box.rMax - box.rMin;
    const gSpan = box.gMax - box.gMin;
    const bSpan = box.bMax - box.bMin;
    if (rSpan >= gSpan && rSpan >= bSpan) {
      box.items.sort((a, b) => a.r - b.r);
    } else if (gSpan >= rSpan && gSpan >= bSpan) {
      box.items.sort((a, b) => a.g - b.g);
    } else {
      box.items.sort((a, b) => a.b - b.b);
    }
    const half = box.total / 2;
    let acc = 0;
    let split = 1;
    for (let i = 0; i < box.items.length - 1; i++) {
      acc += box.items[i].count;
      if (acc >= half) {
        split = Math.max(1, i + 1);
        break;
      }
    }
    const left = makeBox(box.items.slice(0, split));
    const right = makeBox(box.items.slice(split));
    boxes.splice(bestIdx, 1, left, right);
  }

  const palette = new Uint8Array(256 * 3);
  for (let i = 0; i < boxes.length && i < PALETTE_COLORS; i++) {
    const b = boxes[i];
    let rSum = 0, gSum = 0, bSum = 0, wSum = 0;
    for (const e of b.items) {
      rSum += e.r * e.count;
      gSum += e.g * e.count;
      bSum += e.b * e.count;
      wSum += e.count;
    }
    palette[i * 3] = wSum ? Math.round(rSum / wSum) : 0;
    palette[i * 3 + 1] = wSum ? Math.round(gSum / wSum) : 0;
    palette[i * 3 + 2] = wSum ? Math.round(bSum / wSum) : 0;
  }
  return palette;
}

function lookupColor(r: number, g: number, b: number, palette: Uint8Array, lut: Int16Array): number {
  const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
  let idx = lut[key];
  if (idx < 0) {
    const qr = (r & 0xf8) + 4;
    const qg = (g & 0xf8) + 4;
    const qb = (b & 0xf8) + 4;
    let best = 0;
    let bestDist = 0x7fffffff;
    for (let i = 0; i < PALETTE_COLORS; i++) {
      const dr = qr - palette[i * 3];
      const dg = qg - palette[i * 3 + 1];
      const db = qb - palette[i * 3 + 2];
      const dist = dr * dr * 2 + dg * dg * 4 + db * db;
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
        if (dist === 0) break;
      }
    }
    lut[key] = best;
    idx = best;
  }
  return idx;
}

function mapFirstFrame(
  rgba: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  palette: Uint8Array,
  lut: Int16Array,
): Uint8Array {
  const out = new Uint8Array(width * height);
  let p = 0;
  for (let y = 0; y < height; y++) {
    const bRow = BAYER2[y & 1];
    for (let x = 0; x < width; x++) {
      const o = p * 4;
      const d = bRow[x & 1];
      out[p++] = lookupColor(
        clampByte(rgba[o] + d),
        clampByte(rgba[o + 1] + d),
        clampByte(rgba[o + 2] + d),
        palette,
        lut,
      );
    }
  }
  return out;
}

function lzwEncode(indices: Uint8Array, minCodeSize = 8): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;

  const TABLE_SIZE = 8192;
  const TABLE_MASK = TABLE_SIZE - 1;
  const keys = new Int32Array(TABLE_SIZE).fill(-1);
  const vals = new Int16Array(TABLE_SIZE);

  const bytes: number[] = [];
  let bitBuf = 0;
  let bitCount = 0;

  const emitCode = (code: number) => {
    bitBuf |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      bytes.push(bitBuf & 0xff);
      bitBuf >>= 8;
      bitCount -= 8;
    }
  };

  const resetTable = () => {
    keys.fill(-1);
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  emitCode(clearCode);
  if (!indices.length) {
    emitCode(eoiCode);
    if (bitCount > 0) bytes.push(bitBuf & 0xff);
    return Uint8Array.from(bytes);
  }

  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const combined = (prefix << 8) | k;
    let slot = ((combined * 2654435761) >>> 19) & TABLE_MASK;
    let found = -1;
    while (keys[slot] !== -1) {
      if (keys[slot] === combined) {
        found = vals[slot];
        break;
      }
      slot = (slot + 1) & TABLE_MASK;
    }
    if (found !== -1) {
      prefix = found;
    } else {
      emitCode(prefix);
      if (nextCode < 4096) {
        keys[slot] = combined;
        vals[slot] = nextCode++;
        if (nextCode > (1 << codeSize) && codeSize < 12) {
          codeSize++;
        }
      } else {
        emitCode(clearCode);
        resetTable();
      }
      prefix = k;
    }
  }

  emitCode(prefix);
  emitCode(eoiCode);
  if (bitCount > 0) bytes.push(bitBuf & 0xff);
  return Uint8Array.from(bytes);
}

function writeSubBlocks(chunks: Uint8Array[], data: Uint8Array) {
  let offset = 0;
  while (offset < data.length) {
    const len = Math.min(255, data.length - offset);
    const block = new Uint8Array(len + 1);
    block[0] = len;
    block.set(data.subarray(offset, offset + len), 1);
    chunks.push(block);
    offset += len;
  }
  chunks.push(Uint8Array.from([0x00]));
}

export function encodeAnimatedGif(
  width: number,
  height: number,
  frames: GifFrameInput[],
  options?: GifEncodeOptions,
): Buffer {
  if (!frames.length) throw new Error('encodeAnimatedGif requires at least one frame');

  const loop = options?.loop !== false;
  const palette = buildMedianCutPalette(frames, width, height);
  const lut = new Int16Array(32768).fill(-1);

  const chunks: Uint8Array[] = [];

  // Header + Logical Screen Descriptor (Global Color Table, 256 entries -> packed 0xF7)
  const header = new Uint8Array(13);
  header.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 0); // GIF89a
  header[6] = width & 0xff;
  header[7] = (width >> 8) & 0xff;
  header[8] = height & 0xff;
  header[9] = (height >> 8) & 0xff;
  header[10] = 0xf7;
  header[11] = 0;
  header[12] = 0;
  chunks.push(header);
  chunks.push(palette);

  if (loop) {
    // NETSCAPE2.0 Infinite Loop Application Extension
    chunks.push(
      Uint8Array.from([
        0x21, 0xff, 0x0b,
        0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
        0x03, 0x01, 0x00, 0x00, 0x00,
      ]),
    );
  }

  // Frame 0: Full opaque frame
  const currentScreen = mapFirstFrame(frames[0].rgba, width, height, palette, lut);
  const pushFrame = (
    pixels: Uint8Array,
    left: number,
    top: number,
    boxW: number,
    boxH: number,
    delayMs: number,
    useTransparency: boolean,
  ) => {
    const delayCs = Math.max(2, Math.round(delayMs / 10));
    chunks.push(
      Uint8Array.from([
        0x21, 0xf9, 0x04,
        useTransparency ? 0x05 : 0x04, // disposal=1 (leave in place) | transparent flag bit 0
        delayCs & 0xff,
        (delayCs >> 8) & 0xff,
        useTransparency ? TRANSPARENT_INDEX : 0x00,
        0x00,
      ]),
    );
    chunks.push(
      Uint8Array.from([
        0x2c,
        left & 0xff, (left >> 8) & 0xff,
        top & 0xff, (top >> 8) & 0xff,
        boxW & 0xff, (boxW >> 8) & 0xff,
        boxH & 0xff, (boxH >> 8) & 0xff,
        0x00,
      ]),
    );
    chunks.push(Uint8Array.from([0x08]));
    writeSubBlocks(chunks, lzwEncode(pixels, 8));
  };

  pushFrame(currentScreen, 0, 0, width, height, frames[0].delayMs, false);

  // Subsequent frames: fast RGBA equality skip + index-255 delta transparency
  const pixelCount = width * height;
  const deltaScratch = new Uint8Array(pixelCount);

  for (let f = 1; f < frames.length; f++) {
    const curRgba = frames[f].rgba;
    const prevRgba = frames[f - 1].rgba;

    let minX = width, minY = height, maxX = -1, maxY = -1;
    let p = 0;
    for (let y = 0; y < height; y++) {
      const bRow = BAYER2[y & 1];
      for (let x = 0; x < width; x++) {
        const o = p * 4;
        if (
          curRgba[o] === prevRgba[o] &&
          curRgba[o + 1] === prevRgba[o + 1] &&
          curRgba[o + 2] === prevRgba[o + 2]
        ) {
          deltaScratch[p] = TRANSPARENT_INDEX;
          p++;
          continue;
        }
        const d = bRow[x & 1];
        const idx = lookupColor(
          clampByte(curRgba[o] + d),
          clampByte(curRgba[o + 1] + d),
          clampByte(curRgba[o + 2] + d),
          palette,
          lut,
        );
        if (idx === currentScreen[p]) {
          deltaScratch[p] = TRANSPARENT_INDEX;
        } else {
          currentScreen[p] = idx;
          deltaScratch[p] = idx;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
        p++;
      }
    }

    if (maxX < minX) {
      pushFrame(Uint8Array.from([TRANSPARENT_INDEX]), 0, 0, 1, 1, frames[f].delayMs, true);
    } else {
      const boxW = maxX - minX + 1;
      const boxH = maxY - minY + 1;
      const sub = new Uint8Array(boxW * boxH);
      for (let y = 0; y < boxH; y++) {
        const srcStart = (minY + y) * width + minX;
        sub.set(deltaScratch.subarray(srcStart, srcStart + boxW), y * boxW);
      }
      pushFrame(sub, minX, minY, boxW, boxH, frames[f].delayMs, true);
    }
  }

  chunks.push(Uint8Array.from([0x3b]));
  return Buffer.concat(chunks);
}
