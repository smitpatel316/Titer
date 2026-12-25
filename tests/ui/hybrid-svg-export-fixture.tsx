import { composeHybridVectorSvg } from "../../src/lib/hybrid-svg-export";

const TINY_PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

const composed = composeHybridVectorSvg({
  vectorSvg:
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">' +
    '<g class="xaxislayer-above"><text id="axis-label" x="200" y="280">log2 Fold Change</text></g>' +
    "</svg>",
  rasterPngBase64: TINY_PNG_B64,
  plotBox: { x: 40, y: 20, width: 320, height: 220 },
  pointCount: 100_000,
  clipId: "hybrid-test-clip",
});

document.getElementById("root")!.innerHTML = composed.svg;
