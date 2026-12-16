/// <reference types="node" />
// Lane B (stats/tables/store) adversarial pins, Round 16b (bug-hunt; the
// #216 stats/store cluster was cleared in Round 15 — PR #250 queued-40 —
// and Round 16 fixed ROC/frequency in PR #264). Run:
//   node --import tsx tests/plane16b/b.ts
// FIX pins FAIL on origin/main (31fd7ca8), PASS on this head; CONTROL pins
// (ordinary finite inputs) pass on both and must stay bit-identical.
//
// Defects fixed here (sweep-131 escape classes, untouched families):
//  1. Proportion CIs at extreme counts (fraction-of-total, pure TS):
//     Clopper–Pearson inverted its bounds from n ≈ 3e8 and returned
//     [4.1e-25, 4.1e-25] at n = 1e308 — betaQuantile's bisection compares
//     incomplete-Beta values whose logΓ difference cancels catastrophically
//     (and overflows past a+b ≈ 1e306). Huge shapes now take a
//     Cornish–Fisher beta quantile; ordinary shapes keep the bisection
//     bit-identical. Wilson returned [NaN, NaN] at subnormal totals
//     (z²/n overflows, n² underflows) — the documented contract is
//     "null, never NaN"; a rearranged stable form engages only there.
//  2. Normal tail: normalCdf cancelled to exactly 0 for x ≲ −8.3
//     (Φ(−20) read 0), so normalQuantile floored at −8.37 for every
//     p < 1e-16 (1e-20 and 5e-324 alike). The far tail now goes through
//     Q(½, x²/2) directly; ordinary p keep the Φ bisection.
//  3. Kaplan–Meier: a NaN time never advanced the distinct-time sweep
//     (NaN !== NaN), pushing risk rows until the array-length RangeError
//     — the ROC hang class (PR #264). Non-finite times are not subjects
//     on a time axis and are left out of the curve and risk counts.
//
// Clean probes (no defect, no change): mixed-model singular fit
// (sb² → 0 boundary: Kenward-Roger F/df agree with Legacy on balanced
// complete data, Satterthwaite falls back to Legacy with its note —
// pinned as a control below); KM tied event+censor at one time;
// CIF tied event+censor; quantile type-6 at fractional h; transform
// values at −0/subnormal (blank-or-exact per contract).
import { ok } from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { readTable } from "../../src/lib/dataset";
import { kaplanMeier } from "../../src/lib/kaplan-meier";
import { qnorm } from "../../src/lib/normal";
import { wilsonCI, clopperPearsonCI, betaQuantile } from "../../src/stats/proportion-ci";
import { normalCdf, normalQuantile } from "../../src/stats/distributions";
import { runFractionOfTotal } from "../../src/stats/xy/fraction-of-total";
import { runMixedModel } from "../../src/stats/column/mixed-model";
import type { AnalysisOutcome, StatRow } from "../../src/stats/types";
const { startR } = await import("../../src/stats/webr");
await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));

let passed = 0;
let failed = 0;
const check = (cond: boolean, label: string) => {
  try {
    ok(cond, label);
    passed++;
    console.log(`ok - ${label}`);
  } catch (e) {
    failed++;
    console.log(`FAIL - ${label}: ${e instanceof Error ? e.message : String(e)}`);
  }
};
const run = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
  } catch (e) {
    failed++;
    console.log(`FAIL - ${name} threw: ${e instanceof Error ? e.message : String(e)}`);
  }
};
const stat = (out: AnalysisOutcome, label: string): number | null | undefined =>
  (out as { stats?: StatRow[] }).stats?.find((s) => s.label === label)?.value;
