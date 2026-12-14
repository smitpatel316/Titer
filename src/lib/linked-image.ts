// Path-referenced figure images (seq 725): a figure panel may link an
// image file instead of embedding it — for the large blot/micrograph
// that would bloat the project. The stored path is relative to the
// project file's folder whenever it can be (the project and its images
// move together); an absolute path is the fallback and is flagged,
// because it names a place on one person's disk. Embedded stays the
// default for everything that fits the embed cap.
//
// Pure helpers only: resolving/deriving paths, and decoding a baseline
// TIFF (the one common figure format a webview can't draw itself) to
// RGBA. Reading the file is the native shell's `read_image_bytes`.

export interface LinkedImageRef {
  path: string;
  relative?: boolean;
  width?: number;
  height?: number;
}

const isAbsolute = (path: string): boolean => path.startsWith("/") || /^[A-Za-z]:[\\/]/.test(path) || path.startsWith("\\\\");

/** A path's folder ("" for a bare name), keeping its separator style. */
const folderOf = (path: string): string => {
  const cut = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return cut < 0 ? "" : path.slice(0, cut);
};

/** A path's last segment. */
export const pathBasename = (path: string): string =>
  path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);

/** Split into segments on either separator, dropping "" and ".". */
const segments = (path: string): string[] => path.split(/[\\/]+/).filter((s) => s !== "" && s !== ".");

/** Join segments with the separator `like` uses (default "/"). */
const joinLike = (like: string, parts: string[]): string =>
  parts.join(like.includes("\\") && !like.includes("/") ? "\\" : "/");

/**
 * The file a linked image names: an absolute path as stored, a relative
 * one against the project file's folder. Null when the path is relative
 * and the project has never been saved (nothing to resolve against) —
 * the panel shows its missing placeholder until the project is saved
 * or the image is located again.
 */
export function resolveLinkedPath(projectPath: string | null | undefined, image: LinkedImageRef): string | null {
  if (isAbsolute(image.path)) return image.path;
  if (!projectPath) return null;
  const folder = folderOf(projectPath);
  if (!folder) return image.path;
  // Walk the relative segments over the folder's, honoring "..".
  const root = folder.startsWith("/") ? "/" : /^[A-Za-z]:/.test(folder) ? `${folder.slice(0, 2)}\\` : "";
  const parts = segments(folder);
  for (const seg of segments(image.path)) {
    if (seg === "..") parts.pop();
    else parts.push(seg);
  }
  return root + joinLike(projectPath, parts);
}

/**
 * How to store `imagePath` in a project at `projectPath`: relative when
 * both are absolute on the same root (the common case — images beside
 * the project), else absolute. `absolute: true` in the result is the
 * caller's cue to warn: the stored path names this disk.
 */
export function linkedRefFor(
  projectPath: string | null | undefined,
  imagePath: string,
): { ref: LinkedImageRef; absolute: boolean } {
  if (!projectPath || !isAbsolute(projectPath) || !isAbsolute(imagePath))
    return { ref: { path: imagePath }, absolute: isAbsolute(imagePath) };
  const rootOf = (p: string) => (p.startsWith("/") ? "/" : p.slice(0, 2).toLowerCase());
  if (rootOf(projectPath) !== rootOf(imagePath)) return { ref: { path: imagePath }, absolute: true };
  const folder = segments(folderOf(projectPath));
  const target = segments(imagePath);
  let common = 0;
  while (common < folder.length && common < target.length - 1 && folder[common] === target[common]) common++;
  const rel = [...Array.from({ length: folder.length - common }, () => ".."), ...target.slice(common)];
  return { ref: { path: joinLike(projectPath, rel), relative: true }, absolute: false };
}

/** The data-URL mime for an image file name, or null when Titer doesn't
 *  link that kind. TIFF is decoded by `decodeTiff` instead. */
export function imageMime(name: string): string | null {
  const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  return (
    {
      png: "image/png",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      gif: "image/gif",
      webp: "image/webp",
      bmp: "image/bmp",
      svg: "image/svg+xml",
    }[ext] ?? null
  );
}

export const isTiffName = (name: string): boolean => /\.tiff?$/i.test(name);

export interface DecodedImage {
  width: number;
  height: number;
  /** RGBA, row-major, 8 bits a channel. */
  rgba: Uint8ClampedArray;
}

/**
 * A baseline TIFF decoded to RGBA: uncompressed or PackBits, gray /
 * RGB / palette, 8 or 16 bits a sample, chunky or planar, either byte
 * order, white- or black-is-zero. Anything else (LZW/JPEG compression,
 * CMYK, 1-bit scans…) is a named error, not a blank panel — the caller
 * shows it in the placeholder. Only the first page is read.
 */
