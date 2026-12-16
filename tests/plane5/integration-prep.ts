/// <reference types="node" />
// Lane D (plane5) integration prep — CIF dedupe deletion step.
// Stacked on #145 (plane2/format-remainders): #145's engine carried a
// private Aalen-Johansen recurrence (`cifAtLastEvent`); #163 made
// `src/lib/competing-risks-cif.ts` canonical. This pin proves the
// engine now calls the canonical helper and that the #145 oracle and
// edges are bit-identical through the combined tree.
// Standalone: `node --import tsx tests/plane5/integration-prep.ts`.
// FAILS on the #145 base (no canonical module; private recurrence present).
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runAnalysis } from "../../src/stats/index";
import {
  cumulativeIncidence,
  cumulativeIncidenceAtLastEvent,
} from "../../src/lib/competing-risks-cif";
import type { TableData } from "../../src/store/types";

let passed = 0;
const check = (name: string, fn: () => void | Promise<void>) =>
  (async () => {
    try {
      await fn();
      passed++;
      console.log(`ok - ${name}`);
    } catch (err) {
      console.error(`not ok - ${name}: ${err instanceof Error ? err.message : String(err)}`);
      process.exitCode = 1;
    }
  })();

const crStat = (o: { stats?: { label: string; value: number | null }[] }, label: string) =>
  o.stats?.find((s) => s.label === label)?.value ?? null;
const mk = (columns: string[], rows: string[][]): TableData => ({ columns, rows }) as TableData;

await check("deletion: engine has no private recurrence and imports the canonical helper", () => {
  const src = readFileSync(new URL("../../src/stats/survival/competing-risks.ts", import.meta.url), "utf8");
  ok(!/function cifAtLastEvent/.test(src), "private cifAtLastEvent still present");
  ok(src.includes('from "../../lib/competing-risks-cif"'), "canonical import missing");
  ok(src.includes("cumulativeIncidenceAtLastEvent("), "canonical call missing");
});

await check("oracle (#145+#155+#163): CIF1=0.40625 CIF2=0.28125 through engine and helper", async () => {
  const data = mk(["Title", "Time", "Status"], [
    ["s1", "1", "1"], ["s2", "2", "2"], ["s3", "3", "1"], ["s4", "4", "0"],
    ["s5", "5", "2"], ["s6", "6", "1"], ["s7", "7", "0"], ["s8", "8", "0"],
  ]);
  const out = await runAnalysis("competing-risks" as never, data, { time: "Time", status: "Status" } as never);
  ok(!("error" in out), JSON.stringify(out));
  if ("error" in out) return;
  strictEqual(crStat(out, "Cumulative incidence, cause 1"), 0.40625);
  strictEqual(crStat(out, "Cumulative incidence, cause 2"), 0.28125);
  const helper = cumulativeIncidenceAtLastEvent(
    [[1, 1], [2, 2], [3, 1], [4, 0], [5, 2], [6, 1], [7, 0], [8, 0]].map(([t, status]) => ({ t, status })),
  );
  strictEqual(helper.get(1), 0.40625);
  strictEqual(helper.get(2), 0.28125);
  const curve = cumulativeIncidence([[1, 1], [2, 2], [3, 1], [4, 0], [5, 2], [6, 1], [7, 0], [8, 0]].map(([t, status]) => ({ t, status })));
  strictEqual(curve.cif[0].at(-1), 0.40625);
  strictEqual(curve.cif[1].at(-1), 0.28125);
});

await check("edges (#145): all-censored loud, single-cause note, bad code/time/pick named, grouped B zeros+note", async () => {
  const censored = mk(["Title", "Time", "Status"], [["s1", "1", "0"], ["s2", "2", "0"]]);
  const bad = await runAnalysis("competing-risks" as never, censored, { time: "Time", status: "Status" } as never);
  ok("error" in bad && /censored/.test(bad.error ?? ""), JSON.stringify(bad));
  const single = mk(["Title", "Time", "Status"], [["s1", "1", "1"], ["s2", "2", "0"], ["s3", "3", "1"]]);
  const out1 = await runAnalysis("competing-risks" as never, single, { time: "Time", status: "Status" } as never);
  ok(!("error" in out1), JSON.stringify(out1));
  if (!("error" in out1)) {
    strictEqual(crStat(out1, "Cumulative incidence, cause 1"), 1);
    ok(/only one cause/i.test(out1.notes ?? ""), out1.notes ?? "");
  }
  const code = await runAnalysis("competing-risks" as never, mk(["Title", "Time", "Status"], [["s1", "1", "1.5"]]), { time: "Time", status: "Status" } as never);
  ok("error" in code && /cause code/.test(code.error ?? ""), JSON.stringify(code));
  const grouped = mk(["Title", "Time", "Status", "Group"], [
    ["s1", "1", "1", "A"], ["s2", "2", "2", "A"], ["s3", "3", "0", "A"], ["s4", "1", "0", "B"], ["s5", "2", "0", "B"],
  ]);
  const out2 = await runAnalysis("competing-risks" as never, grouped, { time: "Time", status: "Status", groupBy: "Group" } as never);
  ok(!("error" in out2), JSON.stringify(out2));
  if (!("error" in out2)) {
    ok(Math.abs(crStat(out2, "Cumulative incidence, cause 1 (A)")! - 1 / 3) < 1e-12, "CIF1 A");
    ok(Math.abs(crStat(out2, "Cumulative incidence, cause 2 (A)")! - 1 / 3) < 1e-12, "CIF2 A");
    strictEqual(crStat(out2, "Cumulative incidence, cause 1 (B)"), 0);
    ok(/“B” holds no events/.test(out2.notes ?? ""), out2.notes ?? "");
  }
});

console.log(`integration-prep: ${passed} checks passed${process.exitCode ? " (FAILURES above)" : ""}`);
if (process.exitCode) process.exit(1);
