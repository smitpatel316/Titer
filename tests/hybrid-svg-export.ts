/// <reference types="node" />
// G3-4 regression tests: hybrid dense-scatter vector SVG composer.
// Run: node --import tsx tests/hybrid-svg-export.ts
import { ok, strictEqual, throws } from "node:assert/strict";
import {
  composeHybridVectorSvg,
  HYBRID_POINT_THRESHOLD,
  shouldUseHybridScatterExport,
} from "../src/lib/hybrid-svg-export";

// Minimal valid 1x1 transparent PNG (base64).
const TINY_PNG_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("shouldUseHybridScatterExport triggers strictly above threshold", () => {
  strictEqual(HYBRID_POINT_THRESHOLD, 6000);
  strictEqual(shouldUseHybridScatterExport(6000), false);
  strictEqual(shouldUseHybridScatterExport(6001), true);
  strictEqual(shouldUseHybridScatterExport(100_000), true);
});

check("composeHybridVectorSvg layers clipped PNG strictly behind vector axes/text", () => {
  const vectorSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">' +
    '<g class="points"><circle cx="10" cy="10" r="2"/></g>' +
    '<g class="xaxislayer-above"><text x="200" y="280">Dose (nM)</text></g>' +
    "</svg>";

  const t0 = performance.now();
  const res = composeHybridVectorSvg({
    vectorSvg,
    rasterPngBase64: TINY_PNG_B64,
    plotBox: { x: 40, y: 20, width: 320, height: 220 },
    pointCount: 100_000,
    clipId: "volcano-clip",
    stripVectorPoints: true,
  });
  const dt = performance.now() - t0;

  ok(res.byteLength < 1_500_000, `expected <1.5MB, got ${res.byteLength}`);
  ok(dt < 100, `expected <100ms, got ${dt.toFixed(1)}ms`);
  ok(res.embeddedRasterBytes > 0);
  ok(res.svg.includes('<clipPath id="volcano-clip">'));
  ok(!res.svg.includes('<g class="points">'));
  const imgIdx = res.svg.indexOf('data-titer-hybrid-layer="points"');
  const txtIdx = res.svg.indexOf("Dose (nM)");
  ok(imgIdx > 0 && txtIdx > imgIdx, "raster point cloud must appear before vector text");
});

check("composeHybridVectorSvg rejects bad PNG magic, script injection, and invalid plotBox", () => {
  const base = {
    vectorSvg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    rasterPngBase64: TINY_PNG_B64,
    plotBox: { x: 0, y: 0, width: 100, height: 100 },
    pointCount: 10_000,
  };
  throws(() => composeHybridVectorSvg({ ...base, rasterPngBase64: "bm90LXBuZw==" }), /PNG/);
  throws(() => composeHybridVectorSvg({ ...base, vectorSvg: "<svg><script>alert(1)</script></svg>" }), /script/);
  throws(() => composeHybridVectorSvg({ ...base, vectorSvg: '<svg><a href="javascript:alert(1)"/></svg>' }), /javascript/);
  throws(() => composeHybridVectorSvg({ ...base, plotBox: { x: 0, y: 0, width: -10, height: 50 } }), /plotBox/);
});

check("sweep176 E8: entity/namespaced/style/object SVG bypasses refused", () => {
  const base = {
    vectorSvg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    rasterPngBase64: TINY_PNG_B64,
    plotBox: { x: 0, y: 0, width: 100, height: 100 },
    pointCount: 10_000,
  };
  throws(
    () => composeHybridVectorSvg({ ...base, vectorSvg: '<svg><a href="&#106;avascript:alert(1)"/></svg>' }),
    /javascript/,
  );
  throws(
    () => composeHybridVectorSvg({ ...base, vectorSvg: '<svg><svg:script>alert(1)</svg:script></svg>' }),
    /script/,
  );
  throws(
    () => composeHybridVectorSvg({ ...base, vectorSvg: '<svg><style>@import url("https://evil.example/x.css");</style></svg>' }),
    /style/,
  );
  throws(
    () => composeHybridVectorSvg({ ...base, vectorSvg: '<svg><object data="data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg=="/></svg>' }),
    /object/,
  );
  throws(
    () => composeHybridVectorSvg({ ...base, vectorSvg: '<svg><iframe srcdoc="<script>alert(1)</script>"/></svg>' }),
    /iframe|srcdoc/,
  );
  // Plain style rules still compose.
  const okRes = composeHybridVectorSvg({
    ...base,
    vectorSvg: '<svg><style>.axis { stroke: #111; }</style><rect width="10" height="10"/></svg>',
  });
  ok(okRes.svg.includes(".axis"));
});

check("sweep176 E16: unclosed points group, clip-id collision, truncated PNG", () => {
  const base = {
    vectorSvg: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    rasterPngBase64: TINY_PNG_B64,
    plotBox: { x: 0, y: 0, width: 100, height: 100 },
    pointCount: 10_000,
  };
  throws(
    () =>
      composeHybridVectorSvg({
        ...base,
        stripVectorPoints: true,
        vectorSvg: '<svg><g class="points"><circle r="1"/><text>label</text></svg>',
      }),
    /unclosed/,
  );
  const collided = composeHybridVectorSvg({
    ...base,
    vectorSvg: '<svg><rect id="titer-hybrid-clip" width="5" height="5"/></svg>',
  });
  ok(collided.svg.includes('<clipPath id="titer-hybrid-clip-2">'), collided.svg);
  ok(collided.svg.includes('clip-path="url(#titer-hybrid-clip-2)"'));
  // PNG signature + partial IHDR only: magic passes, structure must not.
  const truncated = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).toString("base64");
  throws(() => composeHybridVectorSvg({ ...base, rasterPngBase64: truncated }), /PNG/);
});

console.log(`\n${passed}/${passed} checks passed.`);