export function decodeTiff(bytes: Uint8Array): DecodedImage {
  const fail = (why: string): never => {
    throw new Error(`This TIFF can't be shown: ${why}.`);
  };
  if (bytes.length < 8) fail("the file is too short");
  const order = String.fromCharCode(bytes[0], bytes[1]);
  if (order !== "II" && order !== "MM") fail("it isn't a TIFF");
  const le = order === "II";
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (at: number) => view.getUint16(at, le);
  const u32 = (at: number) => view.getUint32(at, le);
  if (u16(2) !== 42) fail("it isn't a TIFF (BigTIFF isn't supported)");
  const ifd = u32(4);
  if (ifd + 2 > bytes.length) fail("its directory is missing");
  const tags = new Map<number, number[]>();
  const typeSize: Record<number, number> = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 };
  const count = u16(ifd);
  for (let i = 0; i < count; i++) {
    const at = ifd + 2 + i * 12;
    if (at + 12 > bytes.length) break;
    const tag = u16(at);
    const type = u16(at + 2);
    const n = u32(at + 4);
    const size = (typeSize[type] ?? 1) * n;
    const from = size <= 4 ? at + 8 : u32(at + 8);
    const values: number[] = [];
    for (let k = 0; k < n; k++) {
      const p = from + k * (typeSize[type] ?? 1);
      if (p + (typeSize[type] ?? 1) > bytes.length) break;
      values.push(type === 3 || type === 8 ? u16(p) : type === 4 || type === 9 ? u32(p) : bytes[p]);
    }
    tags.set(tag, values);
  }
  const one = (tag: number, fallback: number) => tags.get(tag)?.[0] ?? fallback;
  const width = one(256, 0);
  const height = one(257, 0);
  if (!width || !height) fail("it has no size");
  if (width * height > 80_000_000) fail("it is over 80 megapixels");
  const bits = tags.get(258) ?? [1];
  const compression = one(259, 1);
  if (compression !== 1 && compression !== 32773)
    fail(`its compression (${compression === 5 ? "LZW" : compression}) isn't supported — re-save it uncompressed or PackBits`);
  const photometric = one(262, 1);
  const samples = one(277, 1);
  const planar = one(284, 1);
  const stripOffsets = tags.get(273) ?? fail("it has no image data");
  const stripCounts = tags.get(279) ?? [];
  const rowsPerStrip = one(278, height);
  if (![8, 16].includes(bits[0]) || bits.some((b) => b !== bits[0]))
    fail(`its ${bits[0]}-bit samples aren't supported`);
  if (![0, 1, 2, 3].includes(photometric)) fail("its color model isn't supported");
  if (photometric === 3 && samples !== 1) fail("its palette shape isn't supported");
  if (photometric === 2 && samples < 3) fail("its color shape isn't supported");
  const palette = tags.get(320);
  if (photometric === 3 && !palette) fail("its palette is missing");

  // Gather the strips' samples, de-planarized to chunky rows.
  const bytesPerSample = bits[0] / 8;
  const raw = new Uint8Array(width * height * samples * bytesPerSample);
  const stripsPerPlane = Math.ceil(height / rowsPerStrip);
  for (let s = 0; s < stripOffsets.length; s++) {
    const plane = planar === 2 ? Math.floor(s / stripsPerPlane) : 0;
    const strip = planar === 2 ? s % stripsPerPlane : s;
    const rows = Math.min(rowsPerStrip, height - strip * rowsPerStrip);
    if (rows <= 0) continue;
    const want = width * rows * (planar === 2 ? 1 : samples) * bytesPerSample;
    let data = bytes.subarray(stripOffsets[s], stripOffsets[s] + (stripCounts[s] ?? want));
    if (compression === 32773) data = unpackBits(data, want);
    if (planar === 1) {
      raw.set(data.subarray(0, want), strip * rowsPerStrip * width * samples * bytesPerSample);
    } else {
      for (let i = 0; i < width * rows; i++) {
        const from = i * bytesPerSample;
        const to = ((strip * rowsPerStrip + Math.floor(i / width)) * width + (i % width)) * samples * bytesPerSample
          + plane * bytesPerSample;
        raw.set(data.subarray(from, from + bytesPerSample), to);
      }
    }
  }

  const sample = (index: number): number =>
    bits[0] === 16 ? (le ? raw[index * 2] | (raw[index * 2 + 1] << 8) : (raw[index * 2] << 8) | raw[index * 2 + 1]) >> 8 : raw[index];
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let px = 0; px < width * height; px++) {
    const at = px * samples;
    let r = 0;
    let g = 0;
    let b = 0;
    let a = 255;
    if (photometric === 3) {
      const idx = sample(at) * (bits[0] === 16 ? 256 : 1);
      const entries = (palette!.length / 3) | 0;
      const pick = (channel: number) => (palette![channel * entries + Math.min(idx, entries - 1)] ?? 0) >> 8;
      r = pick(0);
      g = pick(1);
      b = pick(2);
    } else if (photometric === 2) {
      r = sample(at);
      g = sample(at + 1);
      b = sample(at + 2);
      if (samples > 3) a = sample(at + 3);
    } else {
      const gray = sample(at);
      const v = photometric === 0 ? 255 - gray : gray;
      r = v;
      g = v;
      b = v;
      if (samples > 1) a = sample(at + 1);
    }
    rgba.set([r, g, b, a], px * 4);
  }
  return { width, height, rgba };
}

/** PackBits: a header byte n copies the next n+1 literals (0–127),
 *  repeats the next byte 257−n times (129–255), or skips (128). */
function unpackBits(data: Uint8Array, want: number): Uint8Array {
  const out = new Uint8Array(want);
  let from = 0;
  let to = 0;
  while (from < data.length && to < want) {
    const head = data[from++];
    if (head < 128) {
      const n = Math.min(head + 1, want - to);
      out.set(data.subarray(from, from + n), to);
      from += head + 1;
      to += n;
    } else if (head > 128) {
      const n = Math.min(257 - head, want - to);
      out.fill(data[from++] ?? 0, to, to + n);
      to += n;
    }
  }
  return out;
}
