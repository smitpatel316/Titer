// Hybrid dense-scatter vector SVG export composer (Roadmap G3-4).
//
// Keeps axes, ticks, labels, curves, and legends as crisp selectable vector SVG
// while embedding a clipped 600-DPI raster PNG layer of dense scatter points
// (> 6,000 points) strictly behind the vector annotation/axis layers.
// Rejects script injection and validates PNG magic bytes.
// Not yet wired into the export UI (sweep 175 B1) — tested library only.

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


/** Index just past the `>` closing the tag that starts at `start`
 *  (a `<`), respecting quoted attribute values that may contain `>`
 *  (sweep 175 B4). -1 when the tag never closes. */
function tagEnd(svg: string, start: number): number {
  let quote: string | null = null;
  for (let i = start + 1; i < svg.length; i++) {
    const ch = svg[i]!;
    if (quote) { if (ch === quote) quote = null; }
    else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === ">") return i + 1;
  }
  return -1;
}

interface SvgTag { start: number; end: number; name: string; closing: boolean; selfClosing: boolean; raw: string }

/** Every tag in the document (comments/CDATA skipped), quote-aware. */
function scanTags(svg: string): SvgTag[] {
  const tags: SvgTag[] = [];
  let i = 0;
  while (i < svg.length) {
    const lt = svg.indexOf("<", i);
    if (lt < 0) break;
    if (svg.startsWith("<!--", lt)) { const e = svg.indexOf("-->", lt); i = e < 0 ? svg.length : e + 3; continue; }
    if (svg.startsWith("<![CDATA[", lt)) { const e = svg.indexOf("]]>", lt); i = e < 0 ? svg.length : e + 3; continue; }
    const end = tagEnd(svg, lt);
    if (end < 0) break;
    const raw = svg.slice(lt, end);
    const m = /^<\s*(\/?)\s*([A-Za-z][\w:.-]*)/.exec(raw);
    if (m) tags.push({ start: lt, end, name: m[2]!.toLowerCase(), closing: m[1] === "/", selfClosing: /\/\s*>$/.test(raw), raw });
    i = end;
  }
  return tags;
}

/** Reject executable SVG (sweep 175 B4): script/foreignObject/animation
 *  elements, on* event-handler attributes, and javascript:/vbscript:/
 *  data:text/html URLs in href-like attributes. Plain text that merely
 *  mentions "javascript:" is not an attribute and is allowed. */
function assertNoExecutableSvg(svg: string): void {
  if (/<!ENTITY/i.test(svg)) throw new Error("Refusing SVG containing <!ENTITY declarations.");
  for (const tag of scanTags(svg)) {
    if (["script", "foreignobject", "animate", "animatetransform", "animatemotion", "set"].includes(tag.name))
      throw new Error(`Refusing SVG containing executable <${tag.name}> content.`);
    if (tag.closing) continue;
    const attrRe = /([A-Za-z_:][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g;
    let m: RegExpExecArray | null;
    while ((m = attrRe.exec(tag.raw)) !== null) {
      const name = m[1]!.toLowerCase();
      // eslint-disable-next-line no-control-regex -- stripping controls is the point
      const value = (m[3] ?? m[4] ?? m[5] ?? "").replace(/[\u0000-\u0020]+/g, "");
      if (/^on/.test(name))
        throw new Error(`Refusing SVG containing event-handler attribute ${name}.`);
      if ((name === "href" || name === "xlink:href" || name === "src") &&
          /^(javascript|vbscript|data:text\/html)/i.test(value))
        throw new Error("Refusing SVG containing javascript: URL content.");
      if (name === "style" && /(expression\s*\(|javascript:)/i.test(value))
        throw new Error("Refusing SVG containing javascript: style content.");
    }
  }
}

/** Remove every <g class="... points ..."> subtree, counting nested
 *  <g> depth so an inner </g> does not end the strip early (B4). */
function stripPointsGroups(svg: string): string {
  const tags = scanTags(svg);
  let out = "";
  let cursor = 0;
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i]!;
    if (tag.name !== "g" || tag.closing) continue;
    const cls = /\bclass\s*=\s*("([^"]*)"|'([^']*)')/.exec(tag.raw);
    const classes = (cls?.[2] ?? cls?.[3] ?? "").split(/\s+/);
    if (!classes.includes("points")) continue;
    out += svg.slice(cursor, tag.start);
    if (tag.selfClosing) { cursor = tag.end; continue; }
    let depth = 1;
    let j = i + 1;
    for (; j < tags.length; j++) {
      const t = tags[j]!;
      if (t.name !== "g") continue;
      if (t.closing) { depth--; if (depth === 0) break; }
      else if (!t.selfClosing) depth++;
    }
    cursor = j < tags.length ? tags[j]!.end : svg.length;
    i = j;
  }
  return out + svg.slice(cursor);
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
  assertNoExecutableSvg(input.vectorSvg);
  const cleanB64 = input.rasterPngBase64.replace(/^data:image\/png;base64,/i, "").replace(/\s+/g, "");
  // Charset-validate before interpolating into an attribute (B4): a
  // quote in the payload used to break out of href="...".
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(cleanB64) || cleanB64.length % 4 === 1)
    throw new Error("Hybrid SVG raster layer must be a valid base64-encoded PNG image.");
  if (!hasValidPngMagic(cleanB64)) {
    throw new Error("Hybrid SVG raster layer must be a valid base64-encoded PNG image.");
  }

  let svg = input.vectorSvg;
  const rootTag = scanTags(svg).find((t) => t.name === "svg" && !t.closing);
  if (!rootTag) {
    throw new Error("Hybrid SVG input is not a valid <svg> document.");
  }

  if (input.stripVectorPoints) {
    svg = stripPointsGroups(svg);
  }

  const clipId = sanitizeClipId(input.clipId ?? "titer-hybrid-clip");
  const defsClip = `<defs><clipPath id="${clipId}"><rect x="${x}" y="${y}" width="${width}" height="${height}"/></clipPath></defs>`;
  const rasterLayer =
    `<g data-titer-hybrid-layer="points" clip-path="url(#${clipId})">` +
    `<image x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="none" href="data:image/png;base64,${cleanB64}"/>` +
    `</g>`;

  // Inject right after the root <svg ...> open tag (quote-aware, so a
  // ">" inside an attribute value does not split the tag; a
  // self-closing root is expanded) so axes/labels stay on top (B4).
  const root = scanTags(svg).find((t) => t.name === "svg" && !t.closing)!;
  const composed = root.selfClosing
    ? svg.slice(0, root.end - 2).replace(/\s+$/, "") + ">" + defsClip + rasterLayer + "</svg>" + svg.slice(root.end)
    : svg.slice(0, root.end) + defsClip + rasterLayer + svg.slice(root.end);

  return {
    svg: composed,
    byteLength: utf8ByteLength(composed),
    pointCount: input.pointCount,
    embeddedRasterBytes: estimatedDecodedBytes(cleanB64),
  };
}
