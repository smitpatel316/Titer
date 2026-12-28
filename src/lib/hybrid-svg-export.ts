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
  /** Where the raster image itself sits. A full-graph render must span
   *  the whole frame (0,0,graphW,graphH) and be CLIPPED to plotBox;
   *  squeezing it into plotBox misplaces every point and duplicates a
   *  distorted axes/text layer (sweep 183 E). Defaults to plotBox for
   *  a raster already cropped to the plot area. */
  rasterBox?: HybridPlotBox;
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

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(bytes: Uint8Array, start: number, end: number): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** Full PNG chunk walk (E16): magic alone let a truncated PNG compose
 *  into a broken image. IHDR first (13 bytes, positive dimensions),
 *  every chunk in bounds with a valid CRC, non-empty IDAT total, and
 *  a zero-length IEND exactly at the end. */
function hasValidPngStructure(b64: string): boolean {
  let bytes: Uint8Array;
  try {
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    bytes = decodeBase64Prefix(padded, estimatedDecodedBytes(b64));
  } catch {
    return false;
  }
  if (bytes.length < 8 + 25 + 12) return false;
  if (!PNG_MAGIC.every((byte, idx) => bytes[idx] === byte)) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let off = 8;
  let idatBytes = 0;
  let ihdrCount = 0;
  for (;;) {
    if (off + 12 > bytes.length) return false;
    const len = view.getUint32(off);
    const type = String.fromCharCode(bytes[off + 4]!, bytes[off + 5]!, bytes[off + 6]!, bytes[off + 7]!);
    const dataStart = off + 8;
    const dataEnd = dataStart + len;
    if (dataEnd + 4 > bytes.length) return false;
    if (crc32(bytes, off + 4, dataEnd) !== view.getUint32(dataEnd)) return false;
    if (type === "IHDR") {
      ihdrCount++;
      if (off !== 8 || len !== 13) return false;
      if (view.getUint32(dataStart) === 0 || view.getUint32(dataStart + 4) === 0) return false;
    }
    if (type === "IDAT") idatBytes += len;
    off = dataEnd + 4;
    if (type === "IEND") {
      if (len !== 0) return false;
      break;
    }
  }
  return ihdrCount === 1 && idatBytes > 0 && off === bytes.length;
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
/** Decode XML character references / common named entities the way a
 *  parser would before scheme checks: href="&#106;avascript:…" used to
 *  sail past the ^javascript test (E8). */
function decodeEntities(value: string): string {
  const named: Record<string, string> = {
    amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", tab: "\t", newline: "\n", colon: ":",
  };
  return value
    .replace(/&#x([0-9a-fA-F]+);?/g, (_, hex: string) => {
      const cp = parseInt(hex, 16);
      return cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&#(\d+);?/g, (_, dec: string) => {
      const cp = parseInt(dec, 10);
      return cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
    })
    .replace(/&([A-Za-z]+);/g, (whole, name: string) => named[name.toLowerCase()] ?? whole);
}

const localName = (name: string): string => name.split(":").pop() ?? name;

/** Decode CSS escapes the way a CSS parser does before the style
 *  scan (sweep 179 A7): "@\69mport" and "url(\6aavascript:…)" are
 *  valid CSS a renderer honours, and the literal scan missed them.
 *  Hex escapes take 1-6 digits plus one optional whitespace; a
 *  backslash-newline is a line continuation; any other escaped
 *  character stands for itself. */
function decodeCssEscapes(css: string): string {
  return css.replace(
    /\\(?:([0-9a-fA-F]{1,6})[ \t\r\n\f]?|(\r\n|[\n\r\f])|(.))/gs,
    (_whole, hex: string | undefined, newline: string | undefined, ch: string | undefined) => {
      if (hex !== undefined) {
        const cp = parseInt(hex, 16);
        return cp === 0 || cp > 0x10ffff ? "\uFFFD" : String.fromCodePoint(cp);
      }
      if (newline !== undefined) return "";
      return ch ?? "";
    },
  );
}

