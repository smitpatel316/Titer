// Publication export (seq 216): true-vector EPS and PDF from Plotly SVGs plus color-mode conversions.
export {
  COLOR_MODES,
  VectorExportError,
  blackWhiteFigure,
  blackWhiteString,
  colorModesFor,
  grayOf,
  grayString,
  grayscaleFigure,
  parseColor,
  recolorFigure,
  rgbToCmyk,
  validateExportColorMode,
  type ColorMode,
  type Rgb,
} from "./vector-export-color";
export {
  parsePathData,
  parseSvg,
  textRuns,
  type PathSeg,
  type Presentation,
  type SvgNode,
  type TextRun,
} from "./vector-export-svg";
export {
  assemblePdf,
  renderVectorPdfPage,
  svgToPdf,
  svgsToPdf,
  type PdfPageFragment,
  type PdfPageObject,
} from "./vector-export-pdf";
export { svgToEps } from "./vector-export-eps";
export { glyphTextToPathSegs, measureGlyphTextWidth, normalizeGlyphText, unmappedGlyphChars } from "./vector-glyph-paths";
export { inspectExportPreflight, type PreflightFormat, type PreflightJournal, type PreflightOptions, type PreflightReport } from "./export-preflight";
