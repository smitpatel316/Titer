// PostScript / EPS vector backend and WinAnsi re-encoding prolog.
import { glyphTextToPathSegs, unmappedGlyphChars } from "./vector-glyph-paths";
import { validateExportColorMode, type ColorMode } from "./vector-export-color";
import {
  DEFAULT_PRESENTATION,
  fmt,
  prepare,
  rootViewBoxMatrix,
  stripBackgroundRect,
  walk,
  type Backend,
  type Matrix,
  type Paint,
  type PathSeg,
} from "./vector-export-svg";
import { fontFamilyKind, pdfLiteral, pdfTextRuns, type PdfTextRun } from "./vector-export-pdf";

const WINANSI_PUNCT_GLYPHS: Record<number, string> = {
  0x80: "Euro", 0x82: "quotesinglbase", 0x83: "florin", 0x84: "quotedblbase",
  0x85: "ellipsis", 0x86: "dagger", 0x87: "daggerdbl", 0x88: "circumflex",
  0x89: "perthousand", 0x8a: "Scaron", 0x8b: "guilsinglleft", 0x8c: "OE",
  0x8e: "Zcaron", 0x91: "quoteleft", 0x92: "quoteright", 0x93: "quotedblleft",
  0x94: "quotedblright", 0x95: "bullet", 0x96: "endash", 0x97: "emdash",
  0x98: "tilde", 0x99: "trademark", 0x9a: "scaron", 0x9b: "guilsinglright",
  0x9c: "oe", 0x9e: "zcaron", 0x9f: "Ydieresis",
};

function epsFontProlog(): string[] {
  return [
    "% TiterWinAnsi: the WinAnsi byte layout the text strings use -",
    "% ISOLatin1Encoding plus the WinAnsi punctuation slots (0x80-0x9F),",
    "% which Adobe StandardEncoding leaves undefined (bug 28).",
    "/TiterWinAnsi ISOLatin1Encoding 256 array copy def",
    ...Object.entries(WINANSI_PUNCT_GLYPHS)
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(([byte, name]) => `TiterWinAnsi ${byte} /${name} put`),
    "/TiterReEncode { exch findfont dup length dict begin { 1 index /FID ne { def } { pop pop } ifelse } forall /Encoding TiterWinAnsi def currentdict end definefont } bind def",
    "/Helvetica-WA /Helvetica TiterReEncode",
    "/Helvetica-Bold-WA /Helvetica-Bold TiterReEncode",
    "/Times-Roman-WA /Times-Roman TiterReEncode",
    "/Times-Bold-WA /Times-Bold TiterReEncode",
    "/Courier-WA /Courier TiterReEncode",
    "/Courier-Bold-WA /Courier-Bold TiterReEncode",
  ];
}

function blendTowardWhite(p: Paint, opacity: number): Paint {
  if (opacity >= 1) return p;
  if (p.kind === "rgb") {
    const f = (v: number) => v * opacity + (1 - opacity);
    return { kind: "rgb", r: f(p.r), g: f(p.g), b: f(p.b) };
  }
  if (p.kind === "gray") return { kind: "gray", v: p.v * opacity + (1 - opacity) };
  if (p.kind === "cmyk") {
    const f = (v: number) => v * opacity;
    return { kind: "cmyk", c: f(p.c), m: f(p.m), y: f(p.y), k: f(p.k) };
  }
  return p;
}

