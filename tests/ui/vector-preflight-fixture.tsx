import { inspectExportPreflight, svgToEps, svgToPdf } from "../../src/lib/vector-export";

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320" viewBox="0 0 480 320">
  <rect x="0" y="0" width="480" height="320" fill="#ffffff"/>
  <text x="240" y="60" font-family="Helvetica" font-size="14" text-anchor="middle" fill="#1d4ed8">α ± 0.5 µM</text>
</svg>`;

const pdfReport = inspectExportPreflight(
  svgToPdf(svg, { colorMode: "cmyk", textAsPaths: true }),
  "pdf",
  { journal: "nature", requireOutlinedText: true },
);
const epsReport = inspectExportPreflight(
  svgToEps(svg, { colorMode: "cmyk", textAsPaths: true }),
  "eps",
  { journal: "nature", requireOutlinedText: true },
);

document.getElementById("result")!.textContent = JSON.stringify({ pdfReport, epsReport });
