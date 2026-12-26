// Pure print preflight inspector for exported PDF, EPS, and TIFF figures (Roadmap G3-1).
//
// Parses dimensions (mm), DPI, color space, embedded/referenced fonts, and
// whether text is converted to vector paths, then checks journal submission
// constraints (max width, minimum 300 DPI for TIFF, optional outlined text).
import { inflate } from "pako";

export type PreflightFormat = "pdf" | "eps" | "tiff";
export type PreflightJournal = "nature" | "science" | "cell" | "pnas" | "plos";

export interface PreflightOptions {
  journal?: PreflightJournal;
  requireOutlinedText?: boolean;
}

export interface PreflightReport {
  format: PreflightFormat;
  widthMm: number | null;
  heightMm: number | null;
  dpi: number | null;
  colorSpace: "RGB" | "CMYK" | "Grayscale" | "Monochrome" | "Indexed" | "Unknown";
  fonts: string[];
  fontCount: number;
  textAsPaths: boolean;
  warnings: string[];
  ok: boolean;
}

const JOURNAL_MAX_WIDTH_MM: Record<PreflightJournal, number> = {
  nature: 183,
  science: 184,
  cell: 174,
  pnas: 178,
  plos: 190.5,
};

const PT_TO_MM = 25.4 / 72;

function bytesToLatin1(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]!);
  return out;
}

function detectColorSpaceFromOps(opsText: string): PreflightReport["colorSpace"] {
  if (/(?:^|[\s\n])[\d.]+\s+[\d.]+\s+[\d.]+\s+[\d.]+\s+[kK](?:$|[\s\n])/.test(opsText)) return "CMYK";
  if (/(?:^|[\s\n])[\d.]+\s+[\d.]+\s+[\d.]+\s+(?:RG|rg)(?:$|[\s\n])/.test(opsText)) return "RGB";
  if (/(?:^|[\s\n])[\d.]+\s+[gG](?:$|[\s\n])/.test(opsText)) return "Grayscale";
  return "Unknown";
}

function extractPdfContentOps(bytes: Uint8Array, rawText: string): string {
  const chunks: string[] = [];
  const marker = "stream\n";
  const endMarker = "\nendstream";
  let pos = 0;
  while (pos < rawText.length) {
    const start = rawText.indexOf(marker, pos);
    if (start < 0) break;
    const headerStart = Math.max(0, start - 200);
    const header = rawText.slice(headerStart, start);
    const dataStart = start + marker.length;
    const dataEnd = rawText.indexOf(endMarker, dataStart);
    if (dataEnd < 0) break;
    const slice = bytes.subarray(dataStart, dataEnd);
    if (/\/Filter\s*\/FlateDecode/.test(header)) {
      try {
        chunks.push(bytesToLatin1(inflate(slice)));
      } catch {
        // Ignore non-stream or malformed compressed object
      }
    } else {
      chunks.push(bytesToLatin1(slice));
    }
    pos = dataEnd + endMarker.length;
  }
  return chunks.join("\n");
}