class EpsBackend implements Backend {
  ops: string[] = [];
  unmappedGlyphs = new Set<string>();
  private textAsPaths: boolean;
  constructor(textAsPaths = false) {
    this.textAsPaths = textAsPaths;
  }
  save(): void {
    this.ops.push("gsave");
  }
  restore(): void {
    this.ops.push("grestore");
  }
  concat(m: Matrix): void {
    this.ops.push(`[${fmt(m[0])} ${fmt(m[1])} ${fmt(m[2])} ${fmt(m[3])} ${fmt(m[4])} ${fmt(m[5])}] concat`);
  }
  clipPath(segs: PathSeg[]): void {
    this.emitPath(segs);
    this.ops.push("clip");
    this.ops.push("newpath");
  }
  private emitPath(segs: PathSeg[]): void {
    this.ops.push("newpath");
    for (const s of segs) {
      if (s.kind === "M") this.ops.push(`${fmt(s.x)} ${fmt(s.y)} moveto`);
      else if (s.kind === "L") this.ops.push(`${fmt(s.x)} ${fmt(s.y)} lineto`);
      else if (s.kind === "C")
        this.ops.push(`${fmt(s.x1)} ${fmt(s.y1)} ${fmt(s.x2)} ${fmt(s.y2)} ${fmt(s.x)} ${fmt(s.y)} curveto`);
      else this.ops.push("closepath");
    }
  }
  private colorOp(p: Paint): string {
    if (p.kind === "rgb") return `${fmt(p.r)} ${fmt(p.g)} ${fmt(p.b)} setrgbcolor`;
    if (p.kind === "gray") return `${fmt(p.v)} setgray`;
    if (p.kind === "cmyk") return `${fmt(p.c)} ${fmt(p.m)} ${fmt(p.y)} ${fmt(p.k)} setcmykcolor`;
    return "";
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
    const f = fill.kind === "none" ? fill : blendTowardWhite(fill, fillOpacity);
    const s = stroke.kind === "none" ? stroke : blendTowardWhite(stroke, strokeOpacity);
    if (f.kind === "none" && s.kind === "none") return;
    this.ops.push("gsave");
    this.emitPath(segs);
    if (f.kind !== "none") {
      this.ops.push(this.colorOp(f));
      this.ops.push(fillRule === "evenodd" ? "eofill" : "fill");
    }
    if (s.kind !== "none") {
      this.emitPath(segs);
      this.ops.push(this.colorOp(s));
      this.ops.push(`${fmt(strokeWidth)} setlinewidth`);
      this.ops.push(`${cap === "round" ? 1 : cap === "square" ? 2 : 0} setlinecap`);
      this.ops.push(`${join === "round" ? 1 : join === "bevel" ? 2 : 0} setlinejoin`);
      if (dash && dash.length) this.ops.push(`[${dash.map(fmt).join(" ")}] 0 setdash`);
      this.ops.push("stroke");
    }
    this.ops.push("grestore");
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
    const f = fill.kind === "none" ? fill : blendTowardWhite(fill, opacity);
    if (f.kind === "none") return;
    const runs = pdfTextRuns(text, "EPS");
    const font = psFontName(family, bold);
    const fontOf = (run: PdfTextRun): string => (run.symbol ? "Symbol" : `${font}-WA`);
    this.ops.push("gsave");
    this.ops.push(this.colorOp(f));
    this.ops.push(`${fmt(x)} ${fmt(y)} translate 1 -1 scale`);
    this.ops.push("0 0 moveto");
    if (runs.length === 1) {
      const run = runs[0]!;
      this.ops.push(`/${fontOf(run)} findfont ${fmt(size)} scalefont setfont`);
      if (anchor === "middle") this.ops.push(`${pdfLiteral(run.bytes)} dup stringwidth pop 2 div neg 0 rmoveto show`);
      else if (anchor === "end") this.ops.push(`${pdfLiteral(run.bytes)} dup stringwidth pop neg 0 rmoveto show`);
      else this.ops.push(`${pdfLiteral(run.bytes)} show`);
    } else {
      if (anchor !== "start") {
        for (const run of runs) {
          this.ops.push(`/${fontOf(run)} findfont ${fmt(size)} scalefont setfont ${pdfLiteral(run.bytes)} stringwidth pop`);
        }
        for (let i = 1; i < runs.length; i++) this.ops.push("add");
        this.ops.push(anchor === "middle" ? "2 div neg 0 rmoveto" : "neg 0 rmoveto");
      }
      for (const run of runs) {
        this.ops.push(`/${fontOf(run)} findfont ${fmt(size)} scalefont setfont ${pdfLiteral(run.bytes)} show`);
      }
    }
    this.ops.push("grestore");
  }
}

function psFontName(family: string, bold: boolean): string {
  switch (fontFamilyKind(family)) {
    case "mono":
      return bold ? "Courier-Bold" : "Courier";
    case "serif":
      return bold ? "Times-Bold" : "Times-Roman";
    default:
      return bold ? "Helvetica-Bold" : "Helvetica";
  }
}

export function svgToEps(
  svg: string,
  opts?: {
    colorMode?: ColorMode;
    transparentBackground?: boolean;
    textAsPaths?: boolean;
    /** Text-as-paths characters with no glyph (rendered as boxes). */
    onUnmappedGlyphs?: (chars: string[]) => void;
  },
): Uint8Array {
  const colorMode = opts?.colorMode ?? "color";
  const textAsPaths = opts?.textAsPaths ?? false;
  validateExportColorMode("eps", colorMode);
  const { root, state, width, height } = prepare(svg);
  if (opts?.transparentBackground) stripBackgroundRect(root, width, height);
  const backend = new EpsBackend(textAsPaths);
  const wPt = (width * 72) / 96;
  const hPt = (height * 72) / 96;
  backend.ops.push(`0 ${fmt(hPt)} translate 0.75 -0.75 scale`);
  for (const child of root.children) walk(child, DEFAULT_PRESENTATION, rootViewBoxMatrix(root, width, height), state, backend, colorMode);
  if (backend.unmappedGlyphs.size) opts?.onUnmappedGlyphs?.([...backend.unmappedGlyphs]);
  const body = [
    "%!PS-Adobe-3.0 EPSF-3.0",
    "%%Creator: Titer",
    "%%Title: Titer graph export",
    `%%BoundingBox: 0 0 ${fmt(wPt)} ${fmt(hPt)}`,
    "%%EndComments",
    ...(textAsPaths ? [] : epsFontProlog()),
    ...backend.ops,
    "%%EOF",
    "",
  ].join("\n");
  return new TextEncoder().encode(body);
}
