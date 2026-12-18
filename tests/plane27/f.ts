/// <reference types="node" />
// Sweep 140 Lane F pins (plane27/sweep140) on 03b88318 (2.7.5), re-fetched
// at lane start. Swept set derived first from the sweep136 PRs (#355 ui,
// #356 updater-rust, #357 plugins, #358 flow, graphs-stats commit d9aaf18e
// + Lane A commit 6860106a) and sweep139 (#353, merged): figure.ts,
// office-export.ts, prism.ts, pzfx-write.ts, prism-write.ts,
// drawing-object-export.ts, mcp-export.ts, mcp-graphs.ts,
// variable-types.ts, workflows/run.ts, release-verify.ts, updater.rs,
// dirty-confirm.ts, converter-dialog.tsx, marketplace/store.ts,
// plugin-host-view.tsx, verify-manifest-signature.mjs, mac-gate.sh,
// run-linux-side-by-side.sh, signing-ceremony.md, flow.rs,
// flow_transform.rs, fcs-export.ts, transforms.ts, wsp-reader.ts,
// run-headless-e2e.mjs, project-parse.ts, series.ts, workflows/editor.ts,
// native.ts — plus sweep138 (#347: prism.ts again, office-export.ts,
// table-data.ts). None of those ranges are re-read here.
//
// WINDOW hunted this lane (moving window, next after the above):
//   src/lib/vector-export.ts, vector-export-color.ts, vector-export-svg.ts,
//   vector-export-pdf.ts, vector-export-eps.ts, raster-export.ts, tiff.ts
// (the vector/raster publication encoders; drawing-object-export.ts is
// excluded — sweep136 Lane A touched it). Classes hunted: silent wrong
// numbers, silent loss, invalid-operator emission, corrupt-file emission
// on malformed input.
//
// FIXED here (§A FAIL on base 03b88318, PASS on head):
//  A1 — parseColor accepted out-of-range rgb()/rgba() channels unclamped
//    (rgb(300,-5,0) -> {300,-5,0}; alpha 2 kept) and empty components as 0
//    (rgb(,,) -> black; rgba(1,2,3,) -> transparent), while rejecting the
//    valid CSS percentage alpha (rgba(255,0,0,50%) -> null). Downstream that
//    emitted invalid operands: grayString(rgb(1000,1000,1000)) = "#3e83e83e8",
//    rgbToCmyk negative k, PDF/EPS paint values > 1. CSS clamps channels to
//    0–255 and alpha to 0–1; empty components are malformed -> null.
//  A2 — decodePng misread PNG tRNS and palette bounds: for colour type 0
//    (grey) it indexed the tRNS chunk by the grey value (tRNS holds one
//    16-bit transparent sample, not a per-value table) — the transparent
//    grey stayed opaque and black pixels went transparent; for type 2
//    (RGB) it ignored tRNS entirely; and a palette index past the PLTE
//    entries silently decoded as black instead of erroring, against the
//    decoder's own "never silently misread" contract. tRNS now parses per
//    colour type (malformed lengths error) and out-of-range palette
//    indices throw.
//  A3 — the raster/TIFF/BMP/PDF encoders emitted corrupt files for
//    incoherent inputs instead of refusing: rgbToGrayBytes /
//    rgbToCmykBytes / quantizeRgbToPalette silently truncated input whose
//    length was not a multiple of 3; tiffEncode / bmpEncode / encodeTiff /
//    encodeBmp / renderRasterPdfPage accepted zero/NaN/negative DPI
//    (a TIFF resolution rational of 0, a PDF MediaBox of NaN/Infinity),
//    fractional dimensions, and rgba buffers short for the stated size
//    (read as zeros). The encoders now refuse non-positive-integer
//    dimensions, dpi that is not a positive finite number, and pixel
//    buffers that do not match the stated size.
//  A4 — a rect with a negative rounded-corner radius (rx="-5" ry="10")
//    produced a path starting 5 units left of the rect (x+r with r<0):
//    silently wrong geometry. Radii are clamped at 0 in roundedRectSegs.
//  A5 — presentation opacities and stroke width were unclamped on their
//    way into PDF/EPS operators: opacity="-1" emitted the invalid EPS
//    `1 2 2 setrgbcolor` (blend extrapolation past white), fill-opacity="2"
//    emitted a PDF ExtGState `/ca 2`, stroke-width="-3" emitted
//    `-3 setlinewidth`. Opacities clamp to 0–1 (CSS), and a negative
//    stroke-width is an invalid declaration, so the inherited width stands.
//
// Clean controls (§B, pass on base and head by design): ordinary colours
// parse exactly as before; a palette tRNS alpha still applies; valid
// 1–2px images encode in every format; a square-corner rect and a
// half-opacity blend emit the same operators as base.
// Standalone: `node --import tsx tests/plane27/f.ts`.
import { deflate, inflate } from "pako";
import { grayString, parseColor } from "../../src/lib/vector-export-color";
import {
  bmpEncode,
  decodePng,
  quantizeRgbToPalette,
  renderRasterPdfPage,
  rgbToCmykBytes,
  rgbToGrayBytes,
  rgbToMonoBytes,
  tiffEncode,
} from "../../src/lib/raster-export";
import { encodeBmp, encodeTiff } from "../../src/lib/tiff";
import { svgToEps, svgToPdf } from "../../src/lib/vector-export";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = ""): void {
  if (cond) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
}
function throwsWith(fn: () => unknown, needle: string): boolean {
  try {
    fn();
  } catch (err) {
    return err instanceof Error && err.message.includes(needle);
  }
  return false;
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// ── A1: parseColor range handling ────────────────────────────────────────
check("A1a rgb(300,-5,0) clamps to 255/0", eq(parseColor("rgb(300, -5, 0)"), { r: 255, g: 0, b: 0, a: 1 }), JSON.stringify(parseColor("rgb(300, -5, 0)")));
check("A1b alpha 2 clamps to 1", parseColor("rgba(255, 0, 0, 2)")?.a === 1);
check("A1c alpha -1 clamps to 0", parseColor("rgba(255, 0, 0, -1)")?.a === 0);
check("A1d percentage alpha 50% is 0.5", parseColor("rgba(255, 0, 0, 50%)")?.a === 0.5, JSON.stringify(parseColor("rgba(255, 0, 0, 50%)")));
check("A1e percentage channel 120% clamps to 255", parseColor("rgb(120%, 0%, 0%)")?.r === 255);
check("A1f empty components are malformed, not black", parseColor("rgb(,,)") === null);
check("A1g empty alpha is malformed, not transparent", parseColor("rgba(1, 2, 3,)") === null);
check("A1i bare-% channel is malformed, not 0", parseColor("rgb(%, 0, 0)") === null, JSON.stringify(parseColor("rgb(%, 0, 0)")));
check("A1j bare-% alpha is malformed, not transparent", parseColor("rgba(255, 0, 0, %)") === null, JSON.stringify(parseColor("rgba(255, 0, 0, %)")));
check("A1k valid 0%/50% percentages unchanged", eq(parseColor("rgb(0%, 50%, 0%)"), { r: 0, g: 128, b: 0, a: 1 }) && parseColor("rgba(255, 0, 0, 0%)")?.a === 0);
check("A1h grayString of clamped white is #ffffff", grayString(parseColor("rgb(1000, 1000, 1000)")!) === "#ffffff", grayString(parseColor("rgb(1000, 1000, 1000)")!));

// ── A2: decodePng tRNS + palette bounds ──────────────────────────────────
function pngChunk(type: string, data: Uint8Array): Uint8Array {
  const len = new Uint8Array(4);
  new DataView(len.buffer).setUint32(0, data.length);
  const body = new TextEncoder().encode(type);
  let crc = 0xffffffff;
  for (const b of new Uint8Array([...body, ...data])) {
    crc ^= b;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  const crcB = new Uint8Array(4);
  new DataView(crcB.buffer).setUint32(0, (crc ^ 0xffffffff) >>> 0);
  return new Uint8Array([...len, ...body, ...data, ...crcB]);
}
function png(width: number, height: number, colorType: number, rows: Uint8Array[], extra: Uint8Array[] = []): Uint8Array {
  const ihdr = new Uint8Array(13);
  const v = new DataView(ihdr.buffer);
  v.setUint32(0, width);
  v.setUint32(4, height);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  const raw = new Uint8Array(rows.flatMap((r) => [0, ...r]));
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...pngChunk("IHDR", ihdr),
    ...extra.flatMap((c) => [...c]),
    ...pngChunk("IDAT", deflate(raw)),
    ...pngChunk("IEND", new Uint8Array(0)),
  ]);
}
check(
  "A2a palette index past PLTE throws instead of decoding black",
  throwsWith(() => decodePng(png(1, 1, 3, [new Uint8Array([5])], [pngChunk("PLTE", new Uint8Array([255, 0, 0]))])), "palette index"),
);
{
  const grey = decodePng(png(2, 1, 0, [new Uint8Array([128, 0])], [pngChunk("tRNS", new Uint8Array([0, 128]))]));
  check("A2b grey tRNS sample is transparent, others opaque", grey.rgba[3] === 0 && grey.rgba[7] === 255, JSON.stringify([...grey.rgba]));
  const rgb = decodePng(png(2, 1, 2, [new Uint8Array([10, 20, 30, 1, 2, 3])], [pngChunk("tRNS", new Uint8Array([0, 10, 0, 20, 0, 30]))]));
  check("A2c RGB tRNS colour is transparent, others opaque", rgb.rgba[3] === 0 && rgb.rgba[7] === 255, JSON.stringify([...rgb.rgba]));
  check(
    "A2d short grey tRNS errors instead of misreading",
    throwsWith(() => decodePng(png(1, 1, 0, [new Uint8Array([9])], [pngChunk("tRNS", new Uint8Array([7]))])), "tRNS"),
  );
}