function assertNoExecutableSvg(svg: string): void {
  if (/<!ENTITY/i.test(svg)) throw new Error("Refusing SVG containing <!ENTITY declarations.");
  const tags = scanTags(svg);
  for (let ti = 0; ti < tags.length; ti++) {
    const tag = tags[ti]!;
    // Local name: <svg:script> is still a script element (E8).
    const name = localName(tag.name);
    if (
      ["script", "foreignobject", "animate", "animatetransform", "animatemotion", "animatecolor",
       "set", "object", "iframe", "embed", "form", "handler", "link", "meta", "base"].includes(name)
    )
      throw new Error(`Refusing SVG containing executable <${name}> content.`);
    if (tag.closing) continue;
    if (name === "style" && !tag.selfClosing) {
      // <style> content was never inspected: @import loads external
      // CSS, expression() is legacy script (E8). Plain style rules pass.
      const close = tags.slice(ti + 1).find((t) => localName(t.name) === "style" && t.closing);
      const css = decodeCssEscapes(
        decodeEntities(svg.slice(tag.end, close ? close.start : svg.length)),
      );
      if (/@import|expression\s*\(|javascript:|vbscript:|behavior\s*:|-moz-binding/i.test(css))
        throw new Error("Refusing SVG containing executable <style> content.");
    }
    const attrRe = /([A-Za-z_:][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g;
    let m: RegExpExecArray | null;
    while ((m = attrRe.exec(tag.raw)) !== null) {
      const attrName = m[1]!.toLowerCase();
      const attrLocal = localName(attrName);
      const rawValue = decodeEntities(m[3] ?? m[4] ?? m[5] ?? "");
      // Style attributes are CSS too: decode escapes before the scan
      // (sweep 179 A7); other attributes keep the plain value.
      const value = (attrLocal === "style" ? decodeCssEscapes(rawValue) : rawValue).replace(
        // eslint-disable-next-line no-control-regex -- stripping controls is the point
        /[\u0000-\u0020]+/g,
        "",
      );
      if (/^on/.test(attrLocal))
        throw new Error(`Refusing SVG containing event-handler attribute ${attrName}.`);
      if (attrLocal === "srcdoc")
        throw new Error("Refusing SVG containing srcdoc content.");
      if (
        ["href", "src", "data", "formaction", "action", "poster", "background", "cite"].includes(attrLocal) &&
        /^(javascript|vbscript|data:text\/html)/i.test(value)
      )
        throw new Error("Refusing SVG containing javascript: URL content.");
      if (
        attrLocal === "style" &&
        /(expression\s*\(|javascript:|vbscript:|@import|behavior\s*:|-moz-binding)/i.test(value)
      )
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
    if (localName(tag.name) !== "g" || tag.closing) continue;
    const cls = /\bclass\s*=\s*("([^"]*)"|'([^']*)')/.exec(tag.raw);
    const classes = (cls?.[2] ?? cls?.[3] ?? "").split(/\s+/);
    if (!classes.includes("points")) continue;
    out += svg.slice(cursor, tag.start);
    if (tag.selfClosing) { cursor = tag.end; continue; }
    let depth = 1;
    let j = i + 1;
    for (; j < tags.length; j++) {
      const t = tags[j]!;
      if (localName(t.name) !== "g") continue;
      if (t.closing) { depth--; if (depth === 0) break; }
      else if (!t.selfClosing) depth++;
    }
    // An unclosed points group used to truncate the whole document
    // (cursor to end-of-string, </svg> included) instead of refusing.
    if (j >= tags.length)
      throw new Error('Refusing SVG with an unclosed <g class="points"> group.');
    cursor = tags[j]!.end;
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
  const raster = input.rasterBox ?? input.plotBox;
  if (
    ![raster.x, raster.y, raster.width, raster.height].every(Number.isFinite) ||
    raster.width <= 0 ||
    raster.height <= 0
  ) {
    throw new Error("Hybrid SVG rasterBox must have finite x/y and positive width/height.");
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
  if (!hasValidPngStructure(cleanB64)) {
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

  // Uniquify against ids already in the SVG: a colliding clip id made
  // clip-path:url(#…) resolve to the pre-existing element (E16).
  let clipId = sanitizeClipId(input.clipId ?? "titer-hybrid-clip");
  const existingIds = new Set<string>();
  for (const m of svg.matchAll(/\bid\s*=\s*("([^"]*)"|'([^']*)')/g))
    existingIds.add(decodeEntities(m[2] ?? m[3] ?? ""));
  if (existingIds.has(clipId)) {
    let n = 2;
    while (existingIds.has(`${clipId}-${n}`)) n++;
    clipId = `${clipId}-${n}`;
  }
  const defsClip = `<defs><clipPath id="${clipId}"><rect x="${x}" y="${y}" width="${width}" height="${height}"/></clipPath></defs>`;
  const rasterLayer =
    `<g data-titer-hybrid-layer="points" clip-path="url(#${clipId})">` +
    `<image x="${raster.x}" y="${raster.y}" width="${raster.width}" height="${raster.height}" preserveAspectRatio="none" href="data:image/png;base64,${cleanB64}"/>` +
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