function inspectPdf(bytes: Uint8Array): Omit<PreflightReport, "warnings" | "ok"> {
  const text = bytesToLatin1(bytes);
  const mb = /\/MediaBox\s*\[\s*([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s*\]/.exec(text);
  const widthMm = mb ? (Number(mb[3]) - Number(mb[1])) * PT_TO_MM : null;
  const heightMm = mb ? (Number(mb[4]) - Number(mb[2])) * PT_TO_MM : null;
  const fontSet = new Set<string>();
  const fontRe = /\/BaseFont\s*\/([^\s/<>[\]()]+)/g;
  let m: RegExpExecArray | null;
  while ((m = fontRe.exec(text)) !== null) fontSet.add(m[1]!);
  const fonts = [...fontSet].sort();
  const ops = extractPdfContentOps(bytes, text);
  const colorSpace = detectColorSpaceFromOps(ops);
  const hasPathOps = /(?:^|[\s\n])(?:m|l|c|S|f|B)(?:$|[\s\n])/.test(ops);
  const textAsPaths = fonts.length === 0 && hasPathOps;
  return {
    format: "pdf",
    widthMm,
    heightMm,
    dpi: null,
    colorSpace,
    fonts,
    fontCount: fonts.length,
    textAsPaths,
  };
}

function inspectEps(bytes: Uint8Array): Omit<PreflightReport, "warnings" | "ok"> {
  const text = bytesToLatin1(bytes);
  const bb = /%%BoundingBox:\s*([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)/.exec(text);
  const widthMm = bb ? (Number(bb[3]) - Number(bb[1])) * PT_TO_MM : null;
  const heightMm = bb ? (Number(bb[4]) - Number(bb[2])) * PT_TO_MM : null;
  const fontSet = new Set<string>();
  const fontRe = /\/([A-Za-z0-9._-]+)\s+findfont\b/g;
  let m: RegExpExecArray | null;
  while ((m = fontRe.exec(text)) !== null) fontSet.add(m[1]!);
  const fonts = [...fontSet].sort();
  let colorSpace: PreflightReport["colorSpace"] = "Unknown";
  if (/\bsetcmykcolor\b/.test(text)) colorSpace = "CMYK";
  else if (/\bsetrgbcolor\b/.test(text)) colorSpace = "RGB";
  else if (/\bsetgray\b/.test(text)) colorSpace = "Grayscale";
  const hasPathOps = /\b(?:moveto|lineto|stroke|fill)\b/.test(text);
  return {
    format: "eps",
    widthMm,
    heightMm,
    dpi: null,
    colorSpace,
    fonts,
    fontCount: fonts.length,
    textAsPaths: fonts.length === 0 && hasPathOps,
  };
}

function inspectTiff(bytes: Uint8Array): Omit<PreflightReport, "warnings" | "ok"> {
  if (bytes.length < 8) {
    return { format: "tiff", widthMm: null, heightMm: null, dpi: null, colorSpace: "Unknown", fonts: [], fontCount: 0, textAsPaths: false };
  }
  const le = bytes[0] === 0x49 && bytes[1] === 0x49;
  const be = bytes[0] === 0x4d && bytes[1] === 0x4d;
  if (!le && !be) {
    return { format: "tiff", widthMm: null, heightMm: null, dpi: null, colorSpace: "Unknown", fonts: [], fontCount: 0, textAsPaths: false };
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (off: number) => view.getUint16(off, le);
  const u32 = (off: number) => view.getUint32(off, le);
  const ifdOff = u32(4);
  if (ifdOff + 2 > bytes.length) {
    return { format: "tiff", widthMm: null, heightMm: null, dpi: null, colorSpace: "Unknown", fonts: [], fontCount: 0, textAsPaths: false };
  }
  const count = u16(ifdOff);
  let widthPx: number | null = null;
  let heightPx: number | null = null;
  let photometric: number | null = null;
  let bitsPerSample: number | null = null;
  let xRes: number | null = null;
  let yRes: number | null = null;
  let resUnit = 2; // TIFF default: inches

  const readVal = (type: number, valOff: number): number => {
    if (type === 3) return u16(valOff);
    if (type === 4) return u32(valOff);
    return bytes[valOff]!;
  };

  for (let i = 0; i < count; i++) {
    const entry = ifdOff + 2 + i * 12;
    if (entry + 12 > bytes.length) break;
    const tag = u16(entry);
    const type = u16(entry + 2);
    const valOff = entry + 8;
    if (tag === 256) widthPx = readVal(type, valOff);
    else if (tag === 257) heightPx = readVal(type, valOff);
    else if (tag === 258) {
      const cnt = u32(entry + 4);
      const off = cnt > 2 ? u32(valOff) : valOff;
      if (off + 2 <= bytes.length) bitsPerSample = u16(off);
    } else if (tag === 262) photometric = readVal(type, valOff);
    else if (tag === 282 && type === 5) {
      const off = u32(valOff);
      if (off + 8 <= bytes.length) {
        const den = u32(off + 4);
        if (den > 0) xRes = u32(off) / den;
      }
    } else if (tag === 283 && type === 5) {
      const off = u32(valOff);
      if (off + 8 <= bytes.length) {
        const den = u32(off + 4);
        if (den > 0) yRes = u32(off) / den;
      }
    } else if (tag === 296) resUnit = readVal(type, valOff);
  }

  const dpi = xRes != null ? (resUnit === 3 ? xRes * 2.54 : xRes) : yRes != null ? (resUnit === 3 ? yRes * 2.54 : yRes) : null;
  const widthMm = widthPx != null && dpi != null && dpi > 0 ? (widthPx / dpi) * 25.4 : null;
  const heightMm = heightPx != null && dpi != null && dpi > 0 ? (heightPx / dpi) * 25.4 : null;
  let colorSpace: PreflightReport["colorSpace"] = "Unknown";
  if (photometric === 5) colorSpace = "CMYK";
  else if (photometric === 2) colorSpace = "RGB";
  else if (photometric === 3) colorSpace = "Indexed";
  else if (photometric === 0 || photometric === 1) colorSpace = bitsPerSample === 1 ? "Monochrome" : "Grayscale";

  return {
    format: "tiff",
    widthMm,
    heightMm,
    dpi: dpi != null ? Math.round(dpi * 100) / 100 : null,
    colorSpace,
    fonts: [],
    fontCount: 0,
    textAsPaths: false,
  };
}

/** Inspect an exported PDF, EPS, or TIFF byte buffer for print preflight readiness. */
export function inspectExportPreflight(
  bytes: Uint8Array,
  format: PreflightFormat,
  opts?: PreflightOptions,
): PreflightReport {
  const base =
    format === "pdf" ? inspectPdf(bytes) : format === "eps" ? inspectEps(bytes) : inspectTiff(bytes);
  const warnings: string[] = [];

  if (opts?.journal) {
    const maxW = JOURNAL_MAX_WIDTH_MM[opts.journal];
    if (base.widthMm != null && base.widthMm > maxW + 0.05) {
      warnings.push(
        `Figure width (${base.widthMm.toFixed(1)} mm) exceeds ${opts.journal.toUpperCase()} max width (${maxW} mm).`,
      );
    }
  }
  if (format === "tiff" && (base.dpi == null || base.dpi < 300)) {
    warnings.push(
      `TIFF resolution (${base.dpi ?? "missing"} DPI) is below the 300 DPI print publication minimum.`,
    );
  }
  if (opts?.requireOutlinedText && (format === "pdf" || format === "eps") && base.fontCount > 0) {
    warnings.push(
      `Text is not outlined: ${base.fontCount} font reference(s) found (${base.fonts.join(", ")}). Enable textAsPaths to prevent font substitution.`,
    );
  }

  return { ...base, warnings, ok: warnings.length === 0 };
}
