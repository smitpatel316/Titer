/// <reference types="node" />
// Sweep 183 lane E pins — UNRUN (code-reading lane; gate must execute).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { composeHybridVectorSvg } from "../../src/lib/hybrid-svg-export";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const read = (f: string) => readFileSync(f, "utf8");
const PNG =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=";

check("hybrid: full-frame raster spans the frame, clipped to plotBox", () => {
  const res = composeHybridVectorSvg({
    vectorSvg: '<svg viewBox="0 0 640 480"><text>Axis</text></svg>',
    rasterPngBase64: PNG,
    plotBox: { x: 80, y: 40, width: 500, height: 380 },
    rasterBox: { x: 0, y: 0, width: 640, height: 480 },
    pointCount: 50_000,
  });
  assert.ok(res.svg.includes('<image x="0" y="0" width="640" height="480"'));
  assert.ok(res.svg.includes('<rect x="80" y="40" width="500" height="380"/>'));
  assert.throws(() =>
    composeHybridVectorSvg({
      vectorSvg: "<svg></svg>",
      rasterPngBase64: PNG,
      plotBox: { x: 0, y: 0, width: 10, height: 10 },
      rasterBox: { x: 0, y: 0, width: 0, height: 10 },
      pointCount: 1,
    }),
  );
});

check("hybrid: DPI pick re-renders; export errors surface", () => {
  const view = read("src/views/graphs/graph-view.tsx");
  assert.ok(view.includes("rasterBox={hybridInputs.rasterBox}"));
  assert.ok(view.includes("if (dpi !== 600)"));
  assert.ok(view.includes("Couldn't Export Hybrid SVG"));
  const exp = read("src/views/graphs/graph-export.ts");
  assert.ok(exp.includes("rasterBox: { x: 0, y: 0, width: size.width, height: size.height }"));
});

check("office: title-matched slots key by imageIndex, partials reported", () => {
  const w = read("src/components/app-state-dialogs.tsx");
  assert.ok(w.includes("slotGraphId: r.graphId"));
  assert.ok(w.includes("imageIndex: r.imageIndex"));
  assert.ok(w.includes("not updated"));
  const mcp = read("src/store/mcp-export.ts");
  assert.ok(mcp.includes("entry.imageIndex !== undefined"));
});

check("diagnostics: real error log, no action/extended, stronger tokens", () => {
  const w = read("src/components/app-state-dialogs.tsx");
  assert.ok(w.includes("mcpErrorLog()"));
  assert.ok(!w.includes("errorLog: []"));
  assert.ok(w.includes("fileName(state.filePath)"));
});

check("script apply: subset compare + running guard + gated confirm", () => {
  const dlg = read("src/components/script-dialog.tsx");
  assert.ok(!dlg.includes("JSON.stringify(nextDoc) !== JSON.stringify(get())"));
  assert.ok(dlg.includes("const curDoc: ScriptDoc"));
  assert.ok(dlg.includes("confirmDiscardEdits"));
  assert.ok(!dlg.includes("window.confirm"));
  const panel = read("src/components/script-preview-panel.tsx");
  assert.ok(!panel.includes("globalThis.confirm"));
  assert.ok(panel.includes("onConfirmReplace"));
  const native = read("src/native.ts");
  assert.ok(native.includes("export async function confirmDiscardEdits"));
});

check("save failures surface; RO-Crate stem; omitted analyses named", () => {
  const w = read("src/components/app-state-dialogs.tsx");
  assert.ok(w.includes("Couldn't Save"));
  assert.ok(w.includes("reproExportStem(project)"));
  assert.ok(w.includes("omittedCount={rScriptOmitted}"));
  const menu = read("src/app-menu.ts");
  const roCrate = menu.slice(menu.indexOf("Export RO-Crate Archive"));
  assert.ok(!roCrate.slice(0, 400).includes("enabled: Object.keys(nodes)"));
});

console.log(`\n${passed}/${passed} checks passed.`);