// ── A3: encoder input guards ─────────────────────────────────────────────
const onePx = { width: 1, height: 1, rgba: new Uint8Array([255, 0, 0, 255]) };
check("A3a rgbToGrayBytes refuses length not a multiple of 3", throwsWith(() => rgbToGrayBytes(new Uint8Array([255, 0])), "multiple of 3"));
check("A3b rgbToCmykBytes refuses length not a multiple of 3", throwsWith(() => rgbToCmykBytes(new Uint8Array([1, 2])), "multiple of 3"));
check("A3c quantizeRgbToPalette refuses length not a multiple of 3", throwsWith(() => quantizeRgbToPalette(new Uint8Array([1, 2])), "multiple of 3"));
check("A3d rgbToMonoBytes refuses fractional width", throwsWith(() => rgbToMonoBytes(new Uint8Array([255, 255, 255]), 1.5, 1), "dimensions"));
check("A3e tiffEncode refuses zero DPI", throwsWith(() => tiffEncode(onePx, 0), "DPI"));
check("A3f tiffEncode refuses NaN DPI", throwsWith(() => tiffEncode(onePx, NaN), "DPI"));
check("A3g tiffEncode refuses fractional width", throwsWith(() => tiffEncode({ width: 1.5, height: 1, rgba: new Uint8Array(16) }, 300), "dimensions"));
check("A3h tiffEncode refuses short rgba", throwsWith(() => tiffEncode({ width: 2, height: 2, rgba: new Uint8Array([255, 0, 0]) }, 300), "bytes"));
check("A3i bmpEncode refuses negative DPI", throwsWith(() => bmpEncode(onePx, -300), "DPI"));
check("A3j renderRasterPdfPage refuses NaN DPI", throwsWith(() => renderRasterPdfPage(onePx, NaN), "DPI"));
check("A3k renderRasterPdfPage refuses zero DPI", throwsWith(() => renderRasterPdfPage(onePx, 0), "DPI"));
check("A3l encodeTiff refuses fractional width", throwsWith(() => encodeTiff(new Uint8Array(16), 1.5, 1, { dpi: 300 }), "dimensions"));
check("A3m encodeTiff refuses zero DPI", throwsWith(() => encodeTiff(onePx.rgba, 1, 1, { dpi: 0 }), "DPI"));
check("A3n encodeBmp refuses negative DPI", throwsWith(() => encodeBmp(onePx.rgba, 1, 1, { dpi: -300 }), "DPI"));
check("A3o encodeBmp refuses short rgba", throwsWith(() => encodeBmp(new Uint8Array([1, 2, 3]), 2, 2, { dpi: 300 }), "bytes"));

