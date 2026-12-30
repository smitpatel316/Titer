// CLSI EP18 Risk-Control Plan Panel (Roadmap S2-336).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp18RiskControl,
  parseStrictFinite,
} from "../stats/column/clsi-ep18-risk-control";

export function ClsiEp18RiskControlPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [sev, setSev] = useState("4");
  const [p1, setP1] = useState("0.2");
  const [p2, setP2] = useState("0.5");
  const [det, setDet] = useState("0.8");

  const result = useMemo(() => {
    const s = parseStrictFinite(sev);
    const o = parseStrictFinite(p1);
    const h = parseStrictFinite(p2);
    const d = parseStrictFinite(det);
    if (s === null || o === null || h === null || d === null) {
      return { ok: false as const, error: "All CLSI EP18 inputs must be finite numbers." };
    }
    return computeClsiEp18RiskControl({
      severity: s,
      occurrenceProb: o,
      harmProb: h,
      detectionEfficacy: d,
    });
  }, [sev, p1, p2, det]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Severity (1–5)</span>
          <input data-testid="ep18-sev" value={sev} onChange={(e) => setSev(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Failure Prob (P1)</span>
          <input data-testid="ep18-p1" value={p1} onChange={(e) => setP1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Harm Prob (P2)</span>
          <input data-testid="ep18-p2" value={p2} onChange={(e) => setP2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Detection Efficacy (D)</span>
          <input data-testid="ep18-det" value={det} onChange={(e) => setDet(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
        </label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="ep18-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep18-output">
            R1={result.residualRisk.toFixed(1)} · {result.tier}
          </div>
          {onCreateTable && (
            <Button data-testid="ep18-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
