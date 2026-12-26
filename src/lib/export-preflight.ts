// Pure print preflight inspector for exported PDF, EPS, and TIFF figures (Roadmap G3-1).
//
// Parses dimensions (mm), DPI, color space, embedded/referenced fonts, and
// whether text is converted to vector paths, then checks journal submission
// constraints (max width, minimum 300 DPI for TIFF, optional outlined text).
// exportAndPreflightSvg/textAsPaths are not yet enabled in the export UI (B1).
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
  // stream may be followed by CRLF, LF, or CR (sweep 175 B7: CRLF
  // streams were missed entirely); "endstream" is not a stream start.
  const streamRe = /(?<!end)stream(\r\n|\n|\r)/g;
  let m: RegExpExecArray | null;
  while ((m = streamRe.exec(rawText)) !== null) {
    const dataStart = m.index + m[0].length;
    const endIdx = rawText.indexOf("endstream", dataStart);
    if (endIdx < 0) break;
    // Stream data ends before the EOL preceding endstream.
    let dataEnd = endIdx;
    if (rawText[dataEnd - 1] === "\n") dataEnd--;
    if (rawText[dataEnd - 1] === "\r") dataEnd--;
    // The stream dictionary is the OUTERMOST << ... >> before the
    // keyword: a nested dict (DecodeParms << … >>) used to hide the
    // outer /Subtype and /Filter, so image/font streams were scanned
    // as page ops (E15). Match brackets backward from the dict end.
    let dictStart = -1;
    const dictEnd = rawText.lastIndexOf(">>", m.index);
    if (dictEnd >= 0) {
      let depth = 0;
      for (let i = dictEnd; i >= 0; i--) {
        if (rawText.startsWith(">>", i)) {
          depth++;
          i--;
        } else if (rawText.startsWith("<<", i)) {
          depth--;
          if (depth === 0) {
            dictStart = i;
            break;
          }
          i--;
        }
      }
    }
    const header = rawText.slice(dictStart >= 0 ? dictStart : Math.max(0, m.index - 200), m.index);
    streamRe.lastIndex = endIdx + "endstream".length;
    // Only page-content streams carry drawing ops (B7): skip object/
    // xref streams, images, metadata, embedded files, and font files,
    // whose bytes could fake color/path operators.
    if (/\/Type\s*\/(ObjStm|XRef|Metadata)\b/.test(header)) continue;
    if (/\/Subtype\s*\/(Image|XML|EmbeddedFile)\b/.test(header)) continue;
    if (/\/(Length1|FontFile|FontFile2|FontFile3)\b/.test(header)) continue;
    const slice = bytes.subarray(dataStart, dataEnd);
    // /Filter may be a name or an array of names (B7), FlateDecode or /Fl.
    if (/\/Filter\s*(\/(FlateDecode|Fl)\b|\[[^\]]*\/(FlateDecode|Fl)\b)/.test(header)) {
      try {
        chunks.push(bytesToLatin1(inflate(slice)));
      } catch {
        // Ignore non-stream or malformed compressed object
      }
    } else if (/\/Filter\b/.test(header)) {
      // Some other filter (DCTDecode etc.): not readable ops; skip
      // rather than scanning compressed bytes as operators.
      continue;
    } else {
      chunks.push(bytesToLatin1(slice));
    }
  }
  return chunks.join("\n");
}

/** Page dimensions in mm across every page (E15): CropBox wins over
 *  MediaBox, /UserUnit scales, /Rotate 90/270 swaps, and the widest
 *  page decides the journal-width check — the first /MediaBox in raw
 *  text used to decide all of it. */
