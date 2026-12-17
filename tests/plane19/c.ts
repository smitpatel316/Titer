/// <reference types="node" />
// Round 19 Lane C pins (graphs/export OPEN remainder from #216, keyed by
// #216 row — Plane unreachable from this Mac, no seq mapping claimed).
// Standalone: node --import tsx tests/plane19/c.ts
// FIX checks fail on base (83f3fc1e), PASS on head; CONTROLs pass on both.
// Rows: Low#233 braced-script stars pairing across rich segments (FIX),
// Low#234 escaped literal stars re-read as italic markers on a second
// format pass (FIX), Low#232 escaped-star closing search (CONTROL:
// already correct on base — segments asserted here; its Plotly-string
// encoding is covered by the Low#234 checks), Low#21 dense-note layout
// reaching the image renderer + Low#282 parity2 required-lane wiring
// (CONTROL source-contracts: production correct / wired on base; the
// checks.ts pin-strength remainders stay OPEN Atlas-owned).
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { formatLabelForPlotly, formatLabelNodes, richTitleSegments } from "../../src/lib/label-format";

let passed = 0;
let failed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};

// ── Low#233: stars inside ^{...}/_{...} are script content, never rich
// markers, so two braced scripts in one label both superscript. ──
await check("Low233 FIX: x^{*} y^{*} renders both stars as superscripts (Plotly)", () => {
  strictEqual(formatLabelForPlotly("x^{*} y^{*}"), "x<sup>*</sup> y<sup>*</sup>");
});
await check("Low233 FIX: braced scripts stay one plain segment (shared by nodes)", () => {
  deepStrictEqual(richTitleSegments("x^{*} y^{*}"), [{ text: "x^{*} y^{*}" }]);
});
await check("Low233 FIX: formatLabelNodes raises both braced stars", () => {
  const sups = formatLabelNodes("x^{*} y^{*}")
    .filter((n) => typeof n === "object" && n !== null && (n as { type?: unknown }).type === "sup")
    .map((n) => (n as { props: { children?: unknown } }).props.children);
  deepStrictEqual(sups, ["*", "*"]);
});
await check("Low233 FIX: italic span may contain a braced script whole", () => {
  strictEqual(formatLabelForPlotly("*a^{*}b*"), "<i>a<sup>*</sup>b</i>");
});
await check("Low233 FIX: subscript mirror x_{*} y_{*}", () => {
  strictEqual(formatLabelForPlotly("x_{*} y_{*}"), "x<sub>*</sub> y<sub>*</sub>");
});
await check("Low233 FIX: fixed output is stable under a second format pass", () => {
  const once = formatLabelForPlotly("x^{*} y^{*}");
  strictEqual(once, "x<sup>*</sup> y<sup>*</sup>");
  strictEqual(formatLabelForPlotly(once), once);
});

// ── Low#234: an escaped literal star must survive repeated formatting. ──
await check("Low234 FIX: \\*Dose\\* emits entity-encoded literal stars", () => {
  strictEqual(formatLabelForPlotly("\\*Dose\\*"), "&#42;Dose&#42;");
});
await check("Low234 FIX: literal stars stay literal on a second pass", () => {
  const once = formatLabelForPlotly("\\*Dose\\*");
  strictEqual(formatLabelForPlotly(once), once);
});
await check("Low234 FIX: escaped star inside an italic pair encodes, pairing intact", () => {
  const once = formatLabelForPlotly("*a\\*b*");
  strictEqual(once, "<i>a&#42;b</i>");
  strictEqual(formatLabelForPlotly(once), once);
});

// ── CONTROLs: already correct on base, must not regress. ──
await check("Low232 CONTROL: escaped star does not close italic/bold pairs (segments)", () => {
  deepStrictEqual(richTitleSegments("*A\\*B*"), [{ text: "A\\*B", italic: true }]);
  deepStrictEqual(richTitleSegments("**A\\**B**"), [{ text: "A\\**B", bold: true }]);
});
await check("CONTROL: bold carries a subscript (**H_2O**)", () => {
  strictEqual(formatLabelForPlotly("**H_2O**"), "<b>H<sub>2</sub>O</b>");
});
await check("CONTROL: bold carries a braced-script star whole (**x^{*}**)", () => {
  strictEqual(formatLabelForPlotly("**x^{*}**"), "<b>x<sup>*</sup></b>");
});
await check("CONTROL: multiplication stars stay literal and stable", () => {
  strictEqual(formatLabelForPlotly("A*B*C"), "A*B*C");
  strictEqual(formatLabelForPlotly(formatLabelForPlotly("A*B*C")), "A*B*C");
  strictEqual(formatLabelForPlotly("2 * 3 * 4"), "2 * 3 * 4");
});
await check("CONTROL: bug82 formatted-tag label with raw markers formats segment-wise", () => {
  const once = formatLabelForPlotly("H_2O<br>CO_2");
  strictEqual(once, "H<sub>2</sub>O<br>CO<sub>2</sub>");
  strictEqual(formatLabelForPlotly(once), once);
});
await check("CONTROL: bare scripts and plain carets (GFP^hi, x^* y^*)", () => {
  strictEqual(formatLabelForPlotly("GFP^hi"), "GFP<sup>hi</sup>");
  strictEqual(formatLabelForPlotly("x^* y^*"), "x<sup>*</sup> y<sup>*</sup>");
});
await check("Low21 CONTROL: both graph-export branches strip the dense note before toImage", () => {
  const src = readFileSync(new URL("../../src/views/graphs/graph-export.ts", import.meta.url), "utf8");
  ok((src.match(/layout: withoutDenseNote\(layout\)/g) ?? []).length >= 2, "raster and exported branches both apply withoutDenseNote(layout)");
});
await check("Low282 CONTROL: parity2 graph-formatting regression runs in required lanes", () => {
  const pkg = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")) as {
    scripts: Record<string, string>;
  };
  ok(pkg.scripts.test?.includes("test:parity2"), "npm test runs test:parity2");
  ok(pkg.scripts["test:parity2"]?.includes("graph-formatting.ts"), "test:parity2 includes graph-formatting.ts");
  const gate = readFileSync(new URL("../../scripts/scoped-gate.mjs", import.meta.url), "utf8");
  ok(gate.includes('["parity2"'), "scoped gate has a parity2 leg");
});

console.log(`\n${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
