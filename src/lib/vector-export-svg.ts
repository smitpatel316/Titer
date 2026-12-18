// Minimal SVG parser, CSS/presentation cascade, path/arc linearization,
// text-run segmentation, and the shared SVG scene walker for PDF and EPS export.
import { grayOf, parseColor, rgbToCmyk, type ColorMode, VectorExportError } from "./vector-export-color";

export interface SvgNode {
  tag: string;
  attrs: Record<string, string>;
  children: SvgNode[];
  text: string;
  /** This node's direct text segments and element children, in document
   *  order (seq 548): `text` concatenates the segments, so a label like
   *  `H<sub>2</sub>O` would read as `HO` + `2` — the parts keep the
   *  script mid-label. Consecutive text segments are merged into one
   *  entry. Absent only on nodes built without the parser. */
  parts?: (string | SvgNode)[];
}

/** A plain SVG decimal number. `Number()` alone also accepts "" (as 0)
 *  and "0x10" (as 16) — both silent coercions of malformed lengths. */
const DECIMAL_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

const decodeEntities = (s: string): string =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&amp;/g, "&");

/** A small XML parser for the SVG Plotly writes: elements, quoted
 *  attributes, text, comments, prolog, CDATA. Anything malformed errors
 *  naming the SVG — it is never silently misread. */
export function parseSvg(svg: string): SvgNode {
  let at = 0;
  const n = svg.length;
  const skipWs = () => {
    while (at < n && /\s/.test(svg[at]!)) at++;
  };
  const parseNode = (): SvgNode | null => {
    skipWs();
    if (at >= n) return null;
    if (svg.startsWith("<!--", at)) {
      const end = svg.indexOf("-->", at + 4);
      if (end < 0) throw new VectorExportError("Unterminated comment in SVG.");
      at = end + 3;
      return parseNode();
    }
    if (svg.startsWith("<?", at) || svg.startsWith("<!", at)) {
      const end = svg.indexOf(">", at + 2);
      if (end < 0) throw new VectorExportError("Unterminated prolog in SVG.");
      at = end + 1;
      return parseNode();
    }
    if (svg[at] !== "<") {
      // Text between elements (whitespace only, at this level).
      const end = svg.indexOf("<", at);
      const text = svg.slice(at, end < 0 ? n : end);
      at = end < 0 ? n : end;
      if (text.trim()) throw new VectorExportError("Unexpected text in SVG.");
      return parseNode();
    }
    if (svg.startsWith("</", at)) return null;
    at++; // <
    const tagMatch = /^[A-Za-z][A-Za-z0-9_.:-]*/.exec(svg.slice(at));
    if (!tagMatch) throw new VectorExportError("Malformed element in SVG.");
    const tag = tagMatch[0];
    at += tag.length;
    const attrs: Record<string, string> = {};
    const seenAttrs = new Set<string>();
    for (;;) {
      skipWs();
      if (at >= n) throw new VectorExportError("Unterminated element in SVG.");
      if (svg.startsWith("/>", at)) {
        at += 2;
        return { tag, attrs, children: [], text: "", parts: [] };
      }
      if (svg[at] === ">") {
        at++;
        break;
      }
      const nameMatch = /^[A-Za-z_:][A-Za-z0-9_.:-]*/.exec(svg.slice(at));
      if (!nameMatch) throw new VectorExportError(`Malformed attribute in <${tag}>.`);
      const name = nameMatch[0];
      if (seenAttrs.has(name)) throw new VectorExportError(`Duplicate attribute ${name} in <${tag}>.`);
      seenAttrs.add(name);
      at += name.length;
      skipWs();
      let value = "";
      if (svg[at] === "=") {
        at++;
        skipWs();
        const q = svg[at];
        if (q !== '"' && q !== "'") throw new VectorExportError(`Unquoted attribute ${name} in <${tag}>.`);
        const end = svg.indexOf(q, at + 1);
        if (end < 0) throw new VectorExportError(`Unterminated attribute ${name} in <${tag}>.`);
        value = decodeEntities(svg.slice(at + 1, end));
        at = end + 1;
      }
      attrs[name] = value;
    }
    const children: SvgNode[] = [];
    let text = "";
    const parts: (string | SvgNode)[] = [];
    /** A direct text segment: appended to `text`, merged into the last
     *  part when it is also text, so the parts stay in document order. */
    const addText = (segment: string) => {
      if (!segment) return;
      text += segment;
      const last = parts[parts.length - 1];
      if (typeof last === "string") parts[parts.length - 1] = last + segment;
      else parts.push(segment);
    };
    for (;;) {
      if (at >= n) throw new VectorExportError(`Unterminated <${tag}> in SVG.`);
      if (svg.startsWith("</", at)) {
        const end = svg.indexOf(">", at + 2);
        if (end < 0) throw new VectorExportError(`Unterminated </${tag}>.`);
        const close = svg.slice(at + 2, end).trim();
        if (close !== tag) throw new VectorExportError(`Mismatched close tag </${close}> for <${tag}>.`);
        at = end + 1;
        return { tag, attrs, children, text, parts };
      }
      if (svg.startsWith("<![CDATA[", at)) {
        const end = svg.indexOf("]]>", at + 9);
        if (end < 0) throw new VectorExportError("Unterminated CDATA in SVG.");
        addText(svg.slice(at + 9, end));
        at = end + 3;
        continue;
      }
      if (svg.startsWith("<!--", at)) {
        const end = svg.indexOf("-->", at + 4);
        if (end < 0) throw new VectorExportError("Unterminated comment in SVG.");
        at = end + 3;
        continue;
      }
      if (svg[at] === "<") {
        const child = parseNode();
        if (child) {
          children.push(child);
          parts.push(child);
        }
        continue;
      }
      const end = svg.indexOf("<", at);
      addText(decodeEntities(svg.slice(at, end < 0 ? n : end)));
      at = end < 0 ? n : end;
    }
  };
  const root = parseNode();
  if (!root || root.tag !== "svg") throw new VectorExportError("Not an SVG document.");
  return root;
}

