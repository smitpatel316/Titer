// Sweep199 pin (UNRUN at lane time; drain FAIL-on-base/PASS):
// every control in dialogs changed in the 2.48/2.49 window carries
// an aria-label, except controls already wrapped in a visible
// <label> (ICE/jackknife panels, pretomanid symptomatic checkbox).
// Whats-new 2.49.0 claimed visible labels on assay/TB second inputs;
// many changed dialogs still had placeholder-only or bare controls.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const FILES = [
  "azithromycin-ntm-pk-dosing-dialog", "ceftolozane-tazo-pkpd-dialog",
  "clarithromycin-ntm-pk-dosing-dialog", "clofazimine-pk-dosing-dialog",
  "dalbavancin-pk-dosing-dialog", "delamanid-pk-dosing-dialog",
  "eravacycline-pk-dosing-dialog", "f5c-seq-red-dialog", "f5u-seq-dialog",
  "hm5c-seq-bs-dialog", "icshape-rna-qc-dialog", "imipenem-ntm-pk-dosing-dialog",
  "inosine-seq-ice-dialog", "lefamulin-pk-dosing-dialog", "m6am-seq-dialog",
  "m7g-seq-alk-dialog", "net-seq-pol2-qc-dialog", "omadacycline-pk-dosing-dialog",
  "pas-tb-pk-dosing-dialog", "pretomanid-pk-dosing-dialog",
  "prothionamide-pk-dosing-dialog", "rifampin-tb-pk-dosing-dialog",
  "slam-seq-conv-qc-dialog", "start-seq-tss-qc-dialog",
  "streptomycin-tb-pk-dosing-dialog", "taps-seq-5mc-dialog",
  "teicoplanin-trough-pk-dialog", "terizidone-pk-dosing-dialog",
];
const VISIBLE_LABEL_ONLY = new Set(["pre-symp"]);

let controls = 0;
for (const f of FILES) {
  const src = readFileSync(`src/components/${f}.tsx`, "utf8");
  for (const m of src.matchAll(/<(?:input|select)([^>]*?)(?:\/>|>)/g)) {
    controls++;
    const tid = /data-testid="([^"]+)"/.exec(m[1])?.[1];
    if (tid && VISIBLE_LABEL_ONLY.has(tid)) continue;
    assert.ok(m[1].includes("aria-label="), `${f} control ${tid ?? m[1].slice(0, 60)} lacks aria-label`);
  }
}
assert.ok(controls > 80, `expected >80 controls scanned, got ${controls}`);
console.log(`ok   sweep199 labels: ${controls} controls labeled`);