// ── A4/A5: vector geometry + operator ranges ─────────────────────────────
function pdfContentOf(svg: string): string {
  const pdf = svgToPdf(svg);
  const needle = new TextEncoder().encode("stream\n");
  let at = -1;
  outer: for (let i = 0; i + needle.length <= pdf.length; i++) {
    for (let j = 0; j < needle.length; j++) if (pdf[i + j] !== needle[j]) continue outer;
    at = i;
    break;
  }
  const start = at + needle.length;
  const tail = new TextEncoder().encode("\nendstream");
  let end = -1;
  outer2: for (let i = start; i + tail.length <= pdf.length; i++) {
    for (let j = 0; j < tail.length; j++) if (pdf[i + j] !== tail[j]) continue outer2;
    end = i;
    break;
  }
  return new TextDecoder().decode(inflate(pdf.subarray(start, end)));
}
{
  const neg = pdfContentOf(`<svg width="100" height="100"><rect x="10" y="10" width="50" height="40" rx="-5" ry="10" fill="#ff0000"/></svg>`);
  check("A4 negative rx clamps radius to 0 (path starts at rect x)", neg.includes("10 10 m") && !neg.includes("5 10 m"), neg.split("\n").slice(0, 5).join(" | "));
  const op2 = new TextDecoder().decode(svgToPdf(`<svg width="10" height="10"><rect x="0" y="0" width="10" height="10" fill="#ff0000" fill-opacity="2" stroke="#000000" stroke-opacity="0.5" stroke-width="1"/></svg>`));
  check("A5a fill-opacity 2 never reaches a PDF ExtGState", !op2.includes("/ca 2"));
  const epsNeg = new TextDecoder().decode(svgToEps(`<svg width="10" height="10"><rect x="0" y="0" width="10" height="10" fill="#ff0000" opacity="-1"/></svg>`));
  check("A5b opacity -1 blends to white, never past it", epsNeg.includes("1 1 1 setrgbcolor") && !epsNeg.includes("1 2 2 setrgbcolor"));
  const epsSw = new TextDecoder().decode(svgToEps(`<svg width="10" height="10"><path d="M0 0L10 10" stroke="#000000" stroke-width="-3" fill="none"/></svg>`));
  check("A5c negative stroke-width falls back to inherited width", epsSw.includes("1 setlinewidth") && !epsSw.includes("-3 setlinewidth"));
}

