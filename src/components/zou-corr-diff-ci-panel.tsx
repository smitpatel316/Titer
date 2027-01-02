import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeZouCorrDiffCi, parseZouNum } from "../stats/column/zou-corr-diff-ci";

export function ZouCorrDiffCiPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [design, setDesign] = useState<"independent" | "dependent-overlapping">("independent");
  const [r1, setR1] = useState("0.68");
  const [r2, setR2] = useState("0.42");
  const [n1, setN1] = useState("90");
  const [n2, setN2] = useState("85");
  const [r23, setR23] = useState("0.55");
  const [conf, setConf] = useState<"0.90" | "0.95" | "0.99">("0.95");

  const result = useMemo(() => {
    const vR1 = parseZouNum(r1); const vR2 = parseZouNum(r2); const vN1 = parseZouNum(n1);
    if (vR1 === null || vR2 === null || vN1 === null) return { ok: false as const, error: "r1, r2, and n1 must be finite numbers." };
    if (design === "independent") {
      const vN2 = parseZouNum(n2);
      if (vN2 === null) return { ok: false as const, error: "n2 must be a finite integer >= 4." };
      return computeZouCorrDiffCi({ design, r1: vR1, r2: vR2, n1: vN1, n2: vN2, confidenceLevel: conf });
    }
    const vR23 = parseZouNum(r23);
    if (vR23 === null) return { ok: false as const, error: "r23 must be a finite number in (-1, 1)." };
    return computeZouCorrDiffCi({ design, r1: vR1, r2: vR2, n1: vN1, r23: vR23, confidenceLevel: conf });
  }, [design, r1, r2, n1, n2, r23, conf]);

  return (
    <div data-testid="zou-corr-diff-ci-panel" className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Comparison design</span>
          <select aria-label="Comparison design" data-testid="zou-design" value={design} onChange={(e) => setDesign(e.target.value as "independent" | "dependent-overlapping")} className="rounded border border-separator bg-control px-2 py-1 text-primary">
            <option value="independent">Independent samples</option>
            <option value="dependent-overlapping">Dependent overlapping</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Confidence level</span>
          <select aria-label="Confidence level" data-testid="zou-conf" value={conf} onChange={(e) => setConf(e.target.value as "0.90" | "0.95" | "0.99")} className="rounded border border-separator bg-control px-2 py-1 text-primary">
            <option value="0.90">90%</option>
            <option value="0.95">95%</option>
            <option value="0.99">99%</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-secondary"><span>Correlation r1</span><input aria-label="Correlation r1" value={r1} onChange={(e) => setR1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>Correlation r2</span><input aria-label="Correlation r2" value={r2} onChange={(e) => setR2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        <label className="flex flex-col gap-1 text-secondary"><span>Sample size n1</span><input aria-label="Sample size n1" value={n1} onChange={(e) => setN1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        {design === "independent" ? (
          <label className="flex flex-col gap-1 text-secondary"><span>Sample size n2</span><input aria-label="Sample size n2" value={n2} onChange={(e) => setN2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        ) : (
          <label className="flex flex-col gap-1 text-secondary"><span>Inter-predictor r23</span><input aria-label="Inter-predictor r23" value={r23} onChange={(e) => setR23(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
        )}
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="zou-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="zou-output">
            diff={result.diff.toFixed(4)} · CI=[{result.ciLow.toFixed(4)}, {result.ciHigh.toFixed(4)}] · c={result.asympCorr.toFixed(3)}
          </div>
          {onCreateTable && <Button data-testid="zou-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
