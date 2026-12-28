// Farrington-Manning Non-Inferiority & Equivalence Panel (Roadmap S2-185).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFarringtonManningNi, parseStrictFinite } from "../stats/contingency/farrington-manning-ni";

export function FarringtonManningNiPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [x1, setX1] = useState("84");
  const [n1, setN1] = useState("100");
  const [x2, setX2] = useState("82");
  const [n2, setN2] = useState("100");
  const [metric, setMetric] = useState<"risk-difference" | "risk-ratio">("risk-difference");
  const [margin, setMargin] = useState("0.10");

  const result = useMemo(() => {
    const a = parseStrictFinite(x1); const b = parseStrictFinite(n1);
    const c = parseStrictFinite(x2); const d = parseStrictFinite(n2);
    const m = parseStrictFinite(margin);
    if (a === null || b === null || c === null || d === null || m === null) {
      return { ok: false as const, error: "All counts and margin must be finite numbers." };
    }
    return computeFarringtonManningNi({ x1: a, n1: b, x2: c, n2: d, metric, hypothesis: "non-inferiority", margin: m });
  }, [x1, n1, x2, n2, metric, margin]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary"><span>Metric</span>
          <select data-testid="fmni-metric" value={metric} onChange={(e) => { const v = e.target.value as "risk-difference" | "risk-ratio"; setMetric(v); setMargin(v === "risk-ratio" ? "0.80" : "0.10"); }} className="rounded border border-separator bg-control px-2 py-1 text-primary">
            <option value="risk-difference">Risk Difference</option>
            <option value="risk-ratio">Risk Ratio</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-secondary"><span>NI Margin</span>
          <input data-testid="fmni-margin" value={margin} onChange={(e) => setMargin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary"><span>Test events (x1 / n1)</span>
          <div className="flex gap-1"><input value={x1} onChange={(e) => setX1(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /><input value={n1} onChange={(e) => setN1(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /></div>
        </label>
        <label className="flex flex-col gap-1 text-secondary"><span>Ctrl events (x2 / n2)</span>
          <div className="flex gap-1"><input value={x2} onChange={(e) => setX2(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /><input value={n2} onChange={(e) => setN2(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /></div>
        </label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="fmni-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fmni-output">
            Est={result.estimate.toFixed(3)} [{result.ciLo.toFixed(3)}, {result.ciHi.toFixed(3)}] | Z={result.zStat.toFixed(2)} p={result.pValue.toFixed(4)} | {result.passes ? "PASS" : "FAIL"}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="fmni-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
