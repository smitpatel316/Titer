// Color modes, conversions, and figure recoloring for publication export (seq 216/217).

export type ColorMode = "color" | "grayscale" | "cmyk" | "monochrome";

export const COLOR_MODES: { value: ColorMode; label: string }[] = [
  { value: "color", label: "Color" },
  { value: "grayscale", label: "Grayscale" },
  { value: "cmyk", label: "CMYK" },
  { value: "monochrome", label: "Monochrome" },
];

/** The colour modes the export dialog offers for `format` (seq 216):
 *  TIFF takes all four (Prism also offers monochrome there, and only
 *  there); EPS/PDF take colour, grayscale and CMYK; the rest take colour
 *  and grayscale — CMYK has no form for them, monochrome neither. */
export function colorModesFor(format: string): { value: ColorMode; label: string }[] {
  if (format === "tiff") return COLOR_MODES;
  if (format === "eps" || format === "pdf") return COLOR_MODES.filter((m) => m.value !== "monochrome");
  return COLOR_MODES.filter((m) => m.value !== "cmyk" && m.value !== "monochrome");
}

export class VectorExportError extends Error {}

export type Rgb = { r: number; g: number; b: number; a: number };

const NAMED_COLORS: Record<string, [number, number, number]> = {
  black: [0, 0, 0],
  silver: [192, 192, 192],
  gray: [128, 128, 128],
  grey: [128, 128, 128],
  white: [255, 255, 255],
  maroon: [128, 0, 0],
  red: [255, 0, 0],
  purple: [128, 0, 128],
  fuchsia: [255, 0, 255],
  magenta: [255, 0, 255],
  green: [0, 128, 0],
  lime: [0, 255, 0],
  olive: [128, 128, 0],
  yellow: [255, 255, 0],
  navy: [0, 0, 128],
  blue: [0, 0, 255],
  teal: [0, 128, 128],
  aqua: [0, 255, 255],
  cyan: [0, 255, 255],
  orange: [255, 165, 0],
};

export function parseColor(value: string): Rgb | null {
  const v = value.trim().toLowerCase();
  if (!v || v === "none") return null;
  if (v === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(v);
  if (hex) {
    const h = hex[1]!;
    const n = (s: string) => parseInt(s, 16);
    if (h.length === 3) return { r: n(h[0]! + h[0]!), g: n(h[1]! + h[1]!), b: n(h[2]! + h[2]!), a: 1 };
    if (h.length === 4)
      return { r: n(h[0]! + h[0]!), g: n(h[1]! + h[1]!), b: n(h[2]! + h[2]!), a: n(h[3]! + h[3]!) / 255 };
    if (h.length === 6) return { r: n(h.slice(0, 2)), g: n(h.slice(2, 4)), b: n(h.slice(4, 6)), a: 1 };
    return { r: n(h.slice(0, 2)), g: n(h.slice(2, 4)), b: n(h.slice(4, 6)), a: n(h.slice(6, 8)) / 255 };
  }
  const fn = /^rgba?\(([^)]*)\)$/.exec(v);
  if (fn) {
    const parts = fn[1]!.split(",").map((s) => s.trim());
    if (parts.length < 3 || parts.length > 4) return null;
    // CSS clamps out-of-range channels (300 -> 255, -5 -> 0) and alpha
    // (2 -> 1) instead of propagating them into paint operands; an empty
    // component is malformed (Number("") is 0, never a silent black).
    const clamp255 = (n: number) => Math.min(255, Math.max(0, n));
    const num = (s: string | undefined): number | null => {
      if (s === undefined || s === "") return null;
      if (s.endsWith("%")) {
        const digits = s.slice(0, -1).trim();
        if (digits === "") return null;
        const n = Number(digits);
        return Number.isFinite(n) ? clamp255((n * 255) / 100) : null;
      }
      const n = Number(s);
      return Number.isFinite(n) ? clamp255(n) : null;
    };
    const r = num(parts[0]);
    const g = num(parts[1]);
    const b = num(parts[2]);
    if (r === null || g === null || b === null) return null;
    let a = 1;
    if (parts.length === 4) {
      const raw = parts[3]!;
      if (raw === "") return null;
      const avText = raw.endsWith("%") ? raw.slice(0, -1).trim() : raw;
      if (avText === "") return null;
      const av = raw.endsWith("%") ? Number(avText) / 100 : Number(avText);
      if (!Number.isFinite(av)) return null;
      a = Math.min(1, Math.max(0, av));
    }
    return { r: Math.round(r), g: Math.round(g), b: Math.round(b), a };
  }
  const named = NAMED_COLORS[v];
  if (named) return { r: named[0], g: named[1], b: named[2], a: 1 };
  return null;
}

export function grayOf(c: Rgb): number {
  return Math.round(0.299 * c.r + 0.587 * c.g + 0.114 * c.b);
}

