// CLSI EP23 QC Risk & E(Nuf) Planner Panel (Roadmap S2-308).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp23QcPlanRisk,
  parseStrictFinite,
} from "../stats/column/clsi-ep23-qc-plan-risk";

export function ClsiEp23QcPlanRiskPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [teaStr, setTeaStr] = useState("10");
  const [biasStr, setBiasStr] = useState("1");
  const [cvStr, setCvStr] = useState("1.5");
  const [nStr, setNStr] = useState("50");
  const [pedStr, setPedStr] = useState("0.9");

  const result = useMemo(() => {
    const teaPct = parseStrictFinite(teaStr);
    const biasPct = parseStrictFinite(biasStr);
    const cvPct = parseStrictFinite(cvStr);
    const patientsPerQcRun = parseStrictFinite(nStr);
    const ped = parseStrictFinite(pedStr);
    if (teaPct === null || biasPct === null || cvPct === null || patientsPerQcRun === null || ped === null) {
      return { ok: false as const, error: "TEa, bias, CV, patients/run, and Ped must be finite." };
    }
    return computeClsiEp23QcPlanRisk({ teaPct, biasPct, cvPct, patientsPerQcRun, ped });
  }, [teaStr, biasStr, cvStr, nStr, pedStr]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-5 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>TEa (%)</span>
          <input data-testid="ep23-tea" value={teaStr} onChange={(e) => setTeaStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Bias (%)</span>
          <input value={biasStr} onChange={(e) => setBiasStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>CV (%)</span>
          <input value={cvStr} onChange={(e) => setCvStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Patients / QC Run</span>
          <input data-testid="ep23-n" value={nStr} onChange={(e) => setNStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Ped (0–1]</span>
          <input data-testid="ep23-ped" value={pedStr} onChange={(e) => setPedStr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
        </label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="ep23-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ep23-output">
            σ={result.sigma.toFixed(2)} · E(Nuf)={result.expectedNuf.toFixed(2)}
          </div>
          {onCreateTable && (
            <Button data-testid="ep23-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