const eqArr = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// --- Proportion CI controls: ordinary counts bit-identical ----------------
{
  const cp = clopperPearsonCI(3, 10);
  check(eqArr(cp, [0.06673951117773458, 0.6524528500599971]), `CP(3,10) ordinary unchanged (${cp})`);
  check(eqArr(clopperPearsonCI(0, 10), [0, 0.3084971078187605]), "CP(0,10) ordinary unchanged");
  check(eqArr(clopperPearsonCI(10, 10), [0.6915028921812394, 1]), "CP(10,10) ordinary unchanged");
  check(
    eqArr(clopperPearsonCI(500000, 1000000), [0.49901951919526377, 0.5009804808047362]),
    "CP(n=1e6) ordinary unchanged (bisection path)",
  );
  check(eqArr(wilsonCI(3, 10), [0.10779126740630099, 0.6032218525388546]), "Wilson(3,10) ordinary unchanged");
  check(
    eqArr(wilsonCI(500000, 1000000), [0.4990200198900048, 0.5009799801099952]),
    "Wilson(n=1e6) ordinary unchanged",
  );
  check(betaQuantile(0.5, 500000, 500000) > 0.499 && betaQuantile(0.5, 500000, 500000) < 0.501, "betaQuantile ordinary sanity");
}

// --- Fix 1a: Clopper–Pearson at huge counts --------------------------------
{
  const inv = clopperPearsonCI(150000000, 300000000);
  check(inv !== null && inv[0] < 0.5 && inv[1] > 0.5, `CP n=3e8 bounds ordered around p (got ${inv})`);
  const big = clopperPearsonCI(500000000, 1e9);
  check(
    big !== null && big[0] > 0.49996 && big[0] < 0.49998 && big[1] > 0.50002 && big[1] < 0.50004,
    `CP n=1e9 bounds ≈ Wilson width (got ${big})`,
  );
  const huge = clopperPearsonCI(5e307, 1e308);
  check(eqArr(huge, [0.5, 0.5]), `CP n=1e308 bounds round to p (got ${huge})`);
  const skew = clopperPearsonCI(9.9e307, 1e308);
  check(
    skew !== null && skew[0] > 0.98 && skew[0] <= 0.99 + 1e-12 && skew[1] >= skew[0] && skew[1] < 1,
    `CP huge skewed bounds sit on p=0.99 (got ${skew})`,
  );
  const one = clopperPearsonCI(1, 1e308);
  check(
    one !== null && Number.isFinite(one[0]) && Number.isFinite(one[1]) && one[0] <= one[1] && one[1] < 1e-300,
    `CP(1,1e308) finite ordered near 0 (got ${one})`,
  );
}

// --- Fix 1b: Wilson at subnormal totals ------------------------------------
{
  check(eqArr(wilsonCI(5e-324, 5e-324), [0, 1]), `Wilson subnormal x=n is [0,1] (got ${wilsonCI(5e-324, 5e-324)})`);
  check(eqArr(wilsonCI(0, 5e-324), [0, 1]), "Wilson subnormal x=0 is [0,1]");
  const half = wilsonCI(5e-324, 1e-323);
  check(
    half !== null && half.every(Number.isFinite) && half[0] === 0 && half[1] === 1,
    `Wilson subnormal p=1/2 is [0,1], never NaN (got ${half})`,
  );
}

