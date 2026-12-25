// Hybrid dense-scatter vector SVG export composer (Roadmap G3-4).
//
// Keeps axes, ticks, labels, curves, and legends as crisp selectable vector SVG
// while embedding a clipped 600-DPI raster PNG layer of dense scatter points
// (> 6,000 points) strictly behind the vector annotation/axis layers.
// Rejects script injection and validates PNG magic bytes.

export const HYBRID_POINT_THRESHOLD = 6000;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

export interface HybridPlotBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface HybridSvgInput {
  vectorSvg: string;
  rasterPngBase64: string;
  plotBox: HybridPlotBox;
  pointCount: number;
  clipId?: string;
  /** Strip raw SVG scatter point nodes (<g class="points">...</g>) when replaced by raster. */
  stripVectorPoints?: boolean;
}

export interface HybridSvgResult {
  svg: string;
  byteLength: number;
  pointCount: number;
  embeddedRasterBytes: number;
}

/** Return true when a scatter/volcano/flow plot should use hybrid vector+raster export. */
export function shouldUseHybridScatterExport(
  pointCount: number,
  threshold: number = HYBRID_POINT_THRESHOLD,
): boolean {
  return Number.isFinite(pointCount) && pointCount > threshold;
}

function decodeBase64Prefix(b64: string, maxBytes = 12): Uint8Array {
  const clean = b64.replace(/\s+/g, "");
  const sliceLen = Math.min(clean.length, Math.ceil(maxBytes / 3) * 4);
  const chunk = clean.slice(0, sliceLen);
  if (typeof globalThis.atob === "function") {
    const bin = globalThis.atob(chunk);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  throw new Error("Base64 decoding is unavailable in this runtime.");
}

function estimatedDecodedBytes(b64: string): number {
  const clean = b64.replace(/\s+/g, "");
  if (clean.length === 0) return 0;
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((clean.length * 3) / 4) - padding);
}

function hasValidPngMagic(b64: string): boolean {
  try {
    const prefix = decodeBase64Prefix(b64, 8);
    if (prefix.length < 8) return false;
    return PNG_MAGIC.every((byte, idx) => prefix[idx] === byte);
  } catch {
    return false;
  }
}

function sanitizeClipId(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_-]/g, "");
  return clean || "titer-hybrid-clip";
}

function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

/** Compose a hybrid vector SVG with a clipped raster PNG point cloud behind vector axes/text. */
export function composeHybridVectorSvg(input: HybridSvgInput): HybridSvgResult {
  const { x, y, width, height } = input.plotBox;
  if (![x, y, width, height].every(Number.isFinite) || width <= 0 || height <= 0) {
    throw new Error("Hybrid SVG plotBox must have finite x/y and positive width/height.");
  }
  if (!Number.isFinite(input.pointCount) || input.pointCount < 0) {
    throw new Error("Hybrid SVG pointCount must be a non-negative finite number.");
  }
  if (/<script\b/i.test(input.vectorSvg) || /javascript:/i.test(input.vectorSvg)) {
    throw new Error("Refusing SVG containing executable <script> or javascript: content.");
  }
  const cleanB64 = input.rasterPngBase64.replace(/^data:image\/png;base64,/i, "").replace(/\s+/g, "");
  if (!hasValidPngMagic(cleanB64)) {
    throw new Error("Hybrid SVG raster layer must be a valid base64-encoded PNG image.");
  }

  let svg = input.vectorSvg;
  const openTagEnd = svg.indexOf(">");
  if (!/<svg\b/i.test(svg) || openTagEnd < 0) {
    throw new Error("Hybrid SVG input is not a valid <svg> document.");
  }

  if (input.stripVectorPoints) {
    svg = svg.replace(/<g\b[^>]*class="[^"]*\bpoints\b[^"]*"[^>]*>[\s\S]*?<\/g>/gi, "");
  }

  const clipId = sanitizeClipId(input.clipId ?? "titer-hybrid-clip");
  const defsClip = `<defs><clipPath id="${clipId}"><rect x="${x}" y="${y}" width="${width}" height="${height}"/></clipPath></defs>`;
  const rasterLayer =
    `<g data-titer-hybrid-layer="points" clip-path="url(#${clipId})">` +
    `<image x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="none" href="data:image/png;base64,${cleanB64}"/>` +
    `</g>`;

  // Inject strictly before the first vector axis/text/layer element so axes and
  // labels remain crisp and selectable on top of the point cloud.
  const insertAt = svg.indexOf(">", svg.search(/<svg\b/i)) + 1;
  const composed = svg.slice(0, insertAt) + defsClip + rasterLayer + svg.slice(insertAt);

  return {
    svg: composed,
    byteLength: utf8ByteLength(composed),
    pointCount: input.pointCount,
    embeddedRasterBytes: estimatedDecodedBytes(cleanB64),
  };
}
