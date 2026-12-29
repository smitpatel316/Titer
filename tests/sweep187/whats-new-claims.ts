// Sweep cycle 187 pins (claims honesty). UNRUN in-lane (code-reading
// only); drain appends this file to the test:sweep187 script that
// staging/2.37.0 (#886) already wires for wiring-claims.ts, plus the
// seq-551 dirScripts mapping it already carries.
//
// L1: the 2.36.0 What's New sweep186 line claimed "quadratic-kernel
// calculators cap input size instead of hanging" as a blanket. In
// 2.36.0 only the medcouple (bowley-medcouple-skew.ts) and distance
// correlation (distance-correlation-suite.ts) kernels were capped by
// the pre-emptive audit 7231746e; the Begg pair loop in the same
// sentence and the Skillings-Mack inversion stayed uncapped until the
// sweep186 drain (#882/#883, staging/2.37.0). The line now names the
// two capped calculators, the USP <905> range as % of M (not % label
// claim), and the organ-chip guard as height >= width (the code
// refuses heightUm >= widthMm * 1000, not all non-parallel geometry).
//
// L2: sweep182's whats-new pin sliced to a hard-coded
// 'version: "2.31.0"' bound that went stale at the 2.32.0 roll,
// widening "newest" to five entries; first-match title/hub counts
// still passed, so the pin no longer proved the newest entry itself
// carries the counts. Both that pin and lab-workbench's (rolled by
// hand every release) now slice to the second entry generically.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}
const src = (rel: string) =>
  readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

check("2.36.0 whats-new sweep186 line names only what shipped", () => {
  const whatsNew = src("src/lib/whats-new.ts");
  const start = whatsNew.indexOf('version: "2.36.0"');
  const end = whatsNew.indexOf('version: "2.35.0"');
  assert.ok(start >= 0 && end > start, "2.36.0 entry bounds");
  const entry = whatsNew.slice(start, end);
  assert.ok(
    entry.includes(
      "medcouple and distance-correlation calculators cap input size",
    ),
    "caps claim must name the two capped calculators",
  );
  assert.ok(
    !entry.includes("quadratic-kernel calculators cap"),
    "blanket quadratic-kernel caps claim must not return (Begg/SM uncapped in 2.36.0)",
  );
  assert.ok(
    entry.includes("75-125% of M unit range"),
    "USP <905> range is % of reference value M, not % label claim",
  );
  assert.ok(
    entry.includes("channel height at or above width"),
    "organ-chip guard is height >= width, not all non-parallel geometry",
  );
});

check("whats-new newest-entry pins slice generically, no stale bound", () => {
  for (const rel of [
    "tests/sweep182/wiring-claims.ts",
    "tests/lab-workbench.ts",
  ]) {
    const pin = src(rel);
    assert.ok(
      pin.includes("const secondEntry = whatsNew.indexOf('version: \"'"),
      `${rel} must slice to the second entry generically`,
    );
    assert.ok(
      !/whatsNew\.slice\(0, whatsNew\.indexOf\('version: "/.test(pin),
      `${rel} must not hard-code a version slice bound (goes stale)`,
    );
  }
});

console.log(`${passed}/2 sweep187 whats-new-claims checks passed.`);