// --- Fix 1 E2E: fraction-of-total runner over extreme entered values -------
await run("fractionE2E", async () => {
  const dsHuge = readTable({ columns: ["", "Y"], rows: [["a", "5e307"], ["b", "1e308"]] });
  const outHuge = await runFractionOfTotal(
    dsHuge.columns,
    { format: "fraction", totalBy: "column", ci: "clopper-pearson" } as never,
    [],
  );
  const row0 = "error" in outHuge ? undefined : outHuge.fractionsOfTotal?.[0]?.rows?.[0];
  check(
    row0 !== undefined && Math.abs((row0.ciLow ?? NaN) - 1 / 3) < 1e-12 && Math.abs((row0.ciHigh ?? NaN) - 1 / 3) < 1e-12,
    `fraction CP huge: CI sits on the 1/3 proportion (ciLow=${row0?.ciLow} ciHigh=${row0?.ciHigh})`,
  );
  const dsSub = readTable({ columns: ["", "Y"], rows: [["a", "5e-324"], ["b", "5e-324"]] });
  const outSub = await runFractionOfTotal(
    dsSub.columns,
    { format: "fraction", totalBy: "column", ci: "wilson" } as never,
    [],
  );
  const srow0 = "error" in outSub ? undefined : outSub.fractionsOfTotal?.[0]?.rows?.[0];
  check(
    srow0 !== undefined && srow0.ciLow === 0 && srow0.ciHigh === 1,
    `fraction Wilson subnormal: CI is [0,1], never NaN (ciLow=${srow0?.ciLow} ciHigh=${srow0?.ciHigh})`,
  );
  // Ordinary runner control (both bases).
  const dsOrd = readTable({ columns: ["", "Y"], rows: [["a", "3"], ["b", "7"]] });
  const outOrd = await runFractionOfTotal(
    dsOrd.columns,
    { format: "fraction", totalBy: "column", ci: "clopper-pearson" } as never,
    [],
  );
  const orow0 = "error" in outOrd ? undefined : outOrd.fractionsOfTotal?.[0]?.rows?.[0];
  check(
    orow0 !== undefined && eqArr([orow0.ciLow, orow0.ciHigh], [0.06673951117773458, 0.6524528500599971]),
    `fraction CP ordinary control unchanged (ciLow=${orow0?.ciLow})`,
  );
});

// --- Fix 2: normal CDF/quantile far tails -----------------------------------
{
  check(Math.abs(normalQuantile(0.975) - 1.959963984540054) < 1e-12, `normalQuantile ordinary control (${normalQuantile(0.975)})`);
  check(normalCdf(0) === 0.5, "normalCdf(0) control");
  check(Math.abs(normalCdf(1.96) - 0.9750021048517795) < 1e-12, `normalCdf ordinary control (${normalCdf(1.96)})`);
  const rel9 = Math.abs(normalCdf(-9) / 1.1285884059538425e-19 - 1);
  check(normalCdf(-9) > 0 && rel9 < 1e-9, `normalCdf(-9) tail accurate (got ${normalCdf(-9)})`);
  const rel20 = Math.abs(normalCdf(-20) / 2.753624118606189e-89 - 1);
  check(normalCdf(-20) > 0 && rel20 < 1e-9, `normalCdf(-20) tail accurate, not 0 (got ${normalCdf(-20)})`);
  check(Math.abs(normalQuantile(1e-12) - qnorm(1e-12)) < 1e-12, `normalQuantile(1e-12) matches AS241 (${normalQuantile(1e-12)} vs ${qnorm(1e-12)})`);
  check(Math.abs(normalQuantile(1e-20) - qnorm(1e-20)) < 1e-9, `normalQuantile(1e-20) matches AS241 (${normalQuantile(1e-20)} vs ${qnorm(1e-20)})`);
  check(Math.abs(normalQuantile(5e-324) - qnorm(5e-324)) < 0.01, `normalQuantile(subnormal p) ≈ AS241, not the 8.37 floor (${normalQuantile(5e-324)} vs ${qnorm(5e-324)})`);
  check(Math.abs(normalQuantile(1 - 1e-12) - qnorm(1 - 1e-12)) < 1e-12, `normalQuantile(1-1e-12) matches AS241 (${normalQuantile(1 - 1e-12)} vs ${qnorm(1 - 1e-12)})`);
}