/** A node's presentation: its own attributes over the inherited ones,
 *  with `style="…"` winning over presentation attributes (CSS order). */
export type Presentation = {
  fill: string | undefined;
  fillOpacity: number;
  /** The fill colour's own alpha (rgba()/8-digit hex), resolved at the
   *  node that sets the colour — folded into the effective opacity by
   *  the walker, so it is counted once and a child that replaces the
   *  fill drops the parent's alpha. */
  fillAlpha: number;
  stroke: string | undefined;
  strokeWidth: number;
  strokeOpacity: number;
  strokeAlpha: number;
  opacity: number;
  fillRule: "nonzero" | "evenodd";
  strokeDasharray: number[] | undefined;
  strokeLinecap: string;
  strokeLinejoin: string;
  clipPath: string | undefined;
  fontFamily: string;
  fontSize: number;
  fontWeight: string;
  textAnchor: "start" | "middle" | "end";
  display: string | undefined;
  visibility: string | undefined;
};

export const DEFAULT_PRESENTATION: Presentation = {
  fill: "#000000",
  fillOpacity: 1,
  fillAlpha: 1,
  stroke: undefined,
  strokeWidth: 1,
  strokeOpacity: 1,
  strokeAlpha: 1,
  opacity: 1,
  fillRule: "nonzero",
  strokeDasharray: undefined,
  strokeLinecap: "butt",
  strokeLinejoin: "miter",
  clipPath: undefined,
  fontFamily: "Arial, Helvetica, sans-serif",
  fontSize: 16,
  fontWeight: "normal",
  textAnchor: "start",
  display: undefined,
  visibility: undefined,
};

function parseStyle(style: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const decl of style.split(";")) {
    const colon = decl.indexOf(":");
    if (colon < 0) continue;
    out[decl.slice(0, colon).trim().toLowerCase()] = decl.slice(colon + 1).trim();
  }
  return out;
}

/** A font size with units: `12` / `12px` is absolute, `70%` / `0.7em` is
 *  of the inherited size — Plotly writes `font-size:70%` on its
 *  super/subscript tspans (seq 548). Anything unparseable keeps the
 *  inherited size, as `num` does for the other lengths. */
function fontSizeOf(value: string | undefined, parent: number): number {
  if (value === undefined) return parent;
  const v = value.trim().toLowerCase();
  if (v.endsWith("%")) {
    const n = Number(v.slice(0, -1));
    return Number.isFinite(n) && n > 0 ? (parent * n) / 100 : parent;
  }
  if (v.endsWith("em")) {
    const n = Number(v.slice(0, -2));
    return Number.isFinite(n) && n > 0 ? parent * n : parent;
  }
  const n = parseLength(v);
  return n !== null && Number.isFinite(n) && n > 0 ? n : parent;
}

/** A CSS length in SVG user units (96 CSS px per inch): unitless and `px`
 *  are user units as-is; `pt`/`in`/`cm`/`mm`/`pc` convert. `%`, `em` and
 *  anything unparseable is not a length here — null, so the caller falls
 *  back instead of misreading "12px" as NaN. */
export function parseLength(v: string): number | null {
  const m = /^(-?\d*\.?\d+(?:[eE][-+]?\d+)?)(px|pt|in|cm|mm|pc|%)?$/.exec(v.trim());
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  switch (m[2]) {
    case "pt":
      return (n * 96) / 72;
    case "in":
      return n * 96;
    case "cm":
      return (n * 96) / 2.54;
    case "mm":
      return (n * 96) / 25.4;
    case "pc":
      return n * 16;
    case "%":
      return null;
    default:
      return n;
  }
}

function presentationOf(node: SvgNode, parent: Presentation): Presentation {
  const merged = { ...node.attrs };
  if (merged.style) Object.assign(merged, parseStyle(merged.style));
  const num = (v: string | undefined, fallback: number) => {
    if (v === undefined) return fallback;
    const n = parseLength(v);
    return n !== null && Number.isFinite(n) ? n : fallback;
  };
  // Opacities clamp to 0–1 (CSS): unclamped, fill-opacity="2" reached a
  // PDF ExtGState as `/ca 2` and opacity="-1" extrapolated EPS colours
  // past white (`1 2 2 setrgbcolor`). A negative stroke-width is an
  // invalid declaration, so the inherited width stands (CSS drops it).
  const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
  const opacityOf = (v: string | undefined, fallback: number) => clamp01(num(v, fallback));
  const strokeWidthOf = (v: string | undefined, fallback: number) => {
    const n = v === undefined ? null : parseLength(v);
    return n !== null && Number.isFinite(n) && n >= 0 ? n : fallback;
  };
  const dash = merged["stroke-dasharray"];
  return {
    fill: merged.fill !== undefined ? (merged.fill === "none" ? undefined : merged.fill) : parent.fill,
    fillOpacity: opacityOf(merged["fill-opacity"], parent.fillOpacity),
    fillAlpha: merged.fill !== undefined ? (parseColor(merged.fill)?.a ?? 1) : parent.fillAlpha,
    stroke: merged.stroke !== undefined ? (merged.stroke === "none" ? undefined : merged.stroke) : parent.stroke,
    strokeWidth: strokeWidthOf(merged["stroke-width"], parent.strokeWidth),
    strokeOpacity: opacityOf(merged["stroke-opacity"], parent.strokeOpacity),
    strokeAlpha: merged.stroke !== undefined ? (parseColor(merged.stroke)?.a ?? 1) : parent.strokeAlpha,
    opacity: merged.opacity !== undefined ? parent.opacity * clamp01(num(merged.opacity, 1)) : parent.opacity,
    fillRule: merged["fill-rule"] === "evenodd" ? "evenodd" : parent.fillRule,
    strokeDasharray:
      dash === undefined
        ? parent.strokeDasharray
        : dash === "none"
          ? undefined
          : dash
              .split(/[\s,]+/)
              .map((s) => parseLength(s))
              .filter((x): x is number => x !== null && Number.isFinite(x) && x >= 0),
    strokeLinecap: merged["stroke-linecap"] ?? parent.strokeLinecap,
    strokeLinejoin: merged["stroke-linejoin"] ?? parent.strokeLinejoin,
    clipPath: merged["clip-path"],
    fontFamily: merged["font-family"] ?? parent.fontFamily,
    fontSize: fontSizeOf(merged["font-size"], parent.fontSize),
    fontWeight: merged["font-weight"] ?? parent.fontWeight,
    textAnchor:
      merged["text-anchor"] === "middle" || merged["text-anchor"] === "end"
        ? merged["text-anchor"]
        : merged["text-anchor"] === "start"
          ? "start"
          : parent.textAnchor,
    display: merged.display ?? parent.display,
    visibility: merged.visibility ?? parent.visibility,
  };
}