function pdfPageDimensionsMm(text: string): { widthMm: number | null; heightMm: number | null } {
  const boxOf = (obj: string, name: string): [number, number] | null => {
    const m = new RegExp(`/${name}\\s*\\[\\s*([\\d.-]+)\\s+([\\d.-]+)\\s+([\\d.-]+)\\s+([\\d.-]+)\\s*\\]`).exec(obj);
    if (!m) return null;
    const w = Number(m[3]) - Number(m[1]);
    const h = Number(m[4]) - Number(m[2]);
    return Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 ? [w, h] : null;
  };
  const dimsOf = (obj: string): [number, number] | null => {
    const box = boxOf(obj, "CropBox") ?? boxOf(obj, "MediaBox");
    if (!box) return null;
    const unitMatch = /\/UserUnit\s+([\d.]+)/.exec(obj);
    const unit = unitMatch ? Number(unitMatch[1]) : 1;
    const rotateMatch = /\/Rotate\s+(-?\d+)/.exec(obj);
    const rotate = rotateMatch ? ((Number(rotateMatch[1]) % 360) + 360) % 360 : 0;
    const scale = (Number.isFinite(unit) && unit > 0 ? unit : 1) * PT_TO_MM;
    const [w, h] = rotate === 90 || rotate === 270 ? [box[1], box[0]] : box;
    return [w * scale, h * scale];
  };
  const pages: [number, number][] = [];
  for (const m of text.matchAll(/\d+\s+\d+\s+obj\b([\s\S]*?)endobj/g)) {
    const obj = m[1]!;
    if (!/\/Type\s*\/Page(?![A-Za-z])/.test(obj)) continue;
    const dims = dimsOf(obj);
    if (dims) pages.push(dims);
  }
  if (pages.length === 0) {
    const dims = dimsOf(text);
    if (dims) pages.push(dims);
  }
  if (pages.length === 0) return { widthMm: null, heightMm: null };
  return {
    widthMm: Math.max(...pages.map((p) => p[0])),
    heightMm: Math.max(...pages.map((p) => p[1])),
  };
}

function inspectPdf(bytes: Uint8Array): Omit<PreflightReport, "warnings" | "ok"> {
  const text = bytesToLatin1(bytes);
  const { widthMm, heightMm } = pdfPageDimensionsMm(text);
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
  const bbW = bb ? (Number(bb[3]) - Number(bb[1])) * PT_TO_MM : NaN;
  const bbH = bb ? (Number(bb[4]) - Number(bb[2])) * PT_TO_MM : NaN;
  const widthMm = Number.isFinite(bbW) && bbW > 0 ? bbW : null;
  const heightMm = Number.isFinite(bbH) && bbH > 0 ? bbH : null;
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
  // Magic 42 (sweep 175 B8): II/MM alone is not a TIFF.
  if (u16(2) !== 42) {
    return { format: "tiff", widthMm: null, heightMm: null, dpi: null, colorSpace: "Unknown", fonts: [], fontCount: 0, textAsPaths: false };
  }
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

  // ResolutionUnit 1 = no absolute unit (B8): not inches, so no DPI.
  // Anisotropic resolutions keep their own axis (B8); the reported
  // DPI is the smaller, the one print quality is limited by.
  const toDpi = (res: number | null): number | null =>
    res == null || !Number.isFinite(res) || res <= 0 ? null : resUnit === 3 ? res * 2.54 : resUnit === 2 ? res : null;
  const xDpi = toDpi(xRes);
  const yDpi = toDpi(yRes);
  const dpi = xDpi != null && yDpi != null ? Math.min(xDpi, yDpi) : (xDpi ?? yDpi);
  const widthMm = widthPx != null && (xDpi ?? dpi) != null ? (widthPx / (xDpi ?? dpi)!) * 25.4 : null;
  const heightMm = heightPx != null && (yDpi ?? dpi) != null ? (heightPx / (yDpi ?? dpi)!) * 25.4 : null;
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
    if (base.widthMm == null || !Number.isFinite(base.widthMm)) {
      // Unknown/NaN width must not pass as ok (sweep 175 B7).
      warnings.push(
        `Figure width could not be determined, so the ${opts.journal.toUpperCase()} max width (${maxW} mm) cannot be verified.`,
      );
    } else if (base.widthMm > maxW + 0.05) {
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
  if (opts?.requireOutlinedText && (format === "pdf" || format === "eps") && !base.textAsPaths) {
    // fontCount 0 alone is not outlined text (B7): an empty/contentless
    // file has no fonts and no path ops and used to pass.
    warnings.push(
      base.fontCount > 0
        ? `Text is not outlined: ${base.fontCount} font reference(s) found (${base.fonts.join(", ")}). Enable textAsPaths to prevent font substitution.`
        : "Text is not outlined: no outlined-text path operators were found. Enable textAsPaths to prevent font substitution.",
    );
  }

  return { ...base, warnings, ok: warnings.length === 0 };
}
