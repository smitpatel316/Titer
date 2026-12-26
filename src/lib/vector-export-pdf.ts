// PDF vector backend, base-14 Type1 font + Symbol CMap text encoding, and multipage PDF assembly.
import { deflate } from "pako";
import { SOFTWARE } from "./image-stamp";
import { glyphTextToPathSegs, unmappedGlyphChars } from "./vector-glyph-paths";
import { validateExportColorMode, VectorExportError, type ColorMode } from "./vector-export-color";
import {
  DEFAULT_PRESENTATION,
  fmt,
  measureTextWidth,
  prepare,
  rootViewBoxMatrix,
  stripBackgroundRect,
  walk,
  type Backend,
  type Matrix,
  type Paint,
  type PathSeg,
} from "./vector-export-svg";

type PdfFontKey = "F1" | "F2" | "F3" | "F4" | "F5" | "F6" | "F7";

const PDF_FONTS: Record<PdfFontKey, string> = {
  F1: "Helvetica",
  F2: "Helvetica-Bold",
  F3: "Times-Roman",
  F4: "Times-Bold",
  F5: "Courier",
  F6: "Courier-Bold",
  F7: "Symbol",
};

/** Classify a CSS font-family stack into one of the base-14 families the vector backends can draw. */
export function fontFamilyKind(family: string): "mono" | "serif" | "sans" {
  const f = family.toLowerCase();
  if (f.includes("courier") || f.includes("mono")) return "mono";
  if (f.includes("sans-serif") || f.includes("sans serif")) return "sans";
  if (f.includes("times") || /(?:^|[\s,'"])serif\b/.test(f)) return "serif";
  return "sans";
}

function pdfFontKey(family: string, bold: boolean): PdfFontKey {
  switch (fontFamilyKind(family)) {
    case "mono":
      return bold ? "F6" : "F5";
    case "serif":
      return bold ? "F4" : "F3";
    default:
      return bold ? "F2" : "F1";
  }
}

/** WinAnsi (CP1252) punctuation: the byte each of these code points takes. */
const WINANSI_PUNCT: Record<number, number> = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85,
  0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a,
  0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92,
  0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
  0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c,
  0x017e: 0x9e, 0x0178: 0x9f,
};

function winAnsiByte(code: number): number | null {
  if (code >= 0x20 && code <= 0x7e) return code;
  if (code >= 0xa0 && code <= 0xff) return code;
  return WINANSI_PUNCT[code] ?? null;
}

const GREEK_ALPHABET_UPPER = "ABGDEZHQIKLMNXOPRSTUFCYW";
const GREEK_ALPHABET_LOWER = "abgdezhqiklmnxoprstufcyw";
const GREEK_EXTRA: Record<number, number> = { 0x03c2: 0x76, 0x03d1: 0x4a, 0x03d5: 0x6a };

function symbolByte(code: number): number | null {
  if (code >= 0x391 && code <= 0x3a9 && code !== 0x3a2) {
    const idx = code - 0x391 - (code > 0x3a2 ? 1 : 0);
    return GREEK_ALPHABET_UPPER.charCodeAt(idx);
  }
  if (code >= 0x3b1 && code <= 0x3c9 && code !== 0x3c2) {
    const idx = code - 0x3b1 - (code > 0x3c2 ? 1 : 0);
    return GREEK_ALPHABET_LOWER.charCodeAt(idx);
  }
  return GREEK_EXTRA[code] ?? null;
}

export type PdfTextRun = { symbol: boolean; text: string; bytes: number[] };

export function pdfTextRuns(text: string, format: "PDF" | "EPS" = "PDF"): PdfTextRun[] {
  const runs: PdfTextRun[] = [];
  for (const ch of text) {
    const code = ch.codePointAt(0)!;
    let byte: number | null;
    let symbol: boolean;
    const s = symbolByte(code);
    if (s !== null) {
      byte = s;
      symbol = true;
    } else if (code === 0x2212) {
      byte = 0x2d;
      symbol = false;
    } else {
      const w = winAnsiByte(code);
      if (w === null) {
        throw new VectorExportError(
          `The label contains “${ch}” (U+${code.toString(16).toUpperCase().padStart(4, "0")}), which the vector ${format}'s fonts cannot draw — export it as a raster image instead.`,
        );
      }
      byte = w;
      symbol = false;
    }
    const last = runs[runs.length - 1];
    if (last && last.symbol === symbol) {
      last.text += ch;
      last.bytes.push(byte);
    } else {
      runs.push({ symbol, text: ch, bytes: [byte] });
    }
  }
  return runs;
}

/** A run's bytes as a PDF literal string: parens/backslash escaped, bytes ≥ 0x80 as octal escapes. */
export function pdfLiteral(bytes: number[]): string {
  let out = "(";
  for (const b of bytes) {
    if (b === 0x28) out += "\\(";
    else if (b === 0x29) out += "\\)";
    else if (b === 0x5c) out += "\\\\";
    else if (b >= 0x20 && b < 0x7f) out += String.fromCharCode(b);
    else out += `\\${b.toString(8).padStart(3, "0")}`;
  }
  return `${out})`;
}

/** The Symbol font's /ToUnicode CMap: every Symbol byte it draws back to its Greek code point. */
function symbolToUnicodeCmap(): string {
  const entries: [number, number][] = [];
  for (let code = 0x391; code <= 0x3a9; code++) {
    if (code === 0x3a2) continue;
    entries.push([symbolByte(code)!, code]);
  }
  for (let code = 0x3b1; code <= 0x3c9; code++) {
    if (code === 0x3c2) continue;
    entries.push([symbolByte(code)!, code]);
  }
  for (const [code, byte] of Object.entries(GREEK_EXTRA)) entries.push([byte, Number(code)]);
  entries.sort((a, b) => a[0] - b[0]);
  const lines = entries.map(
    ([byte, code]) =>
      `<${byte.toString(16).padStart(2, "0").toUpperCase()}> <${code.toString(16).padStart(4, "0").toUpperCase()}>`,
  );
  return [
    "/CIDInit /ProcSet findresource begin",
    "12 dict begin",
    "begincmap",
    "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def",
    "/CMapName /Adobe-Identity-UCS def",
    "/CMapType 2 def",
    "1 begincodespacerange",
    "<00> <FF>",
    "endcodespacerange",
    `${lines.length} beginbfchar`,
    ...lines,
    "endbfchar",
    "endcmap",
    "CMapName currentdict /CMap defineresource pop",
    "end",
    "end",
    "",
  ].join("\n");
}

class PdfBackend implements Backend {
  ops: string[] = [];
  unmappedGlyphs = new Set<string>();
  fonts = new Set<PdfFontKey>();
  usesSymbol = false;
  gsStates: { fill: number; stroke: number }[] = [];
  private textAsPaths: boolean;
  constructor(textAsPaths = false) {
    this.textAsPaths = textAsPaths;
  }
  private gsIndex(fill: number, stroke: number): number {
    const found = this.gsStates.findIndex((g) => g.fill === fill && g.stroke === stroke);
    if (found >= 0) return found;
    this.gsStates.push({ fill, stroke });
    return this.gsStates.length - 1;
  }
  save(): void {
    this.ops.push("q");
  }
  restore(): void {
    this.ops.push("Q");
  }
  concat(m: Matrix): void {
    this.ops.push(`${fmt(m[0])} ${fmt(m[1])} ${fmt(m[2])} ${fmt(m[3])} ${fmt(m[4])} ${fmt(m[5])} cm`);
  }
  clipPath(segs: PathSeg[]): void {
    this.emitPath(segs);
    this.ops.push("W n");
  }
  private emitPath(segs: PathSeg[]): void {
    for (const s of segs) {
      if (s.kind === "M") this.ops.push(`${fmt(s.x)} ${fmt(s.y)} m`);
      else if (s.kind === "L") this.ops.push(`${fmt(s.x)} ${fmt(s.y)} l`);
      else if (s.kind === "C")
        this.ops.push(`${fmt(s.x1)} ${fmt(s.y1)} ${fmt(s.x2)} ${fmt(s.y2)} ${fmt(s.x)} ${fmt(s.y)} c`);
      else this.ops.push("h");
    }
  }
  private colorOp(p: Paint, stroke: boolean): string {
    if (p.kind === "rgb") return `${fmt(p.r)} ${fmt(p.g)} ${fmt(p.b)} ${stroke ? "RG" : "rg"}`;
    if (p.kind === "gray") return `${fmt(p.v)} ${stroke ? "G" : "g"}`;
    if (p.kind === "cmyk") return `${fmt(p.c)} ${fmt(p.m)} ${fmt(p.y)} ${fmt(p.k)} ${stroke ? "K" : "k"}`;
    return "";
  }
  private opacityOp(fillOpacity: number, strokeOpacity: number): void {
    if (fillOpacity < 1 || strokeOpacity < 1) {
      const idx = this.gsIndex(fillOpacity, strokeOpacity);
      this.ops.push(`/GS${idx} gs`);
    }
  }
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
  ): void {
    this.ops.push("q");
    this.opacityOp(fillOpacity, strokeOpacity);
    this.emitPath(segs);
    const paintOps: string[] = [];
    if (fill.kind !== "none") paintOps.push(this.colorOp(fill, false));
    if (stroke.kind !== "none") {
      paintOps.push(this.colorOp(stroke, true));
      paintOps.push(`${fmt(strokeWidth)} w`);
      paintOps.push(`${cap === "round" ? 1 : cap === "square" ? 2 : 0} J`);
      paintOps.push(`${join === "round" ? 1 : join === "bevel" ? 2 : 0} j`);
      if (dash && dash.length) paintOps.push(`[${dash.map(fmt).join(" ")}] 0 d`);
    }
    this.ops.push(...paintOps);
    if (fill.kind !== "none" && stroke.kind !== "none") this.ops.push(fillRule === "evenodd" ? "B*" : "B");
    else if (fill.kind !== "none") this.ops.push(fillRule === "evenodd" ? "f*" : "f");
    else this.ops.push("S");
    this.ops.push("Q");
  }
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
  ): void {
    if (this.textAsPaths) {
      for (const ch of unmappedGlyphChars(text)) this.unmappedGlyphs.add(ch);
      const segs = glyphTextToPathSegs(text, x, y, size, anchor);
      if (segs.length === 0) return;
      this.drawPath(
        segs,
        { kind: "none" },
        opacity,
        "nonzero",
        fill,
        size * (bold ? 0.115 : 0.08),
        opacity,
        undefined,
        "round",
        "round",
      );
      return;
    }
    const runs = pdfTextRuns(text);
    const widths = runs.map((r) =>
      measureTextWidth(r.text, size, r.symbol ? "Symbol" : family, r.symbol ? false : bold),
    );
    const total = widths.reduce((a, b) => a + b, 0);
    const tx = anchor === "middle" ? x - total / 2 : anchor === "end" ? x - total : x;
    this.ops.push("q");
    this.opacityOp(opacity, opacity);
    this.ops.push(this.colorOp(fill, false));
    let rx = tx;
    runs.forEach((run, i) => {
      const key = run.symbol ? "F7" : pdfFontKey(family, bold);
      this.fonts.add(key);
      if (run.symbol) this.usesSymbol = true;
      this.ops.push(`BT /${key} ${fmt(size)} Tf 1 0 0 -1 ${fmt(rx)} ${fmt(y)} Tm ${pdfLiteral(run.bytes)} Tj ET`);
      rx += widths[i]!;
    });
    this.ops.push("Q");
  }
  content(): string {
    return this.ops.join("\n");
  }
  resources(toUnicodeObj: number): string {
    const fonts = [...this.fonts]
      .map((k) => {
        if (k === "F7") {
          return `/F7 << /Type /Font /Subtype /Type1 /BaseFont /Symbol${toUnicodeObj ? ` /ToUnicode ${toUnicodeObj} 0 R` : ""} >>`;
        }
        return `/${k} << /Type /Font /Subtype /Type1 /BaseFont /${PDF_FONTS[k]} /Encoding /WinAnsiEncoding >>`;
      })
      .join(" ");
    const gs = this.gsStates
      .map((g, i) => `/GS${i} << /Type /ExtGState /ca ${fmt(g.fill)} /CA ${fmt(g.stroke)} >>`)
      .join(" ");
    const fontPart = fonts ? `/Font << ${fonts} >> ` : "";
    const gsPart = gs ? `/ExtGState << ${gs} >> ` : "";
    return `<< ${fontPart}${gsPart}/ProcSet [/PDF /Text] >>`;
  }
}