// ── 2-D matrices [a b c d e f]: x' = a·x + c·y + e, y' = b·x + d·y + f ──

export type Matrix = [number, number, number, number, number, number];
export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];
export const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const applyToPoint = (m: Matrix, x: number, y: number): [number, number] => [
  m[0] * x + m[2] * y + m[4],
  m[1] * x + m[3] * y + m[5],
];

function parseTransform(value: string | undefined): Matrix {
  if (!value) return IDENTITY;
  let m: Matrix = IDENTITY;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(value)) !== null) {
    const tokens = match[2]!.split(/[\s,]+/).filter(Boolean);
    const nums = tokens.map(Number);
    if (tokens.some((t) => !DECIMAL_RE.test(t)) || nums.some((x) => !Number.isFinite(x)))
      throw new VectorExportError(`Bad transform “${value}” in SVG.`);
    let t: Matrix = IDENTITY;
    if (match[1] === "translate") t = [1, 0, 0, 1, nums[0] ?? 0, nums[1] ?? 0];
    else if (match[1] === "scale") t = [nums[0] ?? 1, 0, 0, nums[1] ?? nums[0] ?? 1, 0, 0];
    else if (match[1] === "rotate") {
      const a = ((nums[0] ?? 0) * Math.PI) / 180;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const cx = nums[1] ?? 0;
      const cy = nums[2] ?? 0;
      t = [cos, sin, -sin, cos, cx - cos * cx + sin * cy, cy - sin * cx - cos * cy];
    } else if (match[1] === "matrix") {
      // A matrix() that is not six numbers is malformed (Low#101):
      // refuse loudly instead of silently falling through to identity.
      if (nums.length !== 6) throw new VectorExportError(`Bad transform “${value}” in SVG.`);
      t = [nums[0]!, nums[1]!, nums[2]!, nums[3]!, nums[4]!, nums[5]!];
    }
    else if (match[1] === "skewX") t = [1, 0, Math.tan(((nums[0] ?? 0) * Math.PI) / 180), 1, 0, 0];
    else if (match[1] === "skewY") t = [1, Math.tan(((nums[0] ?? 0) * Math.PI) / 180), 0, 1, 0, 0];
    m = multiply(m, t);
  }
  // Anything the known functions did not consume (rotateX, garbage) is
  // not silently dropped (Low#101): the transform refuses as a whole.
  const leftover = value.replace(/(?:matrix|translate|scale|rotate|skewX|skewY)\s*\([^)]*\)/g, "").replace(/[\s,]/g, "");
  if (leftover) throw new VectorExportError(`Bad transform “${value}” in SVG.`);
  return m;
}

// ── Path data ────────────────────────────────────────────────────────────

