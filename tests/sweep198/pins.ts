// Sweep cycle 198 fix lane F4 pins (lane D LM-1/LM-2/L-1/L-2 + lane B L1).
// UNRUN in-lane (code-reading only); drain chains this file into
// test:sweep198 (package.json is drain-owned) and runs it.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { computeSorensenDiceOverlap } from "../../src/stats/column/sorensen-dice-overlap";
import { computePattenEvenness } from "../../src/stats/column/patten-evenness-calc";
import { parseWilliamsText } from "../../src/stats/column/williams-beta-turn";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const src = (rel: string) =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

// Lane B L1: binary Dice note must show the factor 2 the value uses
// (2*shared/(presentA+presentB)), not shared/(presentA+presentB).
check("sorensen binary note carries factor 2 (lane B L1)", () => {
  const r = computeSorensenDiceOverlap({ sampleA: [1, 1, 0], sampleB: [1, 1, 0] });
  assert.ok(r.ok);
  assert.equal(r.binaryDice, 1);
  const note = String(r.tableData.rows[1][2]);
  assert.ok(note.includes("2*Shared/(2+2)") && note.includes("Shared=2"), note);
});

// Lane D LM-1: the doxy fix lives in the dialog, not the calc — adult
// must not parse the stale/hidden pediatric weight field, and the
// weight input renders only for peds. Source pin (no UI leg yet).
check("doxy dialog adult ignores stale peds weight (LM-1)", () => {
  const dialog = src("src/components/doxycycline-pk-dosing-dialog.tsx");
  assert.ok(
    dialog.includes(
      'if (ind === "adult") return computeDoxyRegimen({ indication: ind });',
    ),
    "adult branch must return before parsing wt",
  );
  assert.ok(
    dialog.includes('tab === "doxy-regimen" && ind === "peds" && <input'),
    "weight input must render only for peds",
  );
});

// Lane D LM-1: aria-labels added in the window, pinned paired with
// their testids so a label cannot drift onto the wrong control.
check("dialog aria-labels pinned (LM-1)", () => {
  const doxy = src("src/components/doxycycline-pk-dosing-dialog.tsx");
  assert.ok(doxy.includes('<select aria-label="Age group" data-testid="doxy-ind"'));
  assert.ok(doxy.includes('<input aria-label="Weight (kg)" data-testid="doxy-wt"'));
  const clinda = src("src/components/clindamycin-pk-dosing-dialog.tsx");
  assert.ok(clinda.includes('<select aria-label="Age group" data-testid="clinda-ind"'));
  const tmp = src("src/components/trimethoprim-smx-pk-dialog.tsx");
  assert.ok(tmp.includes('<select aria-label="Indication" data-testid="tmp-ind"'));
  assert.ok(tmp.includes('<select aria-label="Tablet strength" data-testid="tmp-str"'));
});

// Lane D LM-2: every UI spec must import { expect, test } from
// ./fixtures (seq-740 zero-error auto fixture), never directly from
// @playwright/test. 72 Batch 191-208 specs regressed this silently;
// fixtures.ts itself is the only file allowed the direct import.
check("no UI spec imports @playwright/test directly (LM-2)", () => {
  const uiDir = new URL("../../tests/ui/", import.meta.url);
  const specs = readdirSync(uiDir).filter((f) => f.endsWith(".spec.ts"));
  assert.ok(specs.length > 900, `expected >900 UI specs, found ${specs.length}`);
  const direct = /^\s*import[^;]*from\s+["']@playwright\/test["']/m;
  const offenders = specs.filter((f) =>
    direct.test(readFileSync(new URL(f, uiDir), "utf8")),
  );
  assert.deepEqual(offenders, [], `specs bypassing ./fixtures: ${offenders.join(", ")}`);
});

// Lane D L-1: Patten normal case pinned near-exact, not just (0,1).
// [10,5,1]: H'=0.8305236914828463, Hmax=ln3, Hmin=0.4634135588264301,
// evenness=(H'-Hmin)/(Hmax-Hmin)=0.5779453191726576 -> "0.5779".
check("patten [10,5,1] evenness exact (L-1)", () => {
  const r = computePattenEvenness({ counts: [10, 5, 1] });
  assert.ok(r.ok);
  assert.ok(near(r.evenness, 0.5779453191726576, 1e-12), String(r.evenness));
  assert.equal(r.evenness.toFixed(4), "0.5779");
});

// Lane D L-2: parseWilliamsText large-input path (reduce-max, not
// argument spread — 150k alphas threw RangeError pre-fix). Max sits
// last so the reduce must actually scan; gamma below it must error
// naming that max.
check("williams parse 150k alphas does not throw (L-2)", () => {
  const alphas = `${"5 ".repeat(149_999)}9`;
  const r = parseWilliamsText(`10 ${alphas}`);
  assert.ok(r.ok);
  assert.equal(r.gamma, 10);
  assert.equal(r.siteAlphas.length, 150_000);
  assert.equal(r.siteAlphas[r.siteAlphas.length - 1], 9);
  const low = parseWilliamsText(`8 ${alphas}`);
  assert.ok(!low.ok && low.error.includes("max(alpha)=9"), low.ok ? "" : low.error);
});

console.log(`sweep198 pins: ${passed} checks passed`);