// ── B: clean controls (pass on base and head) ────────────────────────────
check("B1 ordinary colours unchanged", eq(parseColor("#f00"), { r: 255, g: 0, b: 0, a: 1 }) && eq(parseColor("rgba(255, 0, 0, 0.5)"), { r: 255, g: 0, b: 0, a: 0.5 }) && parseColor("none") === null);
{
  const pal = decodePng(png(1, 1, 3, [new Uint8Array([0])], [pngChunk("PLTE", new Uint8Array([9, 9, 9])), pngChunk("tRNS", new Uint8Array([7]))]));
  check("B2 palette tRNS alpha still applies", pal.rgba[3] === 7);
  const grey = decodePng(png(1, 1, 0, [new Uint8Array([200])]));
  check("B3 grey without tRNS is opaque", grey.rgba[3] === 255 && grey.rgba[0] === 200);
}
check("B4 rgbToGrayBytes of pure red is 76", rgbToGrayBytes(new Uint8Array([255, 0, 0]))[0] === 76);
check("B5 valid 1px TIFF/BMP encode and stamp II/BM", tiffEncode(onePx, 300)[0] === 0x49 && bmpEncode(onePx, 300)[0] === 0x42 && encodeTiff(onePx.rgba, 1, 1, { dpi: 300 })[0] === 0x49);
{
  const square = pdfContentOf(`<svg width="100" height="100"><rect x="10" y="10" width="50" height="40" rx="0" ry="10" fill="#ff0000"/></svg>`);
  check("B6 square-corner rect path unchanged", square.includes("10 10 m"));
  const half = new TextDecoder().decode(svgToEps(`<svg width="10" height="10"><rect x="0" y="0" width="10" height="10" fill="#ff0000" opacity="0.5"/></svg>`));
  check("B7 half-opacity EPS blend unchanged", half.includes("1 0.5 0.5 setrgbcolor"));
}

console.log(`\nplane27/f (sweep140): ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);