export type PathSeg =
  | { kind: "M"; x: number; y: number }
  | { kind: "L"; x: number; y: number }
  | { kind: "C"; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { kind: "Z" };

/** Path data to absolute segments (M/L/cubic C/Z). Arcs become cubics,
 *  quadratics become cubics, shorthand commands reflect their control
 *  point — the PDF/EPS backends only ever see M/L/C/Z. */
export function parsePathData(d: string): PathSeg[] {
  const tokens: (string | number)[] = [];
  const re = /[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g;
  let m: RegExpExecArray | null;
  let scanned = 0;
  while ((m = re.exec(d)) !== null) {
    // Anything between tokens other than separators is garbage the regex
    // stepped over ("XYZ" would otherwise read as a close-path): a path
    // that cannot be read whole is an error, never a silent misread.
    if (!/^[\s,]*$/.test(d.slice(scanned, m.index)))
      throw new VectorExportError(`Bad path data near “${d.slice(0, 40)}”.`);
    scanned = m.index + m[0].length;
    const t = m[0];
    tokens.push(/[MmLlHhVvCcSsQqTtAaZz]/.test(t) ? t : Number(t));
  }
  if (!/^[\s,]*$/.test(d.slice(scanned))) throw new VectorExportError(`Bad path data near “${d.slice(0, 40)}”.`);
  const segs: PathSeg[] = [];
  let i = 0;
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  let cmd = "";
  let prevCubic: [number, number] | null = null;
  let prevQuad: [number, number] | null = null;
  const nextNum = (): number => {
    const t = tokens[i++];
    if (typeof t !== "number") throw new VectorExportError(`Bad path data near “${d.slice(0, 40)}”.`);
    return t;
  };
  const hasNum = () => typeof tokens[i] === "number";
  while (i < tokens.length) {
    const t = tokens[i];
    if (typeof t === "string") {
      cmd = t;
      i++;
      if (cmd === "Z" || cmd === "z") {
        segs.push({ kind: "Z" });
        cx = sx;
        cy = sy;
        prevCubic = null;
        prevQuad = null;
        continue;
      }
    } else if (!cmd) throw new VectorExportError("Path data starts with a number, not a command.");
    const rel = cmd === cmd.toLowerCase();
    const at = (x: number, y: number): [number, number] => (rel ? [cx + x, cy + y] : [x, y]);
    switch (cmd.toUpperCase()) {
      case "M": {
        const [x, y] = at(nextNum(), nextNum());
        segs.push({ kind: "M", x, y });
        cx = x;
        cy = y;
        sx = x;
        sy = y;
        prevCubic = null;
        prevQuad = null;
        cmd = rel ? "l" : "L";
        break;
      }
      case "L": {
        const [x, y] = at(nextNum(), nextNum());
        segs.push({ kind: "L", x, y });
        cx = x;
        cy = y;
        prevCubic = null;
        prevQuad = null;
        break;
      }
      case "H": {
        const x = rel ? cx + nextNum() : nextNum();
        segs.push({ kind: "L", x, y: cy });
        cx = x;
        prevCubic = null;
        prevQuad = null;
        break;
      }
      case "V": {
        const y = rel ? cy + nextNum() : nextNum();
        segs.push({ kind: "L", x: cx, y });
        cy = y;
        prevCubic = null;
        prevQuad = null;
        break;
      }
      case "C": {
        const [x1, y1] = at(nextNum(), nextNum());
        const [x2, y2] = at(nextNum(), nextNum());
        const [x, y] = at(nextNum(), nextNum());
        segs.push({ kind: "C", x1, y1, x2, y2, x, y });
        prevCubic = [x2, y2];
        prevQuad = null;
        cx = x;
        cy = y;
        break;
      }
      case "S": {
        const [x2, y2] = at(nextNum(), nextNum());
        const [x, y] = at(nextNum(), nextNum());
        const [x1, y1] = prevCubic ? [2 * cx - prevCubic[0], 2 * cy - prevCubic[1]] : [cx, cy];
        segs.push({ kind: "C", x1, y1, x2, y2, x, y });
        prevCubic = [x2, y2];
        prevQuad = null;
        cx = x;
        cy = y;
        break;
      }
      case "Q": {
        const [qx, qy] = at(nextNum(), nextNum());
        const [x, y] = at(nextNum(), nextNum());
        segs.push({
          kind: "C",
          x1: cx + (2 / 3) * (qx - cx),
          y1: cy + (2 / 3) * (qy - cy),
          x2: x + (2 / 3) * (qx - x),
          y2: y + (2 / 3) * (qy - y),
          x,
          y,
        });
        prevQuad = [qx, qy];
        prevCubic = null;
        cx = x;
        cy = y;
        break;
      }
      case "T": {
        const [x, y] = at(nextNum(), nextNum());
        const qx: number = prevQuad ? 2 * cx - prevQuad[0] : cx;
        const qy: number = prevQuad ? 2 * cy - prevQuad[1] : cy;
        segs.push({
          kind: "C",
          x1: cx + (2 / 3) * (qx - cx),
          y1: cy + (2 / 3) * (qy - cy),
          x2: x + (2 / 3) * (qx - x),
          y2: y + (2 / 3) * (qy - y),
          x,
          y,
        });
        prevQuad = [qx, qy];
        prevCubic = null;
        cx = x;
        cy = y;
        break;
      }
      case "A": {
        const rx = Math.abs(nextNum());
        const ry = Math.abs(nextNum());
        const rot = (nextNum() * Math.PI) / 180;
        const large = nextNum() !== 0;
        const sweep = nextNum() !== 0;
        const [x, y] = at(nextNum(), nextNum());
        for (const s of arcToCubics(cx, cy, rx, ry, rot, large, sweep, x, y)) segs.push(s);
        prevCubic = null;
        prevQuad = null;
        cx = x;
        cy = y;
        break;
      }
      default:
        throw new VectorExportError(`Unsupported path command “${cmd}”.`);
    }
    if (!hasNum() && i < tokens.length && typeof tokens[i] === "string") continue;
  }
  return segs;
}

/** An SVG elliptical arc as cubic segments (endpoint → centre parameterisation, split at ≤90°). */
function arcToCubics(
  x1: number,
  y1: number,
  rx: number,
  ry: number,
  phi: number,
  large: boolean,
  sweep: boolean,
  x2: number,
  y2: number,
): PathSeg[] {
  // Non-finite operands (or a NaN endpoint) draw nothing honest (Low#102):
  // fall back to a straight line to a finite endpoint, else no segment.
  if (![x1, y1, rx, ry, phi, x2, y2].every(Number.isFinite))
    return Number.isFinite(x2) && Number.isFinite(y2) ? [{ kind: "L", x: x2, y: y2 }] : [];
  if (rx === 0 || ry === 0) return [{ kind: "L", x: x2, y: y2 }];
  const cos = Math.cos(phi);
  const sin = Math.sin(phi);
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const x1p = cos * dx + sin * dy;
  const y1p = -sin * dx + cos * dy;
  let rx2 = rx * rx;
  let ry2 = ry * ry;
  const num = rx2 * ry2 - rx2 * y1p * y1p - ry2 * x1p * x1p;
  const den = rx2 * y1p * y1p + ry2 * x1p * x1p;
  let k = num <= 0 ? 0 : Math.sqrt(Math.max(0, num / den));
  if (large === sweep) k = -k;
  const cxp = (k * rx * y1p) / ry;
  const cyp = (-k * ry * x1p) / rx;
  const cx = cos * cxp - sin * cyp + (x1 + x2) / 2;
  const cy = sin * cxp + cos * cyp + (y1 + y2) / 2;
  if (num <= 0) {
    const lambda = Math.sqrt(Math.max(0, den / (rx2 * ry2)));
    rx2 = (rx * lambda) ** 2;
    ry2 = (ry * lambda) ** 2;
  }
  const rxS = Math.sqrt(rx2);
  const ryS = Math.sqrt(ry2);
  const angle = (ux: number, uy: number, vx: number, vy: number) => {
    const dot = ux * vx + uy * vy;
    const len = Math.hypot(ux, uy) * Math.hypot(vx, vy);
    let a = Math.acos(Math.min(1, Math.max(-1, dot / len)));
    if (ux * vy - uy * vx < 0) a = -a;
    return a;
  };
  const v1x = (x1p - cxp) / rxS;
  const v1y = (y1p - cyp) / ryS;
  const v2x = (-x1p - cxp) / rxS;
  const v2y = (-y1p - cyp) / ryS;
  const start = angle(1, 0, v1x, v1y);
  let delta = angle(v1x, v1y, v2x, v2y);
  if (!sweep && delta > 0) delta -= 2 * Math.PI;
  if (sweep && delta < 0) delta += 2 * Math.PI;
  const parts = Math.max(1, Math.ceil(Math.abs(delta) / (Math.PI / 2)));
  const out: PathSeg[] = [];
  for (let p = 0; p < parts; p++) {
    const a0 = start + (delta * p) / parts;
    const a1 = start + (delta * (p + 1)) / parts;
    const t = (4 / 3) * Math.tan((a1 - a0) / 4);
    const p0 = pointOnEllipse(a0);
    const p3 = pointOnEllipse(a1);
    const p1: [number, number] = [p0[0] + t * tangent(a0)[0], p0[1] + t * tangent(a0)[1]];
    const p2: [number, number] = [p3[0] - t * tangent(a1)[0], p3[1] - t * tangent(a1)[1]];
    out.push({ kind: "C", x1: p1[0], y1: p1[1], x2: p2[0], y2: p2[1], x: p3[0], y: p3[1] });
  }
  // A degenerate centre (zero denominator) can still yield non-finite
  // parts from finite operands (Low#102): one bad part falls back to
  // the endpoint line instead of poisoning the path.
  const finitePart = (s: PathSeg) =>
    s.kind !== "C" || [s.x1, s.y1, s.x2, s.y2, s.x, s.y].every(Number.isFinite);
  return out.every(finitePart) ? out : [{ kind: "L", x: x2, y: y2 }];
  function pointOnEllipse(a: number): [number, number] {
    return [
      cx + rxS * Math.cos(a) * cos - ryS * Math.sin(a) * sin,
      cy + rxS * Math.cos(a) * sin + ryS * Math.sin(a) * cos,
    ];
  }
  function tangent(a: number): [number, number] {
    return [
      -rxS * Math.sin(a) * cos - ryS * Math.cos(a) * sin,
      -rxS * Math.sin(a) * sin + ryS * Math.cos(a) * cos,
    ];
  }
}

// ── Paints ───────────────────────────────────────────────────────────────

export type Paint =
  | { kind: "none" }
  | { kind: "rgb"; r: number; g: number; b: number }
  | { kind: "gray"; v: number }
  | { kind: "cmyk"; c: number; m: number; y: number; k: number };

function paintOf(value: string | undefined, colorMode: ColorMode): Paint {
  if (value === undefined) return { kind: "none" };
  const v = value.trim();
  if (v === "none") return { kind: "none" };
  if (v.startsWith("url("))
    throw new VectorExportError(`Cannot draw a ${v} fill/stroke as vector output — gradients and patterns are not supported.`);
  const c = parseColor(v);
  if (!c) throw new VectorExportError(`Cannot parse colour “${v}”.`);
  if (c.a === 0) return { kind: "none" };
  if (colorMode === "grayscale") return { kind: "gray", v: grayOf(c) / 255 };
  if (colorMode === "cmyk") {
    const [cc, mm, yy, kk] = rgbToCmyk(c.r / 255, c.g / 255, c.b / 255);
    return { kind: "cmyk", c: cc, m: mm, y: yy, k: kk };
  }
  return { kind: "rgb", r: c.r / 255, g: c.g / 255, b: c.b / 255 };
}

export const fmt = (n: number) => {
  // A non-finite coordinate is malformed input, never a silent 0: the
  // drawing either converts whole or errors so the caller can fall back.
  if (!Number.isFinite(n)) throw new VectorExportError("A value in the drawing is not finite — it cannot be drawn as vector output.");
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(4).replace(/0+$/, "").replace(/\.$/, "");
};

// ── Text runs (seq 548) ────────────────────────────────────────────────

export interface TextRun {
  text: string;
  size: number;
  family: string;
  bold: boolean;
  dy: number;
  x: number;
  line: number;
  anchored: boolean;
}

function svgLength(value: string | undefined, base: number): number | undefined {
  if (value === undefined) return undefined;
  const v = value.trim().toLowerCase();
  if (!v) return undefined;
  if (v.endsWith("%")) {
    const n = Number(v.slice(0, -1));
    return Number.isFinite(n) ? (base * n) / 100 : undefined;
  }
  if (v.endsWith("em")) {
    const n = Number(v.slice(0, -2));
    return Number.isFinite(n) ? base * n : undefined;
  }
  return parseLength(v) ?? undefined;
}

const isBold = (pres: Presentation): boolean => pres.fontWeight === "bold" || Number(pres.fontWeight) >= 600;

export function textRuns(node: SvgNode, parent: Presentation): TextRun[] {
  const runs: TextRun[] = [];
  const baseX = Number(node.attrs.x ?? 0);
  const baseY = Number(node.attrs.y ?? 0);
  let cx = baseX;
  let cy = baseY;
  let line = 0;
  let anchored = true;
  const pushText = (text: string, pres: Presentation) => {
    const clean = text.replace(/\u200B/g, "");
    if (!clean) return;
    runs.push({ text: clean, size: pres.fontSize, family: pres.fontFamily, bold: isBold(pres), dy: cy - baseY, x: cx, line, anchored });
    cx += measureTextWidth(clean, pres.fontSize, pres.fontFamily, isBold(pres));
  };
  const shiftCursor = (el: SvgNode, pres: Presentation): boolean => {
    if (el.tag !== "tspan") return false;
    const x = svgLength(el.attrs.x, pres.fontSize);
    const y = svgLength(el.attrs.y, pres.fontSize);
    if (x !== undefined) cx = x;
    if (y !== undefined) cy = y;
    const dy = svgLength(el.attrs.dy, pres.fontSize);
    if (dy !== undefined) cy += dy;
    return x !== undefined;
  };
  const walkParts = (el: SvgNode, pres: Presentation): void => {
    const parts = el.parts ?? [el.text, ...el.children];
    for (const part of parts) {
      if (typeof part === "string") {
        pushText(part, pres);
        continue;
      }
      if (part.tag !== "tspan" && part.tag !== "a") continue;
      const childPres = presentationOf(part, pres);
      shiftCursor(part, childPres);
      walkParts(part, childPres);
    }
  };
  const startsNewLine = (el: SvgNode, pres: Presentation): boolean => {
    if (svgLength(el.attrs.x, pres.fontSize) !== undefined) return true;
    if (svgLength(el.attrs.y, pres.fontSize) !== undefined) return true;
    const dy = svgLength(el.attrs.dy, pres.fontSize);
    return dy !== undefined && dy >= 0.8 * pres.fontSize;
  };
  const topParts = node.parts ?? [node.text, ...node.children];
  for (const part of topParts) {
    if (typeof part === "string") {
      pushText(part, parent);
      continue;
    }
    if (part.tag !== "tspan" && part.tag !== "a") continue;
    const childPres = presentationOf(part, parent);
    if (part.tag === "tspan" && !startsNewLine(part, childPres)) {
      shiftCursor(part, childPres);
      walkParts(part, childPres);
      continue;
    }
    line++;
    anchored = shiftCursor(part, childPres) || (line === 1 && runs.length === 0);
    walkParts(part, childPres);
  }
  return runs;
}

let canvasCtx: { font: string; measureText: (s: string) => { width: number } } | null | undefined;
export function measureTextWidth(text: string, size: number, family: string, bold: boolean): number {
  if (canvasCtx === undefined) {
    canvasCtx = null;
    try {
      if (typeof document !== "undefined") {
        const canvas = document.createElement("canvas");
        canvasCtx = canvas.getContext("2d");
      }
    } catch {
      canvasCtx = null;
    }
  }
  if (canvasCtx) {
    canvasCtx.font = `${bold ? "bold " : ""}${size}px ${family}`;
    return canvasCtx.measureText(text).width;
  }
  return text.length * size * 0.6;
}

// ── The shared walker ────────────────────────────────────────────────────

export interface Backend {
  save(): void;
  restore(): void;
  concat(m: Matrix): void;
  clipPath(segs: PathSeg[]): void;
  drawPath(
    segs: PathSeg[],
    fill: Paint,
    fillOpacity: number,
    fillRule: "nonzero" | "evenodd",
    stroke: Paint,
    strokeWidth: number,
    strokeOpacity: number,
    dash: number[] | undefined,
    cap: string,
    join: string,
  ): void;
  drawText(
    x: number,
    y: number,
    text: string,
    size: number,
    family: string,
    bold: boolean,
    anchor: "start" | "middle" | "end",
    fill: Paint,
    opacity: number,
  ): void;
}

export interface WalkState {
  root: SvgNode;
  defsById: Map<string, SvgNode>;
}

function indexDefs(node: SvgNode, into: Map<string, SvgNode>): void {
  const id = node.attrs.id;
  if (id) into.set(id, node);
  for (const c of node.children) indexDefs(c, into);
}

function ellipseSegs(cx: number, cy: number, rx: number, ry: number): PathSeg[] {
  const k = 0.5522847498;
  return [
    { kind: "M", x: cx + rx, y: cy },
    { kind: "C", x1: cx + rx, y1: cy + k * ry, x2: cx + k * rx, y2: cy + ry, x: cx, y: cy + ry },
    { kind: "C", x1: cx - k * rx, y1: cy + ry, x2: cx - rx, y2: cy + k * ry, x: cx - rx, y: cy },
    { kind: "C", x1: cx - rx, y1: cy - k * ry, x2: cx - k * rx, y2: cy - ry, x: cx, y: cy - ry },
    { kind: "C", x1: cx + k * rx, y1: cy - ry, x2: cx + rx, y2: cy - k * ry, x: cx + rx, y: cy },
    { kind: "Z" },
  ];
}

function roundedRectSegs(x: number, y: number, w: number, h: number, rx: number, ry: number): PathSeg[] {
  // A negative radius is invalid geometry; clamp to a square corner
  // instead of drawing the path outside the rect (x + r with r < 0).
  const r = Math.max(0, Math.min(rx, w / 2));
  const q = Math.max(0, Math.min(ry, h / 2));
  const k = 0.5522847498;
  return [
    { kind: "M", x: x + r, y },
    { kind: "L", x: x + w - r, y },
    { kind: "C", x1: x + w - r + k * r, y1: y, x2: x + w, y2: y + q - k * q, x: x + w, y: y + q },
    { kind: "L", x: x + w, y: y + h - q },
    { kind: "C", x1: x + w, y1: y + h - q + k * q, x2: x + w - r + k * r, y2: y + h, x: x + w - r, y: y + h },
    { kind: "L", x: x + r, y: y + h },
    { kind: "C", x1: x + r - k * r, y1: y + h, x2: x, y2: y + h - q + k * q, x: x, y: y + h - q },
    { kind: "L", x, y: y + q },
    { kind: "C", x1: x, y1: y + q - k * q, x2: x + r - k * r, y2: y, x: x + r, y },
    { kind: "Z" },
  ];
}

function shapeSegs(node: SvgNode): PathSeg[] | null {
  const a = node.attrs;
  // An absent length takes its default; a present one that does not read
  // as a finite number ("NaN", "1e999", "100%") is malformed input — an
  // error here, not a silent 0 that moves the shape.
  const num = (v: string | undefined, d = 0) => {
    if (v === undefined) return d;
    const t = v.trim();
    const n = Number(t);
    if (!DECIMAL_RE.test(t) || !Number.isFinite(n))
      throw new VectorExportError(`Bad length “${v}” on <${node.tag}> in SVG.`);
    return n;
  };
  switch (node.tag) {
    case "path": {
      const d = a.d ?? "";
      return d.trim() ? parsePathData(d) : null;
    }
    case "rect": {
      const x = num(a.x);
      const y = num(a.y);
      const w = num(a.width);
      const h = num(a.height);
      if (w <= 0 || h <= 0) return null;
      const rx = num(a.rx, num(a.ry));
      const ry = num(a.ry, num(a.rx));
      if (rx > 0 || ry > 0) return roundedRectSegs(x, y, w, h, rx, ry);
      return [
        { kind: "M", x, y },
        { kind: "L", x: x + w, y },
        { kind: "L", x: x + w, y: y + h },
        { kind: "L", x, y: y + h },
        { kind: "Z" },
      ];
    }
    case "circle": {
      const r = num(a.r);
      if (r <= 0) return null;
      return ellipseSegs(num(a.cx), num(a.cy), r, r);
    }
    case "ellipse": {
      const rx = num(a.rx);
      const ry = num(a.ry);
      if (rx <= 0 || ry <= 0) return null;
      return ellipseSegs(num(a.cx), num(a.cy), rx, ry);
    }
    case "line": {
      return [
        { kind: "M", x: num(a.x1), y: num(a.y1) },
        { kind: "L", x: num(a.x2), y: num(a.y2) },
      ];
    }
    case "polyline":
    case "polygon": {
      const tokens = (a.points ?? "").trim().split(/[\s,]+/).filter(Boolean);
      const pts = tokens.map(Number);
      // A dangling half-point or a non-finite coordinate is malformed
      // input, not a shorter shape: error rather than draw part of it.
      // One whole point paints nothing, in SVG as here, so it stays null.
      if (tokens.some((t) => !DECIMAL_RE.test(t)) || pts.some((n) => !Number.isFinite(n)) || pts.length % 2 !== 0)
        throw new VectorExportError(`Bad points on <${node.tag}> in SVG.`);
      if (pts.length < 4) return null;
      const segs: PathSeg[] = [{ kind: "M", x: pts[0]!, y: pts[1]! }];
      for (let i = 2; i + 1 < pts.length; i += 2) segs.push({ kind: "L", x: pts[i]!, y: pts[i + 1]! });
      if (node.tag === "polygon") segs.push({ kind: "Z" });
      return segs;
    }
    default:
      return null;
  }
}

function clipSegs(clip: SvgNode): PathSeg[] {
  const out: PathSeg[] = [];
  for (const child of clip.children) {
    if (child.tag === "clipPath") {
      out.push(...clipSegs(child));
      continue;
    }
    const segs = shapeSegs(child);
    if (!segs) throw new VectorExportError(`Unsupported element <${child.tag}> inside a clipPath.`);
    const m = parseTransform(child.attrs.transform);
    out.push(
      ...segs.map((s): PathSeg => {
        if (s.kind === "M" || s.kind === "L") {
          const [x, y] = applyToPoint(m, s.x, s.y);
          return { ...s, x, y };
        }
        if (s.kind === "C") {
          const [x1, y1] = applyToPoint(m, s.x1, s.y1);
          const [x2, y2] = applyToPoint(m, s.x2, s.y2);
          const [x, y] = applyToPoint(m, s.x, s.y);
          return { ...s, x1, y1, x2, y2, x, y };
        }
        return s;
      }),
    );
  }
  return out;
}

export function walk(
  node: SvgNode,
  pres: Presentation,
  matrix: Matrix,
  state: WalkState,
  backend: Backend,
  colorMode: ColorMode,
): void {
  const p = presentationOf(node, pres);
  if (p.display === "none" || p.visibility === "hidden" || p.visibility === "collapse") return;
  const m = multiply(matrix, parseTransform(node.attrs.transform));
  const effOpacity = p.opacity;
  const applyClip = (): boolean => {
    const clip = p.clipPath;
    if (!clip) return false;
    const idMatch = /^url\(#([^)]+)\)$/.exec(clip.trim());
    if (!idMatch) throw new VectorExportError(`Unsupported clip-path “${clip}”.`);
    const clipNode = state.defsById.get(idMatch[1]!);
    if (!clipNode || clipNode.tag !== "clipPath") throw new VectorExportError(`Unknown clipPath #${idMatch[1]}.`);
    backend.clipPath(clipSegs(clipNode));
    return true;
  };
  const withMatrix = (fn: () => void) => {
    backend.save();
    backend.concat(m);
    const clipped = applyClip();
    if (clipped) backend.save();
    fn();
    if (clipped) backend.restore();
    backend.restore();
  };
  switch (node.tag) {
    case "defs":
    case "clipPath":
    case "title":
    case "desc":
    case "metadata":
      return;
    case "image":
      throw new VectorExportError("An <image> element cannot be drawn as vector output — it is raster content.");
    case "use":
      // A <use> clones another element; the converter does not resolve
      // references, so the clone would vanish from vector output.
      throw new VectorExportError("A <use> element cannot be drawn as vector output — its referenced shape would be lost.");
    case "g":
    case "svg": {
      let extra = IDENTITY;
      if (node.tag === "svg") {
        const vb = (node.attrs.viewBox ?? "").trim().split(/[\s,]+/).filter(Boolean).map(Number);
        const w = parseLength(node.attrs.width ?? "") ?? NaN;
        const h = parseLength(node.attrs.height ?? "") ?? NaN;
        if (vb.length === 4 && vb.every(Number.isFinite) && Number.isFinite(w) && Number.isFinite(h) && vb[2]! > 0 && vb[3]! > 0) {
          extra = multiply(
            [w / vb[2]!, 0, 0, h / vb[3]!, Number(node.attrs.x ?? 0), Number(node.attrs.y ?? 0)],
            [1, 0, 0, 1, -vb[0]!, -vb[1]!],
          );
        } else {
          extra = [1, 0, 0, 1, Number(node.attrs.x ?? 0), Number(node.attrs.y ?? 0)];
        }
      }
      const childMatrix = multiply(m, extra);
      backend.save();
      backend.concat(childMatrix);
      const clipped = applyClip();
      if (clipped) backend.save();
      for (const child of node.children) walk(child, p, IDENTITY, state, backend, colorMode);
      if (clipped) backend.restore();
      backend.restore();
      return;
    }
    case "text": {
      const text = textContent(node);
      if (!text) return;
      const runs = textRuns(node, p);
      if (!runs.length) return;
      withMatrix(() => {
        const fill = paintOf(p.fill, colorMode);
        if (fill.kind === "none") return;
        const lines = new Map<number, TextRun[]>();
        for (const run of runs) {
          const lineRuns = lines.get(run.line) ?? [];
          lineRuns.push(run);
          lines.set(run.line, lineRuns);
        }
        for (const lineRuns of lines.values()) {
          const widths = lineRuns.map((r) => measureTextWidth(r.text, r.size, r.family, r.bold));
          const total = widths.reduce((a, b) => a + b, 0);
          const first = lineRuns[0]!;
          const shift =
            !first.anchored || p.textAnchor === "start"
              ? 0
              : p.textAnchor === "middle"
                ? -total / 2
                : -total;
          for (const run of lineRuns) {
            backend.drawText(
              run.x + shift,
              Number(node.attrs.y ?? 0) + run.dy,
              run.text,
              run.size,
              run.family,
              run.bold,
              "start",
              fill,
              effOpacity * p.fillOpacity * p.fillAlpha,
            );
          }
        }
      });
      return;
    }
    default: {
      const segs = shapeSegs(node);
      if (!segs) {
        for (const child of node.children) walk(child, p, m, state, backend, colorMode);
        return;
      }
      withMatrix(() => {
        const fill = node.tag === "line" ? { kind: "none" as const } : paintOf(p.fill, colorMode);
        const stroke = paintOf(p.stroke, colorMode);
        if (fill.kind === "none" && stroke.kind === "none") return;
        backend.drawPath(
          segs,
          fill,
          effOpacity * p.fillOpacity * p.fillAlpha,
          p.fillRule,
          stroke,
          p.strokeWidth,
          effOpacity * p.strokeOpacity * p.strokeAlpha,
          p.strokeDasharray,
          p.strokeLinecap,
          p.strokeLinejoin,
        );
      });
      return;
    }
  }
}

function textContent(node: SvgNode): string {
  let out = node.text;
  for (const child of node.children) {
    if (child.tag === "tspan") out += textContent(child);
    else if (child.tag === "a") out += textContent(child);
  }
  return out.trim();
}

export function svgSize(root: SvgNode): { width: number; height: number } {
  const w = parseLength(root.attrs.width ?? "");
  const h = parseLength(root.attrs.height ?? "");
  if (w !== null && h !== null && w > 0 && h > 0) return { width: w, height: h };
  const vb = (root.attrs.viewBox ?? "").trim().split(/[\s,]+/).filter(Boolean).map(Number);
  if (vb.length === 4 && vb.every(Number.isFinite) && vb[2]! > 0 && vb[3]! > 0)
    return { width: vb[2]!, height: vb[3]! };
  throw new VectorExportError("The SVG has no width/height or viewBox.");
}

export function prepare(svg: string): { root: SvgNode; state: WalkState; width: number; height: number } {
  const root = parseSvg(svg);
  const defsById = new Map<string, SvgNode>();
  indexDefs(root, defsById);
  const { width, height } = svgSize(root);
  return { root, state: { root, defsById }, width, height };
}

/** The root viewBox as a matrix into the root's own width/height. */
export function rootViewBoxMatrix(root: SvgNode, width: number, height: number): Matrix {
  const vb = (root.attrs.viewBox ?? "").trim().split(/[\s,]+/).filter(Boolean).map(Number);
  if (vb.length === 4 && vb.every(Number.isFinite) && vb[2]! > 0 && vb[3]! > 0)
    return multiply([width / vb[2]!, 0, 0, height / vb[3]!, 0, 0], [1, 0, 0, 1, -vb[0]!, -vb[1]!]);
  return IDENTITY;
}

/** Drop the background paint of an SVG: every full-canvas rect at the root or inside a transform-less group. */
export function stripBackgroundRect(root: SvgNode, width: number, height: number): void {
  const isBg = (node: SvgNode): boolean => {
    if (node.tag !== "rect") return false;
    const num = (v: string | undefined): number | null => (v === undefined ? null : parseLength(v));
    const x = num(node.attrs.x);
    const y = num(node.attrs.y);
    const w = num(node.attrs.width);
    const h = num(node.attrs.height);
    return (x === null || x === 0) && (y === null || y === 0) && w === width && h === height;
  };
  const strip = (node: SvgNode): void => {
    node.children = node.children.filter((child) => {
      if (isBg(child)) return false;
      if (child.tag === "g" && !child.attrs.transform) strip(child);
      return true;
    });
  };
  strip(root);
}