export function rgbToCmyk(r: number, g: number, b: number): [number, number, number, number] {
  const k = 1 - Math.max(r, g, b);
  if (k >= 1) return [0, 0, 0, 1];
  const d = 1 - k;
  return [(1 - r - k) / d, (1 - g - k) / d, (1 - b - k) / d, k];
}

/** A colour's gray hex (`#4c4c4c`); an alpha colour keeps its alpha as rgba. */
export function grayString(c: Rgb): string {
  const g = grayOf(c);
  if (c.a < 1) return `rgba(${g}, ${g}, ${g}, ${c.a})`;
  const h = g.toString(16).padStart(2, "0");
  return `#${h}${h}${h}`;
}

/** A colour's black-or-white (`#000000` / `#ffffff`); an alpha colour
 *  keeps its alpha as rgba. The threshold is mid-grey: a colour at or
 *  above it reads white, below it black — so black text stays black and
 *  white paper stays white. */
export function blackWhiteString(c: Rgb): string {
  const bw = grayOf(c) >= 128 ? "#ffffff" : "#000000";
  if (c.a < 1) {
    const v = bw === "#ffffff" ? 255 : 0;
    return `rgba(${v}, ${v}, ${v}, ${c.a})`;
  }
  return bw;
}

export function validateExportColorMode(format: string, colorMode: ColorMode): void {
  if (colorMode !== "color" && colorMode !== "grayscale" && colorMode !== "cmyk" && colorMode !== "monochrome")
    throw new Error(`Unknown colour mode “${colorMode}” — the colour modes are color, grayscale, cmyk, monochrome.`);
  if (colorMode === "cmyk" && format !== "eps" && format !== "pdf" && format !== "tiff")
    throw new Error(
      `CMYK is supported for EPS, PDF and TIFF only — ${format} has no CMYK form. Choose color or grayscale.`,
    );
  if (colorMode === "monochrome" && format !== "tiff")
    throw new Error(
      `Monochrome is supported for TIFF only — ${format} has no monochrome form. Choose color or grayscale.`,
    );
}

export function grayscaleFigure<T extends { data: unknown[]; layout: object }>(figure: T): T {
  // Only colour-valued strings are grayscaled: a string under a key that
  // names a colour ("color", "fillcolor", "paper_bgcolor", "colorscale"…)
  // or an element of such an array. Series/category names and titles are
  // text, even when they happen to spell a CSS colour name ("Red") —
  // rewriting those corrupts the legend and the title.
  const isColorKey = (key: string): boolean => {
    const k = key.toLowerCase();
    return k.includes("color") || k === "fill" || k === "stroke";
  };
  const map = (v: unknown, colorContext: boolean): unknown => {
    if (typeof v === "string") {
      if (!colorContext) return v;
      const t = v.trim().toLowerCase();
      if (t === "none" || t === "transparent") return v;
      const c = parseColor(v);
      return c ? grayString(c) : v;
    }
    if (Array.isArray(v)) return v.map((el) => map(el, colorContext));
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) out[k] = map(val, isColorKey(k));
      return out;
    }
    return v;
  };
  return { ...figure, data: figure.data.map((d) => map(d, false)), layout: map(figure.layout, false) as object };
}

/** The figure in black and white (seq 217, Prism's "Black and white"
 *  display choice): the same walk as `grayscaleFigure`, but every colour
 *  becomes black or white by luminance instead of a shade of grey. Series
 *  stay distinguishable by their markers and line styles, as in Prism —
 *  only the colours go. */
export function blackWhiteFigure<T extends { data: unknown[]; layout: object }>(figure: T): T {
  const isColorKey = (key: string): boolean => {
    const k = key.toLowerCase();
    return k.includes("color") || k === "fill" || k === "stroke";
  };
  const map = (v: unknown, colorContext: boolean): unknown => {
    if (typeof v === "string") {
      if (!colorContext) return v;
      const t = v.trim().toLowerCase();
      if (t === "none" || t === "transparent") return v;
      const c = parseColor(v);
      return c ? blackWhiteString(c) : v;
    }
    if (Array.isArray(v)) return v.map((el) => map(el, colorContext));
    if (v && typeof v === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) out[k] = map(val, isColorKey(k));
      return out;
    }
    return v;
  };
  return { ...figure, data: figure.data.map((d) => map(d, false)), layout: map(figure.layout, false) as object };
}

/** A figure with a colour mode applied at render time (seq 217
 *  remainder): grayscale walks the colours to gray, monochrome
 *  thresholds them to black or white, colour and CMYK pass through
 *  (CMYK is applied at emit time by the encoders). The render paths
 *  share this dispatch instead of each inlining the ternary. */
export function recolorFigure<T extends { data: unknown[]; layout: object }>(figure: T, colorMode: ColorMode): T {
  if (colorMode === "grayscale") return grayscaleFigure(figure);
  if (colorMode === "monochrome") return blackWhiteFigure(figure);
  return figure;
}