export interface PdfPageObject {
  head: (resolve: (local: number) => number) => string;
  stream?: Uint8Array | ((resolve: (local: number) => number) => Uint8Array);
}

/** One page of a PDF file: its physical size in points, and its objects. */
export interface PdfPageFragment {
  widthPt: number;
  heightPt: number;
  objects: PdfPageObject[];
}

/** One SVG as a PDF page: the vector drawing, sized from the SVG itself. */
export function renderVectorPdfPage(
  svg: string,
  opts?: {
    colorMode?: ColorMode;
    transparentBackground?: boolean;
    textAsPaths?: boolean;
    /** Text-as-paths characters with no glyph (rendered as boxes). */
    onUnmappedGlyphs?: (chars: string[]) => void;
  },
): PdfPageFragment {
  const colorMode = opts?.colorMode ?? "color";
  validateExportColorMode("pdf", colorMode);
  const { root, state, width, height } = prepare(svg);
  if (opts?.transparentBackground) stripBackgroundRect(root, width, height);
  const backend = new PdfBackend(opts?.textAsPaths ?? false);
  const wPt = (width * 72) / 96;
  const hPt = (height * 72) / 96;
  backend.ops.push(`q ${fmt(72 / 96)} 0 0 ${fmt(-72 / 96)} 0 ${fmt(hPt)} cm`);
  for (const child of root.children) walk(child, DEFAULT_PRESENTATION, rootViewBoxMatrix(root, width, height), state, backend, colorMode);
  backend.ops.push("Q");
  if (backend.unmappedGlyphs.size) opts?.onUnmappedGlyphs?.([...backend.unmappedGlyphs]);
  const content = new TextEncoder().encode(backend.content());
  const compressed = deflate(content);
  const cmap = backend.usesSymbol ? new TextEncoder().encode(symbolToUnicodeCmap()) : null;
  const objects: PdfPageObject[] = [
    {
      head: (resolve) =>
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${fmt(wPt)} ${fmt(hPt)}] /Resources ${backend.resources(cmap ? resolve(2) : 0)} /Contents ${resolve(1)} 0 R >>`,
    },
    { head: () => `<< /Length ${compressed.length} /Filter /FlateDecode >>`, stream: compressed },
  ];
  if (cmap) objects.push({ head: () => `<< /Length ${cmap.length} >>`, stream: cmap });
  return { widthPt: wPt, heightPt: hPt, objects };
}

/** N pages into one PDF file (seq 600): each page keeps its own MediaBox. */
export function assemblePdf(pages: PdfPageFragment[]): Uint8Array {
  if (!pages.length) throw new Error("A PDF needs at least one page.");
  const pageStarts: number[] = [];
  let next = 3;
  for (const page of pages) {
    pageStarts.push(next);
    next += page.objects.length;
  }
  const objects: { head: string; stream?: Uint8Array }[] = [
    { head: "<< /Type /Catalog /Pages 2 0 R >>" },
    {
      head: `<< /Type /Pages /Kids [${pageStarts.map((n) => `${n} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    },
  ];
  pages.forEach((page, i) => {
    const start = pageStarts[i]!;
    const resolve = (local: number) => start + local;
    for (const obj of page.objects) {
      const stream = typeof obj.stream === "function" ? obj.stream(resolve) : obj.stream;
      objects.push({ head: obj.head(resolve), stream });
    }
  });
  const creator = SOFTWARE.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  objects.push({ head: `<< /Creator (${creator}) /Producer (${creator}) >>` });
  const infoObj = objects.length;
  const parts: Uint8Array[] = [new TextEncoder().encode("%PDF-1.4\n")];
  const offsets = [0];
  objects.forEach((obj, i) => {
    offsets.push(parts.reduce((n, p) => n + p.length, 0));
    parts.push(new TextEncoder().encode(`${i + 1} 0 obj\n${obj.head}\n`));
    if (obj.stream) {
      parts.push(new TextEncoder().encode("stream\n"), obj.stream, new TextEncoder().encode("\nendstream\n"));
    }
    parts.push(new TextEncoder().encode("endobj\n"));
  });
  const xrefAt = parts.reduce((n, p) => n + p.length, 0);
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) xref += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info ${infoObj} 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  parts.push(new TextEncoder().encode(xref));
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Several SVGs as one multipage vector PDF — one page per SVG, in order. */
export function svgsToPdf(
  svgs: string[],
  opts?: {
    colorMode?: ColorMode;
    transparentBackground?: boolean;
    textAsPaths?: boolean;
    onUnmappedGlyphs?: (chars: string[]) => void;
  },
): Uint8Array {
  return assemblePdf(svgs.map((svg) => renderVectorPdfPage(svg, opts)));
}

export function svgToPdf(
  svg: string,
  opts?: {
    colorMode?: ColorMode;
    transparentBackground?: boolean;
    textAsPaths?: boolean;
    onUnmappedGlyphs?: (chars: string[]) => void;
  },
): Uint8Array {
  return assemblePdf([renderVectorPdfPage(svg, opts)]);
}