// --- Fix 3: Kaplan–Meier controls + NaN hang (child, timed) -----------------
{
  const km = kaplanMeier([1, 2, 3, 4], [1, 0, 1, 1]);
  check(eqArr(km.t, [0, 1, 3, 4]) && eqArr(km.s, [1, 0.75, 0.375, 0]), `KM ordinary control steps (${km.t}/${km.s})`);
  check(eqArr(km.riskT, [0, 1, 2, 3, 4]) && eqArr(km.risk, [4, 4, 3, 2, 1]), "KM ordinary control risk counts");
  check(eqArr(km.censorT, [2]) && eqArr(km.censorS, [0.75]), "KM ordinary control censors");
  const tied = kaplanMeier([1, 1, 2], [1, 0, 1]);
  check(
    eqArr(tied.t, [0, 1, 2]) && tied.s[1] === 1 - 1 / 3 && tied.s[2] === 0 && eqArr(tied.censorT, [1]),
    `KM tied event+censor control (${tied.t}/${tied.s})`,
  );
  const empty = kaplanMeier([], []);
  check(eqArr(empty.t, [0]) && eqArr(empty.risk, [0]), "KM empty control");
}
await run("kmNaNChild", () => {
  const kmUrl = new URL("../../src/lib/kaplan-meier.ts", import.meta.url).href;
  const code = `
    const { kaplanMeier } = await import(${JSON.stringify(kmUrl)});
    const withNaN = kaplanMeier([NaN, 1, 2], [1, 1, 0]);
    const finiteOnly = kaplanMeier([1, 2], [1, 0]);
    console.log("withNaN=" + JSON.stringify(withNaN));
    console.log("same=" + (JSON.stringify(withNaN) === JSON.stringify(finiteOnly)));
    const allNaN = kaplanMeier([NaN, Infinity], [1, 1]);
    console.log("allNaN=" + JSON.stringify(allNaN));
    process.exit(0);
  `;
  const res = spawnSync(process.execPath, ["--import", "tsx", "--eval", code], {
    cwd: fileURLToPath(new URL("../../", import.meta.url)),
    timeout: 30000,
    encoding: "utf8",
  });
  const timedOut = (res.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT";
  check(!timedOut && res.status === 0, `KM NaN child completes, no hang (timedOut=${timedOut} status=${res.status} err=${String(res.stderr ?? "").slice(0, 120)})`);
  check(/same=true/.test(res.stdout ?? ""), `KM NaN subject left out, finite curve unchanged (out=${(res.stdout ?? "").trim().slice(0, 100)})`);
  check(/allNaN=\{"t":\[0\]/.test(res.stdout ?? ""), `KM all-non-finite returns the anchor only (out=${(res.stdout ?? "").trim().slice(0, 100)})`);
});

// --- Clean-probe control: mixed-model singular fit (sb² → 0 boundary) -------
// Every subject's mean is 2, so the REML subject variance sits at 0. On
// balanced complete data KR and Legacy must agree (F=4, DFd=(k−1)(n−1)=6);
// Satterthwaite's observed Hessian is singular there and falls back to
// Legacy with its note. Both bases run this R code unchanged.
await run("mixedSingularControl", async () => {
  const ds = readTable({
    columns: ["", "A", "B", "C"],
    rows: [
      ["s1", "1", "3", "5"],
      ["s2", "3", "1", "3"],
      ["s3", "1", "3", "5"],
      ["s4", "3", "1", "3"],
    ],
  });
  const kr = await runMixedModel(ds.columns, { dfMethod: "kenward-roger" } as never);
  check(!("error" in kr), "mixed singular KR runs (no error)");
  if (!("error" in kr)) {
    check(Math.abs((stat(kr, "F") ?? NaN) - 4) < 1e-9 && stat(kr, "DFd (Kenward-Roger)") === 6, `mixed singular KR F=4 DFd=6 (F=${stat(kr, "F")})`);
    check(stat(kr, "SD between subjects") === 0, "mixed singular sb=0 boundary");
  }
  const sat = await runMixedModel(ds.columns, { dfMethod: "satterthwaite" } as never);
  check(!("error" in sat) && sat.notes?.includes("Legacy method was used"), "mixed singular Satterthwaite falls back to Legacy with note");
});

console.log(`\nplane16b/b: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0); // webR workers would otherwise hold the process open
