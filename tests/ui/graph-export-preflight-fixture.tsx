import { exportAndPreflightSvg } from "../../src/views/graphs/graph-export";

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320" viewBox="0 0 480 320">
  <rect x="0" y="0" width="480" height="320" fill="#ffffff"/>
  <text x="240" y="40" font-family="Helvetica" font-size="14" text-anchor="middle" fill="#1d4ed8">Mean ± SD</text>
</svg>`;

const pdf = exportAndPreflightSvg(svg, "pdf", { colorMode: "cmyk", textAsPaths: true, journal: "nature", requireOutlinedText: true });
const eps = exportAndPreflightSvg(svg, "eps", { colorMode: "cmyk", textAsPaths: true, journal: "nature", requireOutlinedText: true });

document.getElementById("result")!.textContent = JSON.stringify({
  pdfOk: pdf.preflight.ok,
  pdfFonts: pdf.preflight.fontCount,
  epsOk: eps.preflight.ok,
  epsFonts: eps.preflight.fontCount,
});
